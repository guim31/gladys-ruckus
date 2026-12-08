// -----------------------------------------------------------------------------
// The one command: turn a WLAN on or off, typically the guest Wi-Fi.
//
// Off by default (its own option in the configuration), and an action — a
// button of the Configuration screen, a scene action or a widget button —
// never a device switch a voice assistant or a misclick could flip: turning
// the wrong WLAN off disconnects the whole house. One info line per command,
// never a secret.
//
// Every refusal throws an ActionFailure (shown in red, in the user's
// language); only a real change returns a message (shown in green).
// -----------------------------------------------------------------------------

import { ActionFailure, TEXT, localized, reasonOf } from './i18n.js';
import { ERROR_KINDS } from './ruckus/errors.js';

/**
 * @param {object} options
 * @param {() => object} options.getConfig
 * @param {() => boolean} options.isConfigured
 * @param {() => Promise<{ client: object, snapshot: import('./ruckus/model.js').Snapshot | null }>} options.session
 *   the connected controller client and the latest read
 * @param {() => void} options.refresh read the controller again soon
 * @param {{ info: Function }} options.logger
 */
export function createCommands({ getConfig, isConfigured, session, refresh, logger }) {
  const fail = (entry, vars) => {
    throw new ActionFailure(localized(entry, vars));
  };

  async function run(work) {
    try {
      return await work();
    } catch (err) {
      if (err instanceof ActionFailure) throw err;
      const reason = reasonOf(err);
      // A controller that cannot be reached is not a controller that refused.
      const unreachable =
        err?.name === 'RuckusTransportError' ||
        (err?.kind && err.kind !== ERROR_KINDS.REFUSED) ||
        !err?.kind;
      throw new ActionFailure(
        localized(unreachable ? TEXT.unreachable : TEXT.commandFailed, (lang) => ({
          reason: reason[lang],
        })),
      );
    }
  }

  function onOff(value) {
    if (value === 'on' || value === true) return true;
    if (value === 'off' || value === false) return false;
    return fail(TEXT.invalidState);
  }

  /** The WLANs a request names: by name or SSID, or every guest WLAN when empty. */
  function targets(snapshot, wanted) {
    const name = String(wanted ?? '').trim();
    if (name === '') {
      const guests = snapshot.wlans.filter((wlan) => wlan.guest);
      if (guests.length === 0) fail(TEXT.noGuestWlan);
      return guests;
    }
    const lower = name.toLowerCase();
    const found = snapshot.wlans.filter(
      (wlan) => wlan.name.toLowerCase() === lower || wlan.ssid.toLowerCase() === lower,
    );
    if (found.length === 0) {
      fail(TEXT.wlanUnknown, {
        wlan: name,
        list: snapshot.wlans.map((wlan) => wlan.name).join(', ') || '-',
      });
    }
    return found;
  }

  return {
    /** @param {{ wlan?: string, state: string|boolean }} fields */
    async setWlan(fields) {
      if (!isConfigured()) {
        fail(TEXT.notConfigured);
      }
      if (!getConfig().allow_wlan_control) {
        fail(TEXT.wlanDisabled);
      }
      const on = onOff(fields?.state);
      const { client, snapshot } = await run(() => session());
      if (!snapshot) {
        fail(TEXT.notReady);
      }
      const wlans = targets(snapshot, fields?.wlan);
      for (const wlan of wlans) {
        await run(() => client.setWlanEnabled(wlan, on));
        // The snapshot follows at once: the widget reloads before the next read.
        wlan.enabled = on;
      }
      const list = wlans.map((wlan) => wlan.name).join(', ');
      logger.info(`Command: WLAN ${list} turned ${on ? 'on' : 'off'}`);
      refresh();
      return localized(on ? TEXT.wlanOn : TEXT.wlanOff, { wlan: list });
    },
  };
}
