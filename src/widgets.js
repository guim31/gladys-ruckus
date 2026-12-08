// -----------------------------------------------------------------------------
// The "network" dashboard widget: Wi-Fi clients, access points online, guests,
// the state of each WLAN and the access points offline, and a button for the
// guest Wi-Fi when the WLAN control is allowed.
//
// Built from the latest read of the controller, never from a request of its
// own: opening a dashboard costs the controller nothing. Pre-localized from
// the `language` of the request (the core caches per language). Names are the
// ones given in Gladys when the device was added.
// Budget of the core: 8 components, 6 tiles, 1 status list, 4 buttons.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_TEXT, pick } from './i18n.js';
import { clientOnWlan } from './ruckus/model.js';

export const WIDGET = { NETWORK: 'network' };

/** Widget button actions. */
export const WIDGET_ACTION = { GUEST_ON: 'guest_on', GUEST_OFF: 'guest_off' };

const MAX_STATUS_ROWS = 10;

const shown = (value) => value !== false && value !== 'false';

/**
 * @param {object} options
 * @param {import('./ruckus/model.js').Snapshot | null} options.snapshot
 * @param {string} options.language
 * @param {boolean} options.configured
 * @param {boolean} [options.wlanControl] the WLAN control is allowed
 * @param {object | null} [options.error] the reason of the last failed read (multi-language)
 * @param {{ show_wlans?: boolean, show_guests?: boolean, show_offline_aps?: boolean, show_guest_button?: boolean }} [options.settings]
 * @param {(kind: string, key: string, fallback: string) => string} [options.nameOf]
 */
export function buildNetworkContent({
  snapshot,
  language,
  configured,
  wlanControl = false,
  error = null,
  settings = {},
  nameOf = (_kind, _key, fallback) => fallback,
}) {
  const t = (key) => pick(WIDGET_TEXT[key], language);
  if (!configured) {
    return { ttl_seconds: 60, components: [{ type: 'text', text: t('notConfigured') }] };
  }
  if (!snapshot) {
    if (error) {
      return { ttl_seconds: 30, components: [{ type: 'text', text: error[language] ?? error.en }] };
    }
    return {
      ttl_seconds: 30,
      components: [{ type: 'text', variant: 'caption', text: t('waiting') }],
    };
  }

  const online = snapshot.aps.filter((ap) => ap.online).length;
  const guestWlans = snapshot.wlans.filter((wlan) => wlan.guest);
  const components = [];
  if (error) {
    // The last read failed: the figures below are the previous ones.
    components.push({
      type: 'text',
      variant: 'caption',
      text: (error[language] ?? error.en).slice(0, 80),
    });
  }
  components.push(
    { type: 'value', label: t('clients'), value: snapshot.clients.length, icon: 'users' },
    {
      type: 'value',
      label: t('aps'),
      value: `${online}/${snapshot.aps.length}`,
      icon: 'wifi',
      color: online === snapshot.aps.length ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
    },
  );
  if (guestWlans.length > 0 && shown(settings.show_guests)) {
    components.push({
      type: 'value',
      label: t('guests'),
      value: snapshot.clients.filter((c) => guestWlans.some((w) => clientOnWlan(w, c))).length,
      icon: 'user-plus',
    });
  }

  const items = [];
  if (shown(settings.show_wlans)) {
    for (const wlan of snapshot.wlans) {
      if (items.length >= MAX_STATUS_ROWS) break;
      const clients = snapshot.clients.filter((client) => clientOnWlan(wlan, client)).length;
      items.push({
        label: nameOf('wlan', wlan.id, wlan.ssid).slice(0, 40),
        value: wlan.enabled ? `${t('on')} · ${clients}` : t('off'),
        color: wlan.enabled ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
        icon: wlan.guest ? 'user-plus' : 'wifi',
      });
    }
  }
  for (const ap of shown(settings.show_offline_aps) ? snapshot.aps.filter((a) => !a.online) : []) {
    if (items.length >= MAX_STATUS_ROWS) break;
    items.push({
      label: nameOf('ap', ap.mac, ap.name).slice(0, 40),
      value: t('offline'),
      color: WIDGET_COLORS.DANGER,
      icon: 'alert-triangle',
    });
  }
  if (items.length > 0) {
    components.push({ type: 'status', items });
  }

  if (wlanControl && guestWlans.length > 0 && shown(settings.show_guest_button)) {
    const anyOn = guestWlans.some((wlan) => wlan.enabled);
    components.push({
      type: 'button',
      label: t(anyOn ? 'guestOff' : 'guestOn'),
      icon: anyOn ? 'wifi-off' : 'wifi',
      style: 'secondary',
      action: { key: anyOn ? WIDGET_ACTION.GUEST_OFF : WIDGET_ACTION.GUEST_ON, confirm: true },
    });
  }
  return { ttl_seconds: 60, components };
}
