// -----------------------------------------------------------------------------
// Scene triggers, from the difference between two successive reads.
//
// - client_arrived / client_left: a Wi-Fi client added to Gladys comes home or
//   leaves (after the departure delay). Unlike the presence feature alone, the
//   event carries the SSID and the access point, and one scene card can watch
//   every followed phone at once.
// - ap_offline: an access point drops off the controller. It covers every AP
//   without adding them all to Gladys, and carries the name and the model for
//   the notification text.
//
// Only transitions fire: the first read after a (re)connection only sets the
// reference, so a restart of the container or of the controller never fires.
// -----------------------------------------------------------------------------

import { AP, CLIENT } from './devices.js';
import { macColons } from './ruckus/model.js';

export const TRIGGER = {
  CLIENT_ARRIVED: 'client_arrived',
  CLIENT_LEFT: 'client_left',
  AP_OFFLINE: 'ap_offline',
};

/**
 * Access points that went offline between two reads.
 * @param {object} gladys
 * @param {import('./ruckus/model.js').Snapshot | null} previous
 * @param {import('./ruckus/model.js').Snapshot} current
 */
export function apEvents(gladys, previous, current) {
  if (!previous) return [];
  const before = new Map(previous.aps.map((ap) => [ap.mac, ap]));
  return current.aps
    .filter((ap) => before.get(ap.mac)?.online === true && !ap.online)
    .map((ap) => ({
      key: TRIGGER.AP_OFFLINE,
      data: {
        ap: gladys.externalIds(AP, ap.mac).device,
        ap_name: ap.name,
        model: ap.model || null,
        mac: macColons(ap.mac),
      },
    }));
}

/**
 * The event of a followed client whose presence changed.
 * @param {object} gladys
 * @param {{ mac: string, name: string }} device the client device, with its name in Gladys
 * @param {boolean} present
 * @param {import('./ruckus/model.js').WifiClient | undefined} seen the client in the latest read
 */
export function presenceEvent(gladys, device, present, seen) {
  const base = {
    client: gladys.externalIds(CLIENT, device.mac).device,
    name: device.name,
    mac: macColons(device.mac),
  };
  if (!present) {
    return { key: TRIGGER.CLIENT_LEFT, data: base };
  }
  return {
    key: TRIGGER.CLIENT_ARRIVED,
    data: {
      ...base,
      ssid: seen?.ssid ?? null,
      ap_name: seen?.apName ?? null,
      ip: seen?.ip ?? null,
    },
  };
}
