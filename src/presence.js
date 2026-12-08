// -----------------------------------------------------------------------------
// Presence of the Wi-Fi clients, with a departure delay.
//
// A phone in deep sleep leaves the Wi-Fi for a few minutes: it is reported
// away only once it has been missing from the controller's client list for
// longer than the configured delay. The delay counts from the first
// SUCCESSFUL read that misses the client, never from the last time it was
// seen: a controller that reboots or rebuilds its network for ten minutes
// makes nobody leave, neither while it is down nor at its first answer.
// -----------------------------------------------------------------------------

/** Longest departure delay offered (minutes): older traces are useless. */
const MAX_DELAY_MS = 120 * 60000;

export function createPresence() {
  /** Clients seen at least once (or present in Gladys at startup). */
  const known = new Set();
  /** For a known client missing from the list: the first read that missed it. */
  const missingSince = new Map();
  /** The clients of the latest successful read. */
  let current = new Set();

  return {
    /**
     * A client Gladys last knew as present, at startup: it gets the full
     * delay to show up, instead of leaving at once.
     * @param {string} mac
     */
    seed(mac) {
      known.add(mac);
    },

    /** @param {import('./ruckus/model.js').Snapshot} snapshot a successful read, dated by `at` */
    update(snapshot) {
      current = new Set(snapshot.clients.map((client) => client.mac));
      for (const mac of current) {
        known.add(mac);
        missingSince.delete(mac);
      }
      for (const mac of known) {
        if (current.has(mac)) continue;
        if (!missingSince.has(mac)) {
          missingSince.set(mac, snapshot.at);
        } else if (snapshot.at - missingSince.get(mac) > MAX_DELAY_MS) {
          // Gone for good (a guest's random MAC): forget it.
          known.delete(mac);
          missingSince.delete(mac);
        }
      }
    },

    /**
     * 1 when the client is connected, or went missing less than `delayMinutes` ago.
     * @param {string} mac
     * @param {number} delayMinutes
     * @param {number} now
     */
    presenceOf(mac, delayMinutes, now) {
      if (current.has(mac)) return 1;
      const since = missingSince.get(mac);
      return since !== undefined && now - since < delayMinutes * 60000 ? 1 : 0;
    },
  };
}
