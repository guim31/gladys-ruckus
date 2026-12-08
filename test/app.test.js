// -----------------------------------------------------------------------------
// The whole integration against the fake Unleashed controller and the SDK's
// fake Gladys: discovery, states, presence and its delay, scene events,
// actions (success in green, failure in red), widget, logs and the
// container's own refresh timer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createApp } from '../src/app.js';
import { createClock, createRecordingLogger, createWorld } from './helpers/world.js';
import { PASSWORD, USERNAME, startFakeRuckus } from './helpers/fakeRuckus.js';

const SEL = 'ext:test-integration:';
const ALICE = `${SEL}client:a483e7000011`;
const GARAGE = `${SEL}ap:24792a000003`;
const LIVING = `${SEL}ap:24792a000001`;
const GUEST = `${SEL}wlan:1`;

const isLanguages = (value) =>
  value && ['en', 'fr', 'de', 'es'].every((lang) => typeof value[lang] === 'string');

test('discovers the access points, the WLANs and the clients, and publishes their states', async () => {
  const world = await createWorld();
  try {
    const ids = world.gladys.fake.discoveredDevices.map((d) => d.external_id);
    assert.deepEqual(ids, [
      LIVING,
      `${SEL}ap:24792a000002`,
      GARAGE,
      `${SEL}wlan:0`,
      GUEST,
      `${SEL}wlan:2`,
      ALICE,
      `${SEL}client:3c286d000012`,
      `${SEL}client:2afe6a000013`,
    ]);
    const living = world.gladys.fake.discoveredDevices[0];
    assert.equal(living.name, 'Living room');
    assert.equal(living.model, 'Ruckus R650');
    assert.deepEqual(
      living.features.map((f) => f.name),
      ['En ligne', 'Clients Wi-Fi'],
    );
    assert.equal(world.gladys.fake.connectionStatus.connected, true);

    await world.addDevices();
    const last = (id) => world.gladys.fake.lastState(id);
    assert.equal(last(`${LIVING}:online`), 1);
    assert.equal(last(`${LIVING}:clients`), 2);
    assert.equal(last(`${GARAGE}:online`), 0);
    // An offline AP has no client count rather than a made-up 0.
    assert.equal(last(`${GARAGE}:clients`), undefined);
    assert.equal(last(`${SEL}wlan:0:clients`), 2);
    assert.equal(last(`${GUEST}:clients`), 1);
    assert.equal(last(`${GUEST}:enabled`), 1);
    assert.equal(last(`${SEL}wlan:2:enabled`), 0);
    assert.equal(last(`${ALICE}:presence`), 1);
  } finally {
    await world.close();
  }
});

test('with client discovery off, only the clients already added are offered', async () => {
  const world = await createWorld({ config: { discover_clients: false } });
  try {
    assert.equal(world.gladys.fake.discoveredDevices.length, 6);
  } finally {
    await world.close();
  }
});

test('presence keeps the departure delay, and fires client_left then client_arrived', async () => {
  const world = await createWorld();
  try {
    await world.addDevices((d) => d.external_id === ALICE);
    const alice = world.ruckus.state.clients.shift();
    await world.app.readNow();
    // Gone for less than the delay: still present, no event.
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 1);
    assert.equal(world.gladys.fake.sceneEvents.length, 0);

    world.now.advance(6 * 60 * 1000);
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 0);
    assert.deepEqual(
      world.gladys.fake.sceneEvents.map((e) => [e.key ?? e.trigger_key, e.data]),
      [['client_left', { client: ALICE, name: 'Alice-iPhone', mac: 'a4:83:e7:00:00:11' }]],
    );

    world.ruckus.state.clients.push({ ...alice, 'ap-name': '' });
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 1);
    const arrived = world.gladys.fake.sceneEvents.at(-1);
    assert.equal(arrived.key ?? arrived.trigger_key, 'client_arrived');
    assert.equal(arrived.data.ssid, 'Home');
    // No ap-name in the client entry: the AP's own name.
    assert.equal(arrived.data.ap_name, 'Living room');
  } finally {
    await world.close();
  }
});

test('a controller that does not answer never makes anybody leave', async () => {
  const world = await createWorld();
  try {
    await world.addDevices((d) => d.external_id === ALICE);
    await world.ruckus.close();
    world.now.advance(30 * 60 * 1000);
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 1);
    assert.equal(world.gladys.fake.connectionStatus.connected, false);
  } finally {
    world.app.stop();
    await world.gladys.disconnect();
  }
});

