// -----------------------------------------------------------------------------
// The client of the Ruckus AJAX API, against the fake Unleashed controller:
// login and CSRF token (header and legacy page), member redirect, expired
// session, refusals, and the parsing of the fixtures.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRuckusClient } from '../src/ruckus/client.js';
import { ERROR_KINDS } from '../src/ruckus/errors.js';
import { normalizeOrigin } from '../src/ruckus/http.js';
import { clientOnWlan, macKey, toAccessPoint, toWlan } from '../src/ruckus/model.js';
import { PASSWORD, USERNAME, createRuckusState, startFakeRuckus } from './helpers/fakeRuckus.js';

async function withFake(edit, work) {
  const state = createRuckusState();
  edit(state);
  const fake = await startFakeRuckus({ state });
  try {
    await work(fake);
  } finally {
    await fake.close();
  }
}

const clientFor = (fake, overrides = {}) =>
  createRuckusClient(
    { controller_url: fake.url, username: USERNAME, password: PASSWORD, ...overrides },
    { now: () => 1765190400000 },
  );

test('logs in, reads the identity and a full snapshot of the fixtures', async () => {
  await withFake(
    () => {},
    async (fake) => {
      const client = clientFor(fake);
      assert.deepEqual(await client.systemInfo(), {
        name: 'Ruckus-Unleashed',
        version: '200.15.6.12 build 304',
        model: 'r650',
      });
      const snapshot = await client.snapshot();
      assert.deepEqual(
        snapshot.aps.map((ap) => [ap.mac, ap.name, ap.model, ap.online]),
        [
          ['24792a000001', 'Living room', 'R650', true],
          ['24792a000002', 'Upstairs', 'R550', true],
          ['24792a000003', 'Garage', 'R510', false],
        ],
      );
      assert.deepEqual(
        snapshot.clients.map((c) => [c.mac, c.name, c.ap, c.ssid]),
        [
          ['a483e7000011', 'Alice-iPhone', '24792a000001', 'Home'],
          ['3c286d000012', 'Pixel-de-Bob', '24792a000002', 'Home'],
          // No hostname: the guest user name, and the entity decoded.
          ['2afe6a000013', 'Guest-33', '24792a000001', 'Guests & friends'],
        ],
      );
      assert.deepEqual(snapshot.wlans, [
        { id: '0', name: 'Home', ssid: 'Home', guest: false, enabled: true },
        { id: '1', name: 'Guest', ssid: 'Guests & friends', guest: true, enabled: true },
        { id: '2', name: 'IoT', ssid: 'IoT', guest: false, enabled: false },
      ]);
      // No passphrase survives the parsing.
      assert.ok(!JSON.stringify(snapshot).includes('passphrase'));
      // One login for the four requests, the CSRF token sent on each.
      assert.equal(fake.logins.ok, 1);
      const posts = fake.requests.filter((r) => r.method === 'POST');
      assert.equal(posts.length, 5); // cluster check + system + ap + client + wlans
      assert.ok(posts.every((r) => r.headers['x-csrf-token'] && r.headers.cookie));
      await client.close();
      assert.equal(fake.logins.logouts, 1);
      assert.equal(fake.sessionCount, 0);
    },
  );
});

test('the password never appears in a request other than the login', async () => {
  await withFake(
    () => {},
    async (fake) => {
      const client = clientFor(fake);
      await client.snapshot();
      const leaking = fake.requests.filter(
        (r) =>
          (r.query.includes(encodeURIComponent(PASSWORD).replace(/%20/g, '+')) ||
            r.body.includes(PASSWORD)) &&
          !r.query.includes('ok=Log+In'),
      );
      assert.deepEqual(leaking, []);
    },
  );
});

test('an expired session logs in again once, transparently', async () => {
  await withFake(
    () => {},
    async (fake) => {
      const client = clientFor(fake);
      await client.snapshot();
      fake.expireSessions();
      const snapshot = await client.snapshot();
      assert.equal(snapshot.aps.length, 3);
      assert.equal(fake.logins.ok, 2);
    },
  );
});

test('a wrong password is an authentication error', async () => {
  await withFake(
    () => {},
    async (fake) => {
      const client = clientFor(fake, { password: 'wrong' });
      await assert.rejects(client.snapshot(), { kind: ERROR_KINDS.AUTH });
      assert.equal(fake.logins.refused, 1);
    },
  );
});

