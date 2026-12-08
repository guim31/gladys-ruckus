// -----------------------------------------------------------------------------
// A fake Ruckus Unleashed controller, faithful to what aioruckus (the library
// of the Home Assistant integration) expects from a real one:
//
// - GET / answers a 302 to the login page (an Unleashed member first answers
//   "/" on the master, `member: true`);
// - GET <login>?username&password&ok=Log In answers 302 with the session
//   cookie and the CSRF token in the HTTP_X_CSRF_TOKEN header (`legacyCsrf`:
//   no header, the token is served by _csrfTokenVar.jsp instead); a wrong
//   password answers 200, the login form again;
// - POST _cmdstat.jsp / _conf.jsp with XML: a missing or expired session, or a
//   wrong CSRF token, answers 302 to the login page, like the real one; a
//   request it does not understand answers an empty page.
//
// The data come from the anonymized fixtures of test/fixtures/unleashed/.
// Plain HTTP: the client speaks both, and tests never touch the network.
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export const USERNAME = 'gladys';
export const PASSWORD = 'not a real password';

const fixture = (name) =>
  readFileSync(new URL(`../fixtures/unleashed/${name}`, import.meta.url), 'utf8');

/** The attributes of every `<tag ...>` of a fixture (an independent reader). */
function elements(xml, tag) {
  const found = [];
  for (const match of xml.matchAll(new RegExp(`<${tag}\\s([^>]*?)/?>`, 'g'))) {
    const attrs = {};
    for (const [, key, value] of match[1].matchAll(/([\w.:-]+)="([^"]*)"/g)) {
      attrs[key] = value
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
    }
    found.push(attrs);
  }
  return found;
}

const esc = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const serialize = (tag, attrs) =>
  `<${tag} ${Object.entries(attrs)
    .map(([key, value]) => `${key}="${esc(value)}"`)
    .join(' ')} />`;

