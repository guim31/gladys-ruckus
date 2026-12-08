// -----------------------------------------------------------------------------
// Normalization of the configuration received from Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, isConfigured, normalizeConfig, pollIntervalMs } from '../src/config.js';

test('an empty config gets the defaults and is not configured', () => {
  const config = normalizeConfig();
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.equal(isConfigured(config), false);
  assert.equal(pollIntervalMs(config), 60000);
});

test('types are fixed, values out of range clamped, unknown values replaced', () => {
  const config = normalizeConfig({
    controller_url: ' 192.0.2.10 ',
    username: ' admin ',
    password: ' keeps its spaces ',
    poll_interval: 30,
    away_delay: '500',
    discover_clients: 'false',
    allow_wlan_control: 'true',
    language: 'it',
  });
  assert.equal(config.controller_url, '192.0.2.10');
  assert.equal(config.username, 'admin');
  assert.equal(config.password, ' keeps its spaces ');
  assert.equal(config.poll_interval, '30');
  assert.equal(config.away_delay, 120);
  assert.equal(config.discover_clients, false);
  assert.equal(config.allow_wlan_control, true);
  assert.equal(config.language, 'fr');
  assert.equal(isConfigured(config), true);
  assert.equal(normalizeConfig({ poll_interval: '7' }).poll_interval, '60');
  assert.equal(normalizeConfig({ away_delay: 'x' }).away_delay, 5);
  assert.equal(normalizeConfig({ away_delay: -3 }).away_delay, 0);
  assert.equal(normalizeConfig({ away_delay: '' }).away_delay, 5);
});