test('ap_offline fires once when an access point drops, and the logs say it once', async () => {
  const world = await createWorld();
  try {
    world.ruckus.state.aps[0].state = '0';
    await world.app.readNow();
    await world.app.readNow();
    const events = world.gladys.fake.sceneEvents;
    assert.equal(events.length, 1);
    assert.equal(events[0].key ?? events[0].trigger_key, 'ap_offline');
    assert.deepEqual(events[0].data, {
      ap: LIVING,
      ap_name: 'Living room',
      model: 'R650',
      mac: '24:79:2a:00:00:01',
    });
    const info = world.logger.at('info').map((l) => l.text);
    assert.equal(info.filter((t) => t.includes('Living room is offline')).length, 1);
    // The Garage AP was already offline at the first read: a state, not news.
    assert.ok(!info.some((t) => t.includes('Garage')));
    world.ruckus.state.aps[0].state = '1';
    await world.app.readNow();
    assert.ok(world.logger.at('info').some((l) => l.text.includes('Living room is back online')));
  } finally {
    await world.close();
  }
});

test('a normal read cycle writes nothing at info level, and an expired session is silent', async () => {
  const world = await createWorld();
  try {
    await world.addDevices();
    const before = world.logger.at('info').length;
    await world.app.readNow();
    world.ruckus.expireSessions();
    await world.app.readNow();
    assert.equal(world.logger.at('info').length, before);
    assert.equal(world.ruckus.logins.ok, 2);
  } finally {
    await world.close();
  }
});

test('a refused password: one warning, a status in four languages, no secret in the logs', async () => {
  const world = await createWorld({ config: { password: 'wrong-password' } });
  try {
    await world.app.readNow();
    await world.app.readNow();
    const status = world.gladys.fake.connectionStatus;
    assert.equal(status.connected, false);
    assert.ok(isLanguages(status.message), JSON.stringify(status));
    assert.match(status.message.fr, /mot de passe refusé/);
    assert.equal(world.logger.at('warn').length, 1);
    const all = world.logger.lines.map((l) => l.text).join('\n');
    assert.ok(!all.includes('wrong-password'));
    assert.ok(!all.includes(PASSWORD));
  } finally {
    await world.close();
  }
});

test('test_connection: green with the counts, red with the reason', async () => {
  const world = await createWorld();
  try {
    const ok = await world.gladys.fake.action('test_connection', {});
    assert.equal(ok.success, true);
    assert.match(
      ok.data.message.fr,
      /Connecté à Ruckus-Unleashed \(200\.15\.6\.12 build 304\) : 3 borne/,
    );
    assert.ok(world.ruckus.logins.logouts >= 1, 'the previous session is closed');

    world.gladys.fake.config = { ...world.config, password: 'nope' };
    await world.gladys.fake.configUpdated({ ...world.config, password: 'nope' });
    const ko = await world.gladys.fake.action('test_connection', {});
    assert.equal(ko.success, false);
    assert.match(ko.error.fr, /Contrôleur Ruckus injoignable : identifiant ou mot de passe refusé/);
  } finally {
    await world.close();
  }
});