const wrap = (body, id = 'DEH') =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE ajax-response>\n<ajax-response><response type="object" id="${id}">${body}</response></ajax-response>\n`;

/** The data of the fake controller, editable by the tests. */
export function createRuckusState() {
  const system = fixture('system.xml');
  return {
    sysinfo: elements(system, 'sysinfo')[0],
    identity: elements(system, 'identity')[0],
    aps: elements(fixture('ap-stats.xml'), 'ap'),
    clients: elements(fixture('clients.xml'), 'client'),
    wlans: elements(fixture('wlans.xml'), 'wlansvc'),
    /** Unleashed member: GET / redirects to "/" first. */
    member: false,
    /** Older firmware: CSRF token only in _csrfTokenVar.jsp. */
    legacyCsrf: false,
    /** Answer the standby xmsg of a controller pair. */
    standby: false,
    /** Unleashed rebuilding: GET / redirects to index.html. */
    rebuilding: false,
    /** Refuse WLAN changes with an xmsg. */
    refuseWlanChange: false,
    loginPath: '/admin/login.jsp',
  };
}

/**
 * @param {object} [options]
 * @param {ReturnType<typeof createRuckusState>} [options.state]
 * @param {{ key: string, cert: string }} [options.tls] serve HTTPS (the Docker check, not the tests)
 * @param {string} [options.host]
 * @param {number} [options.port]
 */
export async function startFakeRuckus({
  state = createRuckusState(),
  tls,
  host = '127.0.0.1',
  port: wantedPort = 0,
} = {}) {
  const sessions = new Map();
  const requests = [];
  const logins = { ok: 0, refused: 0, logouts: 0 };

  function sessionOf(req) {
    const cookie = String(req.headers.cookie ?? '');
    const id = cookie.match(/-ejs-session-=([0-9a-f]+)/)?.[1];
    return id ? sessions.get(id) : undefined;
  }

  function answerAjax(page, body) {
    if (page === '_cmdstat.jsp') {
      if (/comp="cluster"/.test(body)) {
        return state.standby
          ? wrap('<xmsg to-state="1" peer-state="0" peer-ip="192.0.2.6" mgmt-ip="192.0.2.7" />')
          : '\n';
      }
      if (/comp='system'/.test(body) && /<sysinfo\/>/.test(body)) {
        return wrap(
          `<response>${serialize('sysinfo', state.sysinfo)}${serialize('identity', state.identity)}</response>`,
        );
      }
      if (/comp='stamgr'/.test(body) && /<ap LEVEL='1' \/>/.test(body)) {
        return wrap(
          `<apstamgr-stat>${state.aps.map((a) => serialize('ap', a)).join('')}</apstamgr-stat>`,
        );
      }
      if (/comp='stamgr'/.test(body) && /<client LEVEL='1' \/>/.test(body)) {
        return wrap(
          `<apstamgr-stat>${state.clients.map((c) => serialize('client', c)).join('')}</apstamgr-stat>`,
        );
      }
      return '';
    }
    if (page === '_conf.jsp') {
      if (/action='getconf'/.test(body) && /comp='wlansvc-list'/.test(body)) {
        return wrap(
          `<wlansvc-list>${state.wlans.map((w) => serialize('wlansvc', w)).join('')}</wlansvc-list>`,
          'wlansvc-list.0.5',
        );
      }
      const update = body.match(
        /action='updobj'.*comp='wlansvc-list'><wlansvc id='(\d+)' name='([^']*)' enable-type='([01])' IS_PARTIAL='true'\/>/,
      );
      if (update) {
        if (state.refuseWlanChange) {
          return wrap('<xmsg lmsg="WLAN is in use by a WLAN group" />');
        }
        const wlan = state.wlans.find((w) => w.id === update[1]);
        if (!wlan) return wrap('<xmsg lmsg="Object not found" />');
        wlan['enable-type'] = update[3];
        return wrap('', 'wlansvc-list.0.5');
      }
      return '';
    }
    return '';
  }

  const handler = (req, res) => {
    const url = new URL(req.url, 'http://fake');
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({
        method: req.method,
        path: url.pathname,
        query: url.search,
        body,
        headers: req.headers,
      });
      const redirect = (location, headers = {}) => {
        res.writeHead(302, { Location: location, ...headers });
        res.end();
      };

      if (req.method === 'GET' && url.pathname === '/') {
        if (state.rebuilding) return redirect('/admin/index.html');
        if (state.member && !url.searchParams.has('master')) return redirect('/?master=1');
        return redirect(state.loginPath);
      }
      if (req.method === 'GET' && url.pathname === state.loginPath) {
        if (url.searchParams.get('logout') === '1') {
          const session = sessionOf(req);
          if (session) sessions.delete(session.id);
          logins.logouts += 1;
          return redirect(state.loginPath);
        }
        if (
          url.searchParams.get('username') === USERNAME &&
          url.searchParams.get('password') === PASSWORD &&
          url.searchParams.get('ok') === 'Log In'
        ) {
          const id = randomBytes(8).toString('hex');
          const csrf = randomBytes(5).toString('hex');
          sessions.set(id, { id, csrf });
          logins.ok += 1;
          const headers = { 'Set-Cookie': `-ejs-session-=${id}; path=/; httponly; secure` };
          if (!state.legacyCsrf) headers.HTTP_X_CSRF_TOKEN = csrf;
          return redirect('/admin/dashboard.jsp', headers);
        }
        logins.refused += 1;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body><form>Log In</form></body></html>');
        return;
      }
      const base = state.loginPath.slice(0, state.loginPath.lastIndexOf('/') + 1);
      if (req.method === 'GET' && url.pathname === `${base}_csrfTokenVar.jsp`) {
        const session = sessionOf(req);
        if (!session) return redirect(state.loginPath);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<script>var csrfTokenVar = "${session.csrf}";</script>`);
        return;
      }
      const page = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : null;
      if (req.method === 'POST' && (page === '_cmdstat.jsp' || page === '_conf.jsp')) {
        const session = sessionOf(req);
        if (!session || req.headers['x-csrf-token'] !== session.csrf) {
          return redirect(state.loginPath);
        }
        res.writeHead(200, { 'Content-Type': 'text/xml' });
        res.end(answerAjax(page, body));
        return;
      }
      res.writeHead(404);
      res.end();
    });
  };
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  await new Promise((resolve) => server.listen(wantedPort, host, resolve));
  const { port } = server.address();

  return {
    url: `${tls ? 'https' : 'http'}://${host}:${port}`,
    state,
    requests,
    logins,
    /** Every session dies, like after a controller restart or an idle timeout. */
    expireSessions() {
      sessions.clear();
    },
    get sessionCount() {
      return sessions.size;
    },
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
