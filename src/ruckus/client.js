// -----------------------------------------------------------------------------
// Client of the Ruckus Unleashed / ZoneDirector AJAX API, the one the
// controller's own web interface uses, as the aioruckus library (Home
// Assistant) speaks it:
//
// 1. GET the address without following redirects: the Location header leads to
//    the login page (/admin/login.jsp on Unleashed and ZoneDirector 9,
//    /admin10/login.jsp on ZoneDirector 10). An Unleashed member answers "/" on
//    the master's address first: one more hop.
// 2. GET the login page with username, password and ok=Log In: a 302 is a
//    success (a 200 is the form again, a refusal). The session cookie comes
//    with it, and the CSRF token in the HTTP_X_CSRF_TOKEN header (older
//    firmwares: scraped from _csrfTokenVar.jsp).
// 3. POST XML to <base>/_cmdstat.jsp (statistics) or <base>/_conf.jsp
//    (configuration) with the cookie and the X-CSRF-Token header. A 302 there
//    means the session expired: log in again once, then retry.
//
// One session is kept for the life of the configuration: the controller caps
// the administrator sessions, so the client logs out when it is closed.
// -----------------------------------------------------------------------------

import { escapeAttr, findAll, findFirst, parseXml, XmlError } from './xml.js';
import { normalizeOrigin, parseSetCookie, request } from './http.js';
import { ERROR_KINDS, RuckusApiError } from './errors.js';
import { toAccessPoint, toClient, toWlan } from './model.js';

const notRuckus = (detail) =>
  new RuckusApiError(`not a Ruckus Unleashed or ZoneDirector (${detail})`, {
    kind: ERROR_KINDS.NOT_RUCKUS,
    detail,
  });

/**
 * @param {{ controller_url: string, username: string, password: string }} config
 * @param {object} [options]
 * @param {typeof request} [options.send] the transport (tests replace it)
 * @param {() => number} [options.now] clock of the request identifiers
 * @param {number} [options.timeoutMs]
 */