test('set_wlan: refused while not allowed, then turns the guest WLAN off and on', async () => {
  const world = await createWorld();
  try {
    const refused = await world.gladys.fake.action('set_wlan', { state: 'off' });
    assert.equal(refused.success, false);
    assert.match(refused.error.fr, /Autoriser l'activation des WLAN/);
    assert.equal(world.ruckus.state.wlans[1]['enable-type'], '0');

    await world.gladys.fake.configUpdated({ ...world.config, allow_wlan_control: true });
    await world.addDevices((d) => d.external_id === GUEST);
    const off = await world.gladys.fake.action('set_wlan', { state: 'off' });
    assert.equal(off.success, true, JSON.stringify(off));
    assert.equal(off.data.message.fr, 'WLAN Guest désactivé.');
    assert.equal(world.ruckus.state.wlans[1]['enable-type'], '1');
    // The state follows at once, before the next read.
    assert.equal(world.gladys.fake.lastState(`${GUEST}:enabled`), 0);

    const on = await world.gladys.fake.sceneAction('set_wlan', { wlan: 'iot', state: 'on' });
    assert.equal(on.success, true, JSON.stringify(on));
    assert.equal(world.ruckus.state.wlans[2]['enable-type'], '0');

    const unknown = await world.gladys.fake.action('set_wlan', { wlan: 'Office', state: 'on' });
    assert.equal(unknown.success, false);
    assert.equal(unknown.error.fr, 'Aucun WLAN nommé « Office ». WLAN : Home, Guest, IoT.');

    const badState = await world.gladys.fake.action('set_wlan', { state: 'maybe' });
    assert.equal(badState.success, false);
    assert.ok(isLanguages(badState.error));

    world.ruckus.state.refuseWlanChange = true;
    const controllerRefusal = await world.gladys.fake.action('set_wlan', { state: 'off' });
    assert.equal(controllerRefusal.success, false);
    assert.match(controllerRefusal.error.fr, /Le contrôleur a refusé le changement/);

    world.ruckus.state.wlans[1]['is-guest'] = 'false';
    await world.app.readNow();
    const noGuest = await world.gladys.fake.sceneAction('set_wlan', { state: 'off' });
    assert.equal(noGuest.success, false);
    assert.match(noGuest.error.fr, /Aucun WLAN invité/);
  } finally {
    await world.close();
  }
});

test('the widget: counts, WLANs, offline APs, and the guest button only when allowed', async () => {
  const world = await createWorld({
    devices: [{ external_id: GUEST, name: 'Wi-Fi des amis', features: [] }],
  });
  try {
    const content = (await world.gladys.fake.widgetGet('network', { language: 'fr', settings: {} }))
      .data.content;
    assert.deepEqual(validateWidgetContent(content), []);
    assert.deepEqual(
      content.components.filter((c) => c.type === 'value').map((c) => [c.label, c.value]),
      [
        ['Clients Wi-Fi', 3],
        ['Bornes en ligne', '2/3'],
        ['Invités', 1],
      ],
    );
    const rows = content.components.find((c) => c.type === 'status').items;
    assert.deepEqual(
      rows.map((r) => [r.label, r.value]),
      [
        ['Home', 'Activé · 2'],
        // The name given in Gladys.
        ['Wi-Fi des amis', 'Activé · 1'],
        ['IoT', 'Désactivé'],
        ['Garage', 'Hors ligne'],
      ],
    );
    assert.ok(!content.components.some((c) => c.type === 'button'));

    await world.gladys.fake.configUpdated({ ...world.config, allow_wlan_control: true });
    const allowed = (await world.gladys.fake.widgetGet('network', { language: 'de', settings: {} }))
      .data.content;
    assert.deepEqual(validateWidgetContent(allowed), []);
    const button = allowed.components.find((c) => c.type === 'button');
    assert.equal(button.label, 'Gäste-WLAN aus');
    assert.deepEqual(button.action, { key: 'guest_off', confirm: true });

    const hidden = (
      await world.gladys.fake.widgetGet('network', {
        language: 'en',
        settings: { show_guest_button: false, show_wlans: false },
      })
    ).data.content;
    assert.ok(!hidden.components.some((c) => c.type === 'button'));
    const hiddenRows = hidden.components.find((c) => c.type === 'status').items;
    assert.deepEqual(
      hiddenRows.map((r) => r.label),
      ['Garage'],
    );

    const ack = await world.gladys.fake.widgetAction('network', 'guest_off', {}, { settings: {} });
    assert.equal(ack.success, true, JSON.stringify(ack));
    assert.equal(world.ruckus.state.wlans[1]['enable-type'], '1');
    const after = (await world.gladys.fake.widgetGet('network', { language: 'en', settings: {} }))
      .data.content;
    assert.equal(after.components.find((c) => c.type === 'button').action.key, 'guest_on');
  } finally {
    await world.close();
  }
});

test('the widget before configuration and before the first read', async () => {
  const gladys = createFakeGladys({ config: {} });
  const app = createApp({ gladys, timers: false, logger: createRecordingLogger() });
  app.register();
  await gladys.connect();
  try {
    const content = (await gladys.fake.widgetGet('network', { language: 'es', settings: {} })).data
      .content;
    assert.deepEqual(validateWidgetContent(content), []);
    assert.equal(content.components[0].text, 'Configure primero la integración.');
    assert.ok(isLanguages(gladys.fake.connectionStatus.message));
  } finally {
    app.stop();
    await gladys.disconnect();
  }
});

test('a device added in Gladys gets all its states at once, and the widget a refresh', async () => {
  const world = await createWorld();
  try {
    const refreshes = world.gladys.fake.widgetRefreshes.length;
    const [device] = await world.addDevices((d) => d.external_id === GARAGE);
    assert.equal(world.gladys.fake.lastState(`${device.external_id}:online`), 0);
    assert.ok(world.gladys.fake.widgetRefreshes.length > refreshes);
  } finally {
    await world.close();
  }
});

test('the container reads the controller on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fake = await startFakeRuckus();
  const now = createClock();
  const gladys = createFakeGladys({
    config: {
      controller_url: fake.url,
      username: USERNAME,
      password: PASSWORD,
      poll_interval: '30',
    },
  });
  const app = createApp({ gladys, timers: true, now, logger: createRecordingLogger() });
  app.register();
  await gladys.connect();
  try {
    const reads = () =>
      fake.requests.filter((r) => r.method === 'POST' && r.body.includes("<ap LEVEL='1' />"))
        .length;
    assert.equal(reads(), 1);
    now.advance(30000);
    t.mock.timers.tick(30000);
    // Let the read triggered by the timer finish (real network I/O).
    for (let i = 0; i < 50 && reads() < 2; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(reads(), 2);
  } finally {
    app.stop();
    await gladys.disconnect();
    await fake.close();
  }
});

test('onPoll is a fallback: skipped right after a read, reads once a period has passed', async () => {
  const world = await createWorld();
  try {
    const reads = () =>
      world.ruckus.requests.filter((r) => r.body.includes("<ap LEVEL='1' />")).length;
    const [device] = await world.addDevices((d) => d.external_id === LIVING);
    await world.gladys.fake.poll(device);
    assert.equal(reads(), 1);
    world.now.advance(60000);
    await world.gladys.fake.poll(device);
    assert.equal(reads(), 2);
  } finally {
    await world.close();
  }
});

test('a controller outage longer than the delay makes nobody leave at its first answer', async () => {
  const world = await createWorld();
  try {
    await world.addDevices((d) => d.external_id === ALICE);
    world.ruckus.state.rebuilding = true;
    world.ruckus.expireSessions();
    world.now.advance(10 * 60 * 1000);
    await world.app.readNow();
    world.ruckus.state.rebuilding = false;
    // Back, without Alice's phone yet (not reassociated).
    world.ruckus.state.clients.shift();
    world.now.advance(60 * 1000);
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 1);
    assert.equal(world.gladys.fake.sceneEvents.length, 0);
    // The delay counts from that first read that missed it.
    world.now.advance(5 * 60 * 1000);
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${ALICE}:presence`), 0);
  } finally {
    await world.close();
  }
});

test('an access point that vanishes from the list goes offline and fires ap_offline', async () => {
  const world = await createWorld();
  try {
    await world.addDevices((d) => d.external_id === LIVING);
    world.ruckus.state.aps.shift();
    await world.app.readNow();
    assert.equal(world.gladys.fake.lastState(`${LIVING}:online`), 0);
    const events = world.gladys.fake.sceneEvents.map((e) => e.key ?? e.trigger_key);
    assert.deepEqual(events, ['ap_offline']);
    await world.app.readNow();
    assert.equal(world.gladys.fake.sceneEvents.length, 1);
    assert.equal(world.gladys.fake.lastState(`${LIVING}:online`), 0);
  } finally {
    await world.close();
  }
});

test('concurrent connection test and widget button leave no orphan session', async () => {
  const world = await createWorld({ config: { allow_wlan_control: true } });
  try {
    await world.gladys.fake.configUpdated({ ...world.config, allow_wlan_control: true });
    await Promise.all([
      world.gladys.fake.action('test_connection', {}),
      world.gladys.fake.widgetAction('network', 'guest_off', {}, { settings: {} }),
      world.gladys.fake.action('test_connection', {}),
    ]);
    // Only the session in use stays open (the logouts are not awaited).
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(world.ruckus.sessionCount, 1);
    world.app.stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(world.ruckus.sessionCount, 0);
  } finally {
    await world.close();
  }
});

test('set_wlan before configuration says so', async () => {
  const gladys = createFakeGladys({ config: { allow_wlan_control: true } });
  const app = createApp({ gladys, timers: false, logger: createRecordingLogger() });
  app.register();
  await gladys.connect();
  try {
    const ack = await gladys.fake.action('set_wlan', { state: 'off' });
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, /Renseignez l'adresse du contrôleur/);
  } finally {
    app.stop();
    await gladys.disconnect();
  }
});