test('older firmware: the CSRF token comes from _csrfTokenVar.jsp', async () => {
  await withFake(
    (state) => {
      state.legacyCsrf = true;
      state.loginPath = '/admin10/login.jsp'; // ZoneDirector 10
    },
    async (fake) => {
      const snapshot = await clientFor(fake).snapshot();
      assert.equal(snapshot.wlans.length, 3);
      assert.ok(fake.requests.some((r) => r.path === '/admin10/_csrfTokenVar.jsp'));
      assert.ok(fake.requests.some((r) => r.path === '/admin10/_cmdstat.jsp'));
    },
  );
});

test('an Unleashed member redirects to the master first', async () => {
  await withFake(
    (state) => {
      state.member = true;
    },
    async (fake) => {
      const snapshot = await clientFor(fake).snapshot();
      assert.equal(snapshot.aps.length, 3);
    },
  );
});

test('the standby controller, a rebuilding network and another server are refused clearly', async () => {
  await withFake(
    (state) => {
      state.standby = true;
    },
    async (fake) => {
      await assert.rejects(clientFor(fake).snapshot(), {
        kind: ERROR_KINDS.STANDBY,
        detail: '192.0.2.7',
      });
    },
  );
  await withFake(
    (state) => {
      state.rebuilding = true;
    },
    async (fake) => {
      await assert.rejects(clientFor(fake).snapshot(), { kind: ERROR_KINDS.TEMPORARY });
    },
  );
  await withFake(
    (state) => {
      state.loginPath = '/index.html';
    },
    async (fake) => {
      await assert.rejects(clientFor(fake).snapshot(), { kind: ERROR_KINDS.TEMPORARY });
    },
  );
  await assert.rejects(
    createRuckusClient({ controller_url: '', username: 'a', password: 'b' }).snapshot(),
    { kind: ERROR_KINDS.NOT_RUCKUS },
  );
});

test('an address that answers 404 is not a Ruckus controller', async () => {
  const send = async () => ({ status: 404, headers: {}, text: '' });
  const client = createRuckusClient(
    { controller_url: '192.0.2.1', username: 'a', password: 'b' },
    { send },
  );
  await assert.rejects(client.snapshot(), { kind: ERROR_KINDS.NOT_RUCKUS, detail: 'HTTP 404' });
});

test('a controller that does not answer is a transport error', async () => {
  const client = createRuckusClient(
    { controller_url: 'http://127.0.0.1:1', username: 'a', password: 'b' },
    { timeoutMs: 2000 },
  );
  await assert.rejects(client.snapshot(), { name: 'RuckusTransportError' });
});

test('turns a WLAN off and on, and reports a refusal', async () => {
  await withFake(
    () => {},
    async (fake) => {
      const client = clientFor(fake);
      const { wlans } = await client.snapshot();
      await client.setWlanEnabled(wlans[1], false);
      assert.equal(fake.state.wlans[1]['enable-type'], '1');
      await client.setWlanEnabled(wlans[1], true);
      assert.equal(fake.state.wlans[1]['enable-type'], '0');
      fake.state.refuseWlanChange = true;
      await assert.rejects(client.setWlanEnabled(wlans[1], false), {
        kind: ERROR_KINDS.REFUSED,
        detail: 'WLAN is in use by a WLAN group',
      });
    },
  );
});

test('the model helpers', () => {
  assert.equal(macKey('24:79:2A:00:00:01'), '24792a000001');
  assert.equal(macKey('nope'), null);
  assert.equal(normalizeOrigin('192.0.2.1'), 'https://192.0.2.1');
  assert.equal(normalizeOrigin(' https://unleashed.local/admin/ '), 'https://unleashed.local');
  assert.equal(normalizeOrigin('http://[::1'), '');
  assert.equal(toAccessPoint({ mac: '24:79:2a:00:00:09', state: 'Connected' }).online, true);
  assert.equal(toAccessPoint({ mac: '24:79:2a:00:00:09', state: '0' }).online, false);
  assert.equal(toAccessPoint({ mac: '24:79:2a:00:00:09' }).name, '24:79:2a:00:00:09');
  assert.equal(toWlan({ id: 'x', name: 'a' }), null);
  assert.equal(toWlan({ id: '4', name: 'a' }).enabled, true);
  const wlan = { id: '1', name: 'Guest', ssid: 'Guests' };
  assert.ok(clientOnWlan(wlan, { wlanId: '1' }));
  assert.ok(!clientOnWlan(wlan, { wlanId: '2', wlanName: 'Guest' }));
  assert.ok(clientOnWlan(wlan, { wlanId: null, wlanName: 'Guest' }));
  assert.ok(clientOnWlan(wlan, { wlanId: null, wlanName: null, ssid: 'Guests' }));
});