export function createRuckusClient(
  config,
  { send = request, now = () => Date.now(), timeoutMs = 10000 } = {},
) {
  const origin = normalizeOrigin(config.controller_url);
  /** @type {{ loginUrl: URL, base: URL, cookies: Map<string, string>, csrf: string|null } | null} */
  let session = null;
  let loggingIn = null;
  let closed = false;
  let counter = 0;
  // Cookies of every answer, like a browser (or aiohttp's cookie jar) keeps them.
  const jar = new Map();
  const keep = (answer) => {
    for (const [name, value] of parseSetCookie(answer.headers['set-cookie'])) {
      jar.set(name, value);
    }
    return answer;
  };

  const updater = (comp) => {
    counter = (counter + 1) % 10000;
    return `${comp}.${now()}.${counter}`;
  };

  const cookieHeader = (cookies) =>
    [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');

  async function locate() {
    if (!origin) {
      throw notRuckus('invalid address');
    }
    const first = keep(await send({ url: `${origin}/`, timeoutMs: Math.min(timeoutMs, 5000) }));
    if (first.status >= 400 && first.status < 500) {
      // SmartZone and RUCKUS One answer this way: another API.
      throw notRuckus(`HTTP ${first.status}`);
    }
    if (!first.headers.location) {
      throw notRuckus(`HTTP ${first.status} without redirection`);
    }
    let loginUrl = new URL(first.headers.location, `${origin}/`);
    if (loginUrl.pathname === '/') {
      // An Unleashed member redirects to the master first.
      const second = keep(await send({ url: loginUrl, timeoutMs: Math.min(timeoutMs, 5000) }));
      if (!second.headers.location) {
        throw notRuckus(`HTTP ${second.status} without redirection`);
      }
      loginUrl = new URL(second.headers.location, loginUrl);
    }
    const page = loginUrl.pathname.split('/').pop();
    if (page === 'index.html' || page === 'wizard.jsp') {
      throw new RuckusApiError('Unleashed is rebuilding its network or in its setup wizard', {
        kind: ERROR_KINDS.TEMPORARY,
      });
    }
    if (!page.endsWith('.jsp')) {
      throw notRuckus(`redirected to ${loginUrl.pathname}`);
    }
    loginUrl.search = '';
    return loginUrl;
  }

  async function doLogin() {
    const loginUrl = await locate();
    const base = new URL('.', loginUrl);
    const url = new URL(loginUrl);
    url.searchParams.set('username', config.username);
    url.searchParams.set('password', config.password);
    url.searchParams.set('ok', 'Log In');
    const answer = keep(await send({ url, headers: { Cookie: cookieHeader(jar) }, timeoutMs }));
    if (answer.status === 200) {
      // The form again: the credentials were refused.
      throw new RuckusApiError('username or password refused', { kind: ERROR_KINDS.AUTH });
    }
    if (answer.status !== 302) {
      throw new RuckusApiError(`login answered HTTP ${answer.status}`, {
        detail: `HTTP ${answer.status}`,
      });
    }
    const cookies = jar;
    let csrf = answer.headers['http_x_csrf_token'] ?? null;
    if (!csrf) {
      // Older firmwares: the token is in a script of the admin pages.
      const page = keep(
        await send({
          url: new URL('_csrfTokenVar.jsp', base),
          headers: { Cookie: cookieHeader(cookies) },
          timeoutMs,
        }),
      );
      if (page.status === 200) {
        csrf = page.text.match(/=\s*["']?([A-Za-z0-9]+)/)?.[1] ?? null;
      } else if (page.status !== 500) {
        // 500: a very old ZoneDirector without CSRF tokens. A redirect: rebuilding.
        throw new RuckusApiError('the controller is not ready', { kind: ERROR_KINDS.TEMPORARY });
      }
    }
    const fresh = { loginUrl, base, cookies, csrf: csrf ? String(csrf) : null };

    // The standby controller of a pair answers but holds no data. Like
    // aioruckus, only a clear standby answer counts: a firmware that answers
    // this request badly must not block the login.
    let cluster = null;
    try {
      cluster = await post(
        fresh,
        '_cmdstat.jsp',
        '<ajax-request action="getstat" comp="cluster"/>',
        {
          allowEmpty: true,
        },
      );
    } catch (err) {
      if (err.name !== 'RuckusApiError') throw err;
    }
    const standby = cluster
      ? findAll(cluster, 'xmsg').find((x) => x.attrs['to-state'] === '1')
      : null;
    if (standby) {
      const peer = standby.attrs['mgmt-ip'] || standby.attrs['peer-ip'] || '-';
      throw new RuckusApiError(`standby controller, use ${peer}`, {
        kind: ERROR_KINDS.STANDBY,
        detail: peer,
      });
    }
    return fresh;
  }

  async function login() {
    if (!loggingIn) {
      loggingIn = doLogin().finally(() => {
        loggingIn = null;
      });
    }
    const fresh = await loggingIn;
    if (closed) {
      // Closed while logging in: free this session too.
      logout(fresh);
      throw new RuckusApiError('client closed', { detail: 'closed' });
    }
    session = fresh;
    return fresh;
  }

  function logout(current) {
    const url = new URL(current.loginUrl);
    url.searchParams.set('logout', '1');
    return send({ url, headers: { Cookie: cookieHeader(current.cookies) }, timeoutMs: 3000 }).catch(
      () => {},
    );
  }

  /**
   * POST one AJAX request with a given session.
   * @returns {Promise<import('./xml.js').XmlElement | null>} the root element, null for an empty answer when allowed
   */
  async function post(current, page, xml, { allowEmpty = false } = {}) {
    const headers = {
      'Content-Type': 'text/xml',
      Cookie: cookieHeader(current.cookies),
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (current.csrf) headers['X-CSRF-Token'] = current.csrf;
    const answer = keep(
      await send({
        url: new URL(page, current.base),
        method: 'POST',
        headers,
        body: xml,
        timeoutMs,
      }),
    );
    if (answer.status === 302) {
      const err = new RuckusApiError('session refused', { kind: ERROR_KINDS.AUTH });
      err.redirected = true;
      throw err;
    }
    if (answer.status !== 200) {
      throw new RuckusApiError(`${page} answered HTTP ${answer.status}`, {
        detail: `HTTP ${answer.status}`,
      });
    }
    if (answer.text.trim() === '') {
      if (allowEmpty) return null;
      // The controller answers an empty page to a request it did not understand.
      throw new RuckusApiError(`${page}: empty answer`, { detail: 'empty answer' });
    }
    try {
      return parseXml(answer.text);
    } catch (err) {
      if (err instanceof XmlError) {
        throw new RuckusApiError(`${page}: unreadable answer (${err.message})`, {
          detail: 'not XML',
        });
      }
      throw err;
    }
  }

  /** POST with the current session; log in first, and once more on an expired session. */
  async function ajax(page, xml) {
    const current = session ?? (await login());
    try {
      return await post(current, page, xml);
    } catch (err) {
      if (!err.redirected) throw err;
      // Another call may have renewed the session meanwhile: reuse it.
      const renewed = session && session !== current ? session : await login();
      try {
        return await post(renewed, page, xml);
      } catch (again) {
        if (again.redirected) {
          // Logged in a moment ago and refused again: a changed password.
          if (session === renewed) session = null;
          throw new RuckusApiError('the controller keeps refusing the session', {
            kind: ERROR_KINDS.AUTH,
          });
        }
        throw again;
      }
    }
  }

  const stamgr = (element) =>
    ajax(
      '_cmdstat.jsp',
      `<ajax-request action='getstat' comp='stamgr' enable-gzip='0'>${element}</ajax-request>`,
    );

  return {
    /** Log in (or keep the session) and read the identity of the controller. */
    async systemInfo() {
      const root = await ajax(
        '_cmdstat.jsp',
        "<ajax-request action='getstat' comp='system'><sysinfo/><identity/></ajax-request>",
      );
      const sysinfo = findFirst(root, 'sysinfo')?.attrs ?? {};
      const identity = findFirst(root, 'identity')?.attrs ?? {};
      return {
        name: identity.name || null,
        version: sysinfo.version || null,
        model: sysinfo.model || null,
      };
    },

    /**
     * One read of the network: the access points, the active clients and the
     * WLANs (three requests).
     * @returns {Promise<import('./model.js').Snapshot>}
     */
    async snapshot() {
      const apRoot = await stamgr("<ap LEVEL='1' />");
      const clientRoot = await stamgr("<client LEVEL='1' />");
      // Without DECRYPT_X, the passphrases stay encrypted; toWlan() keeps none.
      const wlanRoot = await ajax(
        '_conf.jsp',
        `<ajax-request action='getconf' updater='${updater('wlansvc-list')}' comp='wlansvc-list'/>`,
      );
      const unique = (items) => [...new Map(items.map((item) => [item.mac, item])).values()];
      return {
        aps: unique(
          findAll(apRoot, 'ap')
            .map((e) => toAccessPoint(e.attrs))
            .filter(Boolean),
        ),
        clients: unique(
          findAll(clientRoot, 'client')
            .map((e) => toClient(e.attrs))
            .filter(Boolean),
        ),
        wlans: findAll(wlanRoot, 'wlansvc')
          .map((e) => toWlan(e.attrs))
          .filter(Boolean),
      };
    },

    /**
     * Turn a WLAN on or off, like the web interface does.
     * @param {{ id: string, name: string }} wlan
     * @param {boolean} enabled
     */
    async setWlanEnabled(wlan, enabled) {
      const root = await ajax(
        '_conf.jsp',
        `<ajax-request action='updobj' updater='${updater('wlansvc-list')}' comp='wlansvc-list'>` +
          `<wlansvc id='${escapeAttr(wlan.id)}' name='${escapeAttr(wlan.name)}' ` +
          `enable-type='${enabled ? 0 : 1}' IS_PARTIAL='true'/></ajax-request>`,
      );
      const refusal = findAll(root, 'xmsg').find((x) => x.attrs.lmsg);
      if (refusal) {
        throw new RuckusApiError(`change refused: ${refusal.attrs.lmsg}`, {
          detail: refusal.attrs.lmsg.slice(0, 120),
        });
      }
    },

    /** Log out, best effort: frees the administrator session on the controller. */
    async close() {
      closed = true;
      const current = session;
      session = null;
      if (current) await logout(current);
    },
  };
}
