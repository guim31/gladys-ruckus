// -----------------------------------------------------------------------------
// A complete test world: the fake Ruckus controller, the SDK's fake Gladys and
// the integration, wired like index.js does, without timers (the tests drive
// the reads) and with a logger that records every line.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../../src/app.js';
import { PASSWORD, USERNAME, createRuckusState, startFakeRuckus } from './fakeRuckus.js';

export function createRecordingLogger() {
  const lines = [];
  const at =
    (level) =>
    (...args) => {
      lines.push({
        level,
        text: args.map((a) => (a instanceof Error ? a.message : String(a))).join(' '),
      });
    };
  return {
    lines,
    debug: at('debug'),
    info: at('info'),
    warn: at('warn'),
    error: at('error'),
    child: () => createRecordingLogger(),
    /** The lines of a level and above. */
    at(level) {
      const order = ['debug', 'info', 'warn', 'error'];
      return lines.filter((l) => order.indexOf(l.level) >= order.indexOf(level));
    },
  };
}

/** A clock the tests move by hand. */
export function createClock(start = Date.UTC(2026, 0, 15, 12, 0, 0)) {
  let current = start;
  const now = () => current;
  now.advance = (ms) => {
    current += ms;
  };
  return now;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] overrides of the integration config
 * @param {object[]} [options.devices] devices "created by the user" in Gladys
 * @param {ReturnType<typeof createRuckusState>} [options.state]
 * @param {() => number} [options.now]
 * @param {boolean} [options.connect] connect Gladys at once
 */
export async function createWorld({
  config = {},
  devices = [],
  state,
  now = createClock(),
  connect = true,
} = {}) {
  const ruckus = await startFakeRuckus({ state: state ?? createRuckusState() });
  const fullConfig = {
    controller_url: ruckus.url,
    username: USERNAME,
    password: PASSWORD,
    ...config,
  };
  const gladys = createFakeGladys({ config: fullConfig, devices });
  const logger = createRecordingLogger();
  const app = createApp({ gladys, timers: false, logger, now });
  app.register();
  if (connect) {
    await gladys.connect();
  }
  return {
    ruckus,
    gladys,
    app,
    logger,
    now,
    config: fullConfig,
    /** The devices of the Discovery tab, "added to Gladys" (all, or the filtered ones). */
    async addDevices(filter = () => true) {
      const chosen = gladys.fake.discoveredDevices.filter(filter);
      for (const device of chosen) {
        await gladys.fake.deviceCreated(structuredClone(device));
      }
      return chosen;
    },
    async close() {
      app.stop();
      await gladys.disconnect();
      await ruckus.close();
    },
  };
}
