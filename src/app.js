// -----------------------------------------------------------------------------
// The integration: connects to the Ruckus controller, reads the network at the
// configured pace, and turns each read into device states, scene events, the
// Discovery list and the widget content.
//
// Refresh: the container reads the controller by itself, on its own timer.
// Gladys 5.2 does not reliably poll external devices (GladysAssistant/Gladys
// #3198, not fixed in 5.2.1), so the core's onPoll is only a fallback: it
// reads the network when the timer has not done it for 90 % of a period. One
// read covers every device (3 requests).
//
// Logs: info is the lifecycle only (start, connection, a controller or an
// access point lost and back, one line per command); a failure that repeats
// is written once, and once when it ends. The rest is debug (LOG_LEVEL=debug).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { isConfigured, normalizeConfig, pollIntervalMs } from './config.js';
import { createRuckusClient } from './ruckus/client.js';
import { ERROR_KINDS } from './ruckus/errors.js';
import {
  AP,
  CLIENT,
  FEATURE,
  buildDiscoveredDevices,
  featureValues,
  parseDeviceId,
} from './devices.js';
import { createPresence } from './presence.js';
import { apEvents, presenceEvent } from './events.js';
import { WIDGET, WIDGET_ACTION, buildNetworkContent } from './widgets.js';
import { createCommands } from './commands.js';
import { createIssueLog } from './issues.js';
import { ActionFailure, TEXT, localized, pick, reasonOf, withReason } from './i18n.js';

/** A value that does not change is published again at least this often. */
export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;

/**
 * @param {object} options
 * @param {object} options.gladys GladysIntegration, or the SDK's fake Gladys
 * @param {boolean} [options.timers] run the refresh timer (tests turn it off)
 * @param {() => number} [options.now]
 * @param {object} [options.logger]
 * @param {(config: object) => object} [options.createClient]
 */
