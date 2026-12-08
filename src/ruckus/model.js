// -----------------------------------------------------------------------------
// From the raw XML elements of the controller to the plain objects the rest of
// the integration uses. Field names follow aioruckus (ajaxtyping.py), the
// library of the Home Assistant integration.
// -----------------------------------------------------------------------------

/** @typedef {{ mac: string, name: string, model: string, ip: string|null, serial: string|null, version: string|null, online: boolean }} AccessPoint */
/** @typedef {{ mac: string, name: string, ip: string|null, ap: string|null, apName: string|null, ssid: string|null, wlanId: string|null, wlanName: string|null }} WifiClient */
/** @typedef {{ id: string, name: string, ssid: string, guest: boolean, enabled: boolean }} Wlan */
/** @typedef {{ aps: AccessPoint[], clients: WifiClient[], wlans: Wlan[], at?: number }} Snapshot */

/**
 * A MAC address as 12 lowercase hex digits, or null.
 * @param {unknown} value
 */
export function macKey(value) {
  const hex = String(value ?? '')
    .toLowerCase()
    .replace(/[^0-9a-f]/g, '');
  return hex.length === 12 ? hex : null;
}

/** The MAC address as the controller writes it: aa:bb:cc:dd:ee:ff. */
export function macColons(key) {
  return key.match(/.{2}/g).join(':');
}

const text = (value) => {
  const trimmed = String(value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

// Unleashed 200.x writes the AP state as a number, "1" for an AP that joined
// the network; ZoneDirector and older firmwares spell it out.
const ONLINE_STATES = new Set(['1', 'connected', 'joined', 'online', 'run', 'running']);

/** @returns {AccessPoint | null} */
export function toAccessPoint(attrs) {
  const mac = macKey(attrs.mac);
  if (!mac) return null;
  return {
    mac,
    name: text(attrs.devname) ?? text(attrs.name) ?? macColons(mac),
    model: text(attrs.model)?.toUpperCase() ?? '',
    ip: text(attrs.ip),
    serial: text(attrs['serial-number']) ?? text(attrs.serial),
    version: text(attrs['firmware-version']) ?? text(attrs.version),
    online: ONLINE_STATES.has(String(attrs.state ?? '').toLowerCase()),
  };
}

/** @returns {WifiClient | null} */
export function toClient(attrs) {
  const mac = macKey(attrs.mac);
  if (!mac) return null;
  return {
    mac,
    name: text(attrs.hostname) ?? text(attrs.user) ?? macColons(mac),
    ip: text(attrs.ip),
    ap: macKey(attrs.ap),
    apName: text(attrs['ap-name']),
    ssid: text(attrs.ssid),
    wlanId: text(attrs['wlan-id']),
    wlanName: text(attrs.wlan),
  };
}

/** @returns {Wlan | null} */
export function toWlan(attrs) {
  const id = text(attrs.id);
  const name = text(attrs.name);
  if (!id || !/^\d+$/.test(id) || !name) return null;
  return {
    id,
    name,
    ssid: text(attrs.ssid) ?? name,
    guest: String(attrs['is-guest']).toLowerCase() === 'true',
    // enable-type 0 = on, 1 = off (the web interface's own request).
    enabled: String(attrs['enable-type'] ?? '0') !== '1',
  };
}

/**
 * The clients of a WLAN: by WLAN id when the controller gives it, else by name,
 * else by SSID.
 * @param {Wlan} wlan
 * @param {WifiClient} client
 */
export function clientOnWlan(wlan, client) {
  if (client.wlanId) return client.wlanId === wlan.id;
  if (client.wlanName) return client.wlanName === wlan.name;
  return client.ssid === wlan.ssid;
}
