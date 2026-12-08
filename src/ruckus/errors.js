// -----------------------------------------------------------------------------
// Errors of the controller API, sorted by what the user can do about them.
//
// Every message is in English and free of secrets: it may reach the logs and,
// translated by kind (src/i18n.js REASONS), the Configuration screen.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = {
  /** Username or password refused, or a session the controller keeps refusing. */
  AUTH: 'auth',
  /** The address does not answer like an Unleashed or a ZoneDirector. */
  NOT_RUCKUS: 'not_ruckus',
  /** Unleashed is rebuilding its network, or still in its setup wizard. */
  TEMPORARY: 'temporary',
  /** The address is the standby controller of a pair. */
  STANDBY: 'standby',
  /** Any other refusal or unexpected answer. */
  REFUSED: 'refused',
};

export class RuckusApiError extends Error {
  /**
   * @param {string} message
   * @param {{ kind?: string, detail?: string }} [details]
   */
  constructor(message, { kind = ERROR_KINDS.REFUSED, detail } = {}) {
    super(message);
    this.name = 'RuckusApiError';
    this.kind = kind;
    // A short, secret-free detail shown to the user (an address, a status).
    this.detail = detail ?? message;
  }
}