export function createApp({
  gladys,
  timers = true,
  now = () => Date.now(),
  logger = createLogger({ name: 'ruckus' }),
  createClient = (config) => createRuckusClient(config, { now }),
}) {
  const issues = createIssueLog(logger);
  const presence = createPresence();

  let config = normalizeConfig();
  /** @type {{ client: object, info: { name: string|null, version: string|null } } | null} */
  let connection = null;
  let snapshot = null;
  let lastError = null;
  let lastReadAt = 0;
  let inFlight = null;
  let timer = null;
  let stopped = true;
  let statusKey = null;
  let discoveredFingerprint = null;
  let widgetFingerprint = null;
  let seeded = false;
  // Access points offline at the previous read, to log a return once.
  const offline = new Set();
  // Presence of each followed client at the previous read (1 or 0).
  const presenceBefore = new Map();

  // --- Gladys side ----------------------------------------------------------

  async function setStatus(key, connected, message) {
    if (statusKey === key) return;
    statusKey = key;
    await gladys.setConnectionStatus(connected, message).catch((err) => {
      statusKey = null;
      logger.debug(`setConnectionStatus failed (${err.message})`);
    });
  }

  /** Our devices the user added to Gladys, with their parsed ids. */
  function createdDevices() {
    return (gladys.devices ?? [])
      .map((device) => ({ device, parsed: parseDeviceId(gladys, device.external_id) }))
      .filter(({ parsed }) => parsed);
  }

  /** The name given in Gladys to one of our devices, or the fallback. */
  function nameOf(kind, key, fallback) {
    const id = gladys.externalIds(kind, key).device;
    return (gladys.devices ?? []).find((device) => device.external_id === id)?.name || fallback;
  }

  /** Before the first read: the clients Gladys knows as present keep their delay. */
  function seedPresence() {
    if (seeded) return;
    seeded = true;
    for (const { device, parsed } of createdDevices()) {
      if (parsed.kind !== CLIENT) continue;
      const feature = (device.features ?? []).find((f) =>
        String(f.external_id).endsWith(`:${FEATURE.PRESENCE}`),
      );
      if (feature?.last_value === 1) {
        presence.seed(parsed.key);
      }
    }
  }

  const presenceOf = (mac) => presence.presenceOf(mac, config.away_delay, now());

  /**
   * Publish the states of the devices added to Gladys, changed values only
   * (plus the heartbeat). `onlyDevice` limits it to one device.
   */
  async function publishStates(onlyDevice = null) {
    if (!snapshot) return;
    const created = createdDevices().filter(
      ({ device }) => !onlyDevice || device.external_id === onlyDevice,
    );
    if (created.length === 0) return;
    const clientMacs = created
      .filter(({ parsed }) => parsed.kind === CLIENT)
      .map((c) => c.parsed.key);
    const values = featureValues(gladys, snapshot, presenceOf, clientMacs);
    const states = [];
    for (const { device } of created) {
      for (const feature of device.features ?? []) {
        const value = values.get(feature.external_id);
        if (value !== undefined) {
          states.push({ device_feature_external_id: feature.external_id, state: value });
        }
      }
    }
    if (states.length === 0) return;
    try {
      const { count } = await gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      logger.debug(`${count} state(s) published`);
      issues.ok('states', 'States are accepted by Gladys again');
    } catch (err) {
      issues.fail('states', `Publishing the states failed (${err.message})`);
    }
  }

  async function publishDiscovered({ force = false } = {}) {
    if (!snapshot) return;
    const devices = buildDiscoveredDevices(gladys, snapshot, config);
    const fingerprint = JSON.stringify(devices);
    if (!force && fingerprint === discoveredFingerprint) return;
    try {
      await gladys.publishDiscoveredDevices(devices);
      discoveredFingerprint = fingerprint;
      issues.ok('discovery', 'Discovered devices accepted by Gladys again');
    } catch (err) {
      issues.fail('discovery', `Publishing the discovered devices failed (${err.message})`);
    }
  }

  function widgetContent(language, settings = {}) {
    return buildNetworkContent({
      snapshot,
      language,
      configured: isConfigured(config),
      wlanControl: config.allow_wlan_control,
      error: lastError,
      settings,
      nameOf,
    });
  }

  function refreshWidget({ force = false } = {}) {
    const fingerprint = JSON.stringify(widgetContent('en'));
    if (!force && fingerprint === widgetFingerprint) return;
    widgetFingerprint = fingerprint;
    Promise.resolve(gladys.requestWidgetRefresh(WIDGET.NETWORK)).catch(() => {});
  }

  /** The events of a read: access points gone offline, followed clients come or gone. */
  function collectEvents(previous) {
    const events = apEvents(gladys, previous, snapshot);
    const seen = new Map(snapshot.clients.map((client) => [client.mac, client]));
    const apNames = new Map(snapshot.aps.map((ap) => [ap.mac, ap.name]));
    const followed = new Set();
    for (const { device, parsed } of createdDevices()) {
      if (parsed.kind !== CLIENT) continue;
      followed.add(parsed.key);
      const now1 = presenceOf(parsed.key);
      const before = presenceBefore.get(parsed.key);
      presenceBefore.set(parsed.key, now1);
      if (before === undefined || before === now1) continue;
      const client = seen.get(parsed.key);
      events.push(
        presenceEvent(
          gladys,
          { mac: parsed.key, name: device.name },
          now1 === 1,
          client && { ...client, apName: client.apName ?? apNames.get(client.ap) ?? null },
        ),
      );
    }
    for (const mac of presenceBefore.keys()) {
      if (!followed.has(mac)) presenceBefore.delete(mac);
    }
    return events;
  }

  async function fireEvents(events) {
    for (const event of events) {
      try {
        await gladys.publishSceneEvent(event.key, event.data);
        logger.debug(`Scene event ${event.key}`);
        issues.ok('scene-events', 'Scene events accepted by Gladys again');
      } catch (err) {
        issues.fail('scene-events', `Scene event ${event.key} refused (${err.message})`);
      }
    }
  }

  function logApChanges(previous) {
    for (const ap of snapshot.aps) {
      if (!ap.online && !offline.has(ap.mac)) {
        offline.add(ap.mac);
        // At the first read, an offline AP is a state, not news.
        if (previous) logger.info(`Access point ${ap.name} is offline`);
      } else if (ap.online && offline.delete(ap.mac)) {
        logger.info(`Access point ${ap.name} is back online`);
      }
    }
  }

  /**
   * An access point that vanished from the controller's list is offline, not
   * frozen in its last state: one that was in the previous read, or that the
   * user added to Gladys, is kept as offline.
   */
  function withMissingAps(aps, previous) {
    const result = [...aps];
    const listed = new Set(aps.map((ap) => ap.mac));
    for (const ap of previous?.aps ?? []) {
      if (!listed.has(ap.mac) && ap.online) {
        result.push({ ...ap, online: false, missing: true });
        listed.add(ap.mac);
      }
    }
    for (const { device, parsed } of createdDevices()) {
      if (parsed.kind === AP && !listed.has(parsed.key)) {
        const before = previous?.aps.find((ap) => ap.mac === parsed.key);
        result.push({
          ...(before ?? { mac: parsed.key, name: device.name, model: '', ip: null }),
          online: false,
          missing: true,
        });
        listed.add(parsed.key);
      }
    }
    return result;
  }

  // --- Controller side ------------------------------------------------------

  // One connection at a time: concurrent callers share the one being opened,
  // and a connection opened for a previous generation (a config changed, a
  // connection test) is closed instead of installed. The controller caps the
  // administrator sessions: none may be left open.
  let generation = 0;
  let connecting = null;

  function dropConnection() {
    generation += 1;
    connecting = null;
    const old = connection;
    connection = null;
    if (old) old.client.close().catch(() => {});
  }

  function ensureConnection() {
    if (connection) return Promise.resolve(connection);
    if (connecting) return connecting;
    const mine = generation;
    const client = createClient(config);
    const attempt = client
      .systemInfo()
      .then((info) => {
        if (mine !== generation) {
          client.close().catch(() => {});
          const err = new Error('connection superseded');
          err.superseded = true;
          throw err;
        }
        connection = { client, info };
        logger.info(
          `Connected to the Ruckus controller${info.name ? ` ${info.name}` : ''}` +
            `${info.version ? ` (${info.version})` : ''}`,
        );
        return connection;
      })
      .catch((err) => {
        client.close().catch(() => {});
        throw err;
      })
      .finally(() => {
        if (connecting === attempt) connecting = null;
      });
    connecting = attempt;
    return attempt;
  }

  // Commands in progress: a restart or a connection test waits for them
  // before closing the session they use.
  const commandsInFlight = new Set();
  function tracked(work) {
    const promise = Promise.resolve().then(work);
    const settled = promise.catch(() => {});
    commandsInFlight.add(settled);
    settled.finally(() => commandsInFlight.delete(settled));
    return promise;
  }
  async function settle() {
    while (inFlight || commandsInFlight.size > 0) {
      if (inFlight) await inFlight;
      await Promise.all([...commandsInFlight]);
    }
  }

  // A restart and a connection test close the session: one at a time.
  let exclusiveChain = Promise.resolve();
  function exclusive(work) {
    const run = exclusiveChain.then(work);
    exclusiveChain = run.catch(() => {});
    return run;
  }

  /** One read of the network, and everything that follows from it. */
  async function read() {
    if (!isConfigured(config)) {
      await setStatus('not-configured', false, localized(TEXT.notConfigured));
      return;
    }
    if (gladys.connected === false) {
      logger.debug('Gladys unreachable: read skipped');
      return;
    }
    seedPresence();
    lastReadAt = now();
    let fresh;
    try {
      const { client } = await ensureConnection();
      fresh = await client.snapshot();
    } catch (err) {
      // Opened for a previous configuration: the new one reads next.
      if (err.superseded) return;
      // Credentials or address refused: start from the login next time.
      if (err.kind && err.kind !== ERROR_KINDS.REFUSED) {
        dropConnection();
      }
      lastError = withReason(TEXT.unreachable, err);
      issues.fail('controller', `Ruckus controller unreachable: ${pick(reasonOf(err), 'en')}`);
      logger.debug(`Read failed: ${err.message}`);
      await setStatus(`error:${err.kind ?? err.name}`, false, lastError);
      refreshWidget();
      return;
    }
    issues.ok('controller', 'Ruckus controller reachable again');
    lastError = null;
    await setStatus('ok', true);

    const previous = snapshot;
    // The app's clock dates the read: presence compares it with the same clock.
    snapshot = { ...fresh, aps: withMissingAps(fresh.aps, previous), at: now() };
    presence.update(snapshot);
    logApChanges(previous);
    logger.debug(
      `Read: ${snapshot.aps.length} AP(s), ${snapshot.wlans.length} WLAN(s), ` +
        `${snapshot.clients.length} client(s)`,
    );
    await publishDiscovered();
    await publishStates();
    await fireEvents(collectEvents(previous));
    refreshWidget();
  }

  /** Read now, or join the read in progress. */
  function readNow() {
    if (!inFlight) {
      inFlight = read()
        .catch((err) => logger.error(`Read cycle failed (${err.message})`))
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!timers || stopped) return;
    timer = setTimeout(async () => {
      timer = null;
      // The core's onPoll may just have read the network: no second read.
      if (now() - lastReadAt >= pollIntervalMs(config) / 2) {
        await readNow();
      }
      schedule();
    }, pollIntervalMs(config));
    timer.unref?.();
  }

  /** A new config, a (re)connection to Gladys: start over. */
  function restart(newConfig) {
    return exclusive(() => restartNow(newConfig));
  }

  async function restartNow(newConfig) {
    // A read or a command in progress uses the previous config: let it end.
    await settle();
    config = normalizeConfig(newConfig);
    dropConnection();
    snapshot = null;
    discoveredFingerprint = null;
    statusKey = null;
    presenceBefore.clear();
    stopped = false;
    schedule();
    await readNow();
  }

  const commands = createCommands({
    getConfig: () => config,
    isConfigured: () => isConfigured(config),
    session: async () => {
      const { client } = await ensureConnection();
      return { client, snapshot };
    },
    refresh: () => {
      publishStates().catch(() => {});
      refreshWidget();
      // Let the controller apply the change before reading it again.
      if (timers) setTimeout(() => readNow(), 5000).unref?.();
    },
    logger,
  });

  // --- Handlers -------------------------------------------------------------

  function register() {
    gladys.onScanRequest(async () => {
      logger.debug('Scan requested');
      await readNow();
      await publishDiscovered({ force: true });
    });

    gladys.onPoll(async (device) => {
      // Fallback of the timer: one read covers the whole network.
      if (now() - lastReadAt >= pollIntervalMs(config) * 0.9) {
        await readNow();
      } else {
        logger.debug(
          `onPoll skipped (read ${now() - lastReadAt} ms ago) for ${device.external_id}`,
        );
      }
    });

    const onAdded = async (device) => {
      // The SDK forgot what it had published for this device: send it now.
      await publishStates(device.external_id);
      refreshWidget({ force: true });
    };
    gladys.onDeviceCreated(onAdded);
    gladys.onDeviceUpdated(onAdded);
    gladys.onDeviceDeleted(async () => {
      refreshWidget({ force: true });
    });

    gladys.onConfigUpdated(async (newConfig) => {
      logger.info('Configuration updated');
      await restart(newConfig);
    });

    gladys.onAction('test_connection', () => exclusive(testConnection));

    async function testConnection() {
      logger.info('Action: connection test');
      await settle();
      // A fresh login, to test the credentials themselves.
      dropConnection();
      await readNow();
      if (!isConfigured(config)) {
        throw new ActionFailure(localized(TEXT.notConfigured));
      }
      if (!snapshot || lastError) {
        throw new ActionFailure(lastError ?? localized(TEXT.notReady));
      }
      return localized(TEXT.testOk, {
        name: connection?.info.name ?? 'Ruckus',
        version: connection?.info.version ?? '?',
        aps: snapshot.aps.length,
        wlans: snapshot.wlans.length,
        clients: snapshot.clients.length,
      });
    }
    gladys.onAction('set_wlan', (fields) => tracked(() => commands.setWlan(fields)));
    gladys.onSceneAction('set_wlan', async (fields) => {
      await tracked(() => commands.setWlan(fields));
    });

    gladys.onWidgetGet(WIDGET.NETWORK, async ({ language, settings }) =>
      widgetContent(language, settings ?? {}),
    );
    gladys.onWidgetAction(WIDGET.NETWORK, async (actionKey) => {
      if (actionKey !== WIDGET_ACTION.GUEST_ON && actionKey !== WIDGET_ACTION.GUEST_OFF) {
        throw new ActionFailure(localized(TEXT.invalidState));
      }
      return tracked(() =>
        commands.setWlan({ state: actionKey === WIDGET_ACTION.GUEST_ON ? 'on' : 'off' }),
      );
    });

    gladys.on('connected', async () => {
      try {
        await restart(await gladys.getConfig());
      } catch (err) {
        logger.error(`Post-connection initialization failed (${err.message})`);
        await gladys.setConnectionStatus(false, localized(TEXT.initFailed)).catch(() => {});
      }
    });
  }

  return {
    register,
    restart,
    readNow,
    stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      dropConnection();
    },
    /** For the tests. */
    get snapshot() {
      return snapshot;
    },
    get config() {
      return config;
    },
  };
}
