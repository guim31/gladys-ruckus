// -----------------------------------------------------------------------------
// The Gladys devices built from a read of the Ruckus network.
//
// - One device per access point ("ap"), keyed on its MAC: online, Wi-Fi
//   clients connected to it.
// - One device per WLAN ("wlan"), keyed on the controller's WLAN id: Wi-Fi
//   clients on it, and whether it is on (a guest WLAN is turned on or off by
//   the set_wlan action, never by a device switch).
// - One device per Wi-Fi client ("client"), keyed on its MAC: a presence
//   sensor. The user adds the phones to follow from the Discovery tab.
//
// External ids are forever: `ext:<selector>:ap:<mac>`, `ext:<selector>:wlan:<id>`
// and `ext:<selector>:client:<mac>`, MAC in 12 lowercase hex digits. A feature
// never moves from one device to another (CLAUDE.md, the UniFi lesson).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { NAMES } from './i18n.js';
import { clientOnWlan, macColons } from './ruckus/model.js';

export const AP = 'ap';
export const WLAN = 'wlan';
export const CLIENT = 'client';

export const FEATURE = {
  ONLINE: 'online',
  CLIENTS: 'clients',
  ENABLED: 'enabled',
  PRESENCE: 'presence',
};

// Gladys schedules the fallback onPoll once a minute; the container's own
// timer does the work (src/app.js).
const POLLING = { should_poll: true, poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES };

const sensor = (externalId, name, category, type, max) => ({
  name,
  external_id: externalId,
  category,
  type,
  min: 0,
  max,
  read_only: true,
  has_feedback: false,
  keep_history: true,
});

const binary = (id, name) =>
  sensor(id, name, DEVICE_FEATURE_CATEGORIES.INPUT, DEVICE_FEATURE_TYPES.SENSOR.BINARY, 1);

const counter = (id, name) =>
  sensor(
    id,
    name,
    DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
    DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
    10000,
  );

const names = (config) => NAMES[config.language] ?? NAMES.en;

/**
 * @param {object} gladys GladysIntegration
 * @param {import('./ruckus/model.js').AccessPoint} ap
 * @param {object} config normalized config
 */
export function buildApDevice(gladys, ap, config) {
  const ids = gladys.externalIds(AP, ap.mac);
  const n = names(config);
  const params = [{ name: 'MAC_ADDRESS', value: macColons(ap.mac) }];
  if (ap.ip) params.push({ name: 'IP_ADDRESS', value: ap.ip });
  return {
    name: ap.name,
    external_id: ids.device,
    model: ['Ruckus', ap.model].filter(Boolean).join(' '),
    ...POLLING,
    params,
    features: [
      binary(ids.feature(FEATURE.ONLINE), n.online),
      counter(ids.feature(FEATURE.CLIENTS), n.clients),
    ],
  };
}

/**
 * @param {object} gladys
 * @param {import('./ruckus/model.js').Wlan} wlan
 * @param {object} config
 */
export function buildWlanDevice(gladys, wlan, config) {
  const ids = gladys.externalIds(WLAN, wlan.id);
  const n = names(config);
  return {
    name: wlan.ssid,
    external_id: ids.device,
    model: wlan.guest ? 'Ruckus WLAN (guest)' : 'Ruckus WLAN',
    ...POLLING,
    params: [{ name: 'WLAN_NAME', value: wlan.name }],
    features: [
      counter(ids.feature(FEATURE.CLIENTS), n.clients),
      binary(ids.feature(FEATURE.ENABLED), n.enabled),
    ],
  };
}

/**
 * @param {object} gladys
 * @param {{ mac: string, name: string }} client
 * @param {object} config
 */
export function buildClientDevice(gladys, client, config) {
  const ids = gladys.externalIds(CLIENT, client.mac);
  return {
    name: client.name,
    external_id: ids.device,
    model: 'Ruckus Wi-Fi client',
    ...POLLING,
    params: [{ name: 'MAC_ADDRESS', value: macColons(client.mac) }],
    features: [
      sensor(
        ids.feature(FEATURE.PRESENCE),
        names(config).presence,
        DEVICE_FEATURE_CATEGORIES.PRESENCE_SENSOR,
        DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        1,
      ),
    ],
  };
}

/**
 * Parse one of our device external ids.
 * @param {object} gladys
 * @param {string} externalId
 * @returns {{ kind: string, key: string } | null} key: the MAC, or the WLAN id
 */
export function parseDeviceId(gladys, externalId) {
  const prefix = gladys.externalId('');
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const parts = externalId.slice(prefix.length).split(':');
  if (parts.length !== 2) return null;
  const [kind, key] = parts;
  if ((kind === AP || kind === CLIENT) && /^[0-9a-f]{12}$/.test(key)) {
    return { kind, key };
  }
  if (kind === WLAN && /^\d+$/.test(key)) {
    return { kind, key };
  }
  return null;
}

/**
 * The devices of the Discovery tab: every access point and WLAN, the clients
 * online now (when the option is on), and the clients already added to Gladys
 * even when they are away — the list replaces the previous one.
 * @param {object} gladys
 * @param {import('./ruckus/model.js').Snapshot} snapshot
 * @param {object} config
 */
export function buildDiscoveredDevices(gladys, snapshot, config) {
  const devices = [
    // An AP rebuilt from memory (missing from the list) keeps its published params.
    ...snapshot.aps.filter((ap) => !ap.missing).map((ap) => buildApDevice(gladys, ap, config)),
    ...snapshot.wlans.map((wlan) => buildWlanDevice(gladys, wlan, config)),
  ];
  const clients = new Map();
  for (const device of gladys.devices ?? []) {
    const parsed = parseDeviceId(gladys, device.external_id);
    if (parsed?.kind === CLIENT) {
      clients.set(parsed.key, { mac: parsed.key, name: device.name });
    }
  }
  if (config.discover_clients) {
    for (const client of snapshot.clients) {
      if (!clients.has(client.mac)) clients.set(client.mac, client);
    }
  }
  for (const client of clients.values()) {
    devices.push(buildClientDevice(gladys, client, config));
  }
  return devices;
}

/**
 * Every value the snapshot gives, by feature external id. An offline access
 * point reports no client count rather than a made-up 0.
 * @param {object} gladys
 * @param {import('./ruckus/model.js').Snapshot} snapshot
 * @param {(mac: string) => number} presenceOf 1 present, 0 away
 * @param {Iterable<string>} clientMacs the client devices to report
 * @returns {Map<string, number>}
 */
export function featureValues(gladys, snapshot, presenceOf, clientMacs) {
  const values = new Map();
  for (const ap of snapshot.aps) {
    const ids = gladys.externalIds(AP, ap.mac);
    values.set(ids.feature(FEATURE.ONLINE), ap.online ? 1 : 0);
    if (ap.online) {
      values.set(
        ids.feature(FEATURE.CLIENTS),
        snapshot.clients.filter((client) => client.ap === ap.mac).length,
      );
    }
  }
  for (const wlan of snapshot.wlans) {
    const ids = gladys.externalIds(WLAN, wlan.id);
    values.set(
      ids.feature(FEATURE.CLIENTS),
      snapshot.clients.filter((client) => clientOnWlan(wlan, client)).length,
    );
    values.set(ids.feature(FEATURE.ENABLED), wlan.enabled ? 1 : 0);
  }
  for (const mac of clientMacs) {
    values.set(gladys.externalIds(CLIENT, mac).feature(FEATURE.PRESENCE), presenceOf(mac));
  }
  return values;
}
