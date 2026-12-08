// -----------------------------------------------------------------------------
// Minimal HTTP(S) transport for the Ruckus controller.
//
// node:https rather than fetch: every Unleashed and ZoneDirector ships a
// self-signed certificate that cannot be replaced on most firmwares, and the
// older ones only speak ciphers OpenSSL 3 puts behind security level 0. Like
// the aioruckus library Home Assistant uses, the certificate is not checked:
// the controller is on the local network, addressed by the user.
//
// Redirects are never followed: a 302 is how the controller says "log in"
// (a dead session), and the login reads the Location header itself.
// The transport never logs: a login URL carries the password.
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';

/** A failure reaching the controller (network, TLS, timeout). */
export class RuckusTransportError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string }} [details]
   */
  constructor(message, { code } = {}) {
    super(message);
    this.name = 'RuckusTransportError';
    this.code = code;
  }
}

const TLS_OPTIONS = {
  rejectUnauthorized: false,
  minVersion: 'TLSv1',
  ciphers: 'DEFAULT:@SECLEVEL=0',
};

/** Cap of an answer: a full client list of a large site is a few MB at most. */
const MAX_ANSWER_BYTES = 20 * 1024 * 1024;

/**
 * Send one request; resolve with the status, the headers and the body text.
 * @param {object} options
 * @param {string | URL} options.url
 * @param {string} [options.method]
 * @param {Record<string, string>} [options.headers]
 * @param {string} [options.body]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, text: string }>}
 */
export function request({ url, method = 'GET', headers = {}, body, timeoutMs = 10000 }) {
  const target = new URL(url);
  const isHttps = target.protocol === 'https:';
  const transport = isHttps ? https : http;
  const payload = body === undefined ? undefined : Buffer.from(body, 'utf8');
  const requestHeaders = { ...headers };
  if (payload) {
    requestHeaders['Content-Length'] = String(payload.length);
  }
  return new Promise((resolve, reject) => {
    const req = transport.request(
      target,
      { method, headers: requestHeaders, ...(isHttps ? TLS_OPTIONS : {}) },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_ANSWER_BYTES) {
            req.destroy(new RuckusTransportError('answer too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', reject);
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(
        new RuckusTransportError('the controller did not answer in time', { code: 'TIMEOUT' }),
      );
    });
    req.on('error', (err) => {
      if (err instanceof RuckusTransportError) {
        reject(err);
        return;
      }
      reject(
        new RuckusTransportError(`cannot reach the controller (${err.code ?? err.message})`, {
          code: err.code,
        }),
      );
    });
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

/**
 * The cookie pairs (`name=value`) of a Set-Cookie header, attributes dropped.
 * @param {string | string[] | undefined} setCookie
 * @returns {Map<string, string>}
 */
export function parseSetCookie(setCookie) {
  const cookies = new Map();
  for (const line of [setCookie ?? []].flat()) {
    const pair = String(line).split(';')[0];
    const index = pair.indexOf('=');
    if (index > 0) {
      cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }
  return cookies;
}

/**
 * Normalize the controller address typed by the user: https added when no
 * scheme is given (the controller redirects http to https anyway), path and
 * trailing slash dropped (the login finds the admin pages by itself).
 * @param {string} address
 * @returns {string} an origin, or '' when the address cannot be read
 */
export function normalizeOrigin(address) {
  let text = String(address ?? '').trim();
  if (text === '') return '';
  if (!/^https?:\/\//i.test(text)) {
    text = `https://${text}`;
  }
  try {
    const url = new URL(text);
    return url.origin === 'null' ? '' : url.origin;
  } catch {
    return '';
  }
}
