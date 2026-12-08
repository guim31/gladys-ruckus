// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys, from the `config_schema` of
// `gladys-assistant-integration.json`. This module provides the defaults (they
// MUST match the manifest `default` values, test/manifest.test.js checks it)
// and normalizes the received object, so the rest of the code never deals with
// `undefined` nor with a number typed as a string.
// -----------------------------------------------------------------------------

/** Languages of the feature names and of the texts the container produces. */
export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/** Refresh intervals offered, in seconds (select values are strings). */
export const POLL_INTERVALS = ['30', '60', '120', '300'];

export const DEFAULT_CONFIG = {
  controller_url: '',
  username: '',
  password: '',
  poll_interval: '60',
  discover_clients: true,
  away_delay: 5,
  allow_wlan_control: false,
  language: 'fr',
};

/** The config keys that hold a secret: never logged, never shown. */
export const SECRET_KEYS = ['password'];

const str = (value, fallback) =>
  typeof value === 'string' ? value.trim() : value == null ? fallback : String(value).trim();

const bool = (value, fallback) =>
  typeof value === 'boolean'
    ? value
    : value === 'true'
      ? true
      : value === 'false'
        ? false
        : fallback;

/**
 * Merge the user config with the defaults, with the right types.
 * @param {Record<string, unknown>} [raw] config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG };
  config.controller_url = str(raw.controller_url, DEFAULT_CONFIG.controller_url);
  config.username = str(raw.username, DEFAULT_CONFIG.username);
  // A password is kept as typed: it may start or end with a space.
  config.password = typeof raw.password === 'string' ? raw.password : DEFAULT_CONFIG.password;
  config.poll_interval = POLL_INTERVALS.includes(String(raw.poll_interval))
    ? String(raw.poll_interval)
    : DEFAULT_CONFIG.poll_interval;
  config.language = LANGUAGES.includes(raw.language) ? raw.language : DEFAULT_CONFIG.language;
  config.discover_clients = bool(raw.discover_clients, DEFAULT_CONFIG.discover_clients);
  config.allow_wlan_control = bool(raw.allow_wlan_control, DEFAULT_CONFIG.allow_wlan_control);
  // An emptied field is the default, not 0 (0 would make every sleeping phone leave).
  const delay =
    raw.away_delay === '' || raw.away_delay == null
      ? DEFAULT_CONFIG.away_delay
      : Number(raw.away_delay);
  config.away_delay = Number.isFinite(delay)
    ? Math.min(120, Math.max(0, Math.round(delay)))
    : DEFAULT_CONFIG.away_delay;
  return config;
}

/** Whether the config holds what a connection needs. */
export function isConfigured(config) {
  return Boolean(config.controller_url && config.username && config.password);
}

/** Milliseconds between two reads of the controller. */
export function pollIntervalMs(config) {
  return Number(config.poll_interval) * 1000;
}
