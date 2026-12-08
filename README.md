# Ruckus Unleashed for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that follows a **Ruckus
Unleashed** Wi-Fi network (or a **ZoneDirector**) over the local network: who is home, the access
points, the WLANs, and the guest Wi-Fi a scene can turn on and off.

> **Developed without the hardware: feedback welcome.** The integration speaks the AJAX API of the
> controller's web interface the way the [aioruckus](https://github.com/ms264556/aioruckus) library
> (used by Home Assistant) does, and is tested against a fake controller that follows it — not
> against a real controller yet. Please report what works and what does not in the
> [issues](https://github.com/guim31/gladys-ruckus/issues).

Not affiliated with Ruckus or CommScope. Ruckus and Unleashed are trademarks of their owners.

## Features

- **Presence**: every Wi-Fi client (a phone) can be added from the Discovery tab as a presence
  sensor, with an adjustable departure delay. A controller that does not answer never makes anybody
  leave.
- **One device per access point**: online, Wi-Fi clients connected to it.
- **One device per WLAN**: Wi-Fi clients on it, enabled or not.
- **Scene triggers**: _Wi-Fi client arrived_ (with SSID and access point), _Wi-Fi client left_,
  _Access point offline_.
- **Turn a WLAN on or off** (by default the guest WLAN), **off by default**, as a Configuration
  screen button, a scene action and a widget button with confirmation — never a device switch.
- **Dashboard widget** "Ruckus Wi-Fi": clients, access points online, guests, WLANs, access points
  offline, guest Wi-Fi button (each part can be hidden).
- A **Test the connection** button, and a connection status that names the problem.
- Every text in English, French, German and Spanish.

## Requirements

- Gladys Assistant **5.1.0** or later.
- Ruckus **Unleashed** (200.x firmware) or a **ZoneDirector**, reachable from Gladys, and an
  administrator account (a dedicated one is better). SmartZone and RUCKUS One are not supported:
  another API.

## Installation

In Gladys: **Integrations → Install from GitHub**, enter `https://github.com/guim31/gladys-ruckus`,
then fill in the Configuration screen (controller address, username, password) and click **Test
the connection**. Add the access points, WLANs and phones to follow from the **Discovery** tab.

The full documentation, in four languages, is in [`docs/`](docs/en.md) and in the Gladys interface.

## How it works

- Login like the web interface: `GET /` leads to the login page, the login answers a session
  cookie and a CSRF token, then XML requests go to `_cmdstat.jsp` (statistics) and `_conf.jsp`
  (configuration). An expired session is renewed once, transparently.
- The container reads the controller on its own timer (30 s to 5 min, 1 min by default): access
  points, active clients, WLANs — three requests per read. Gladys' own polling is only a fallback
  ([Gladys#3198](https://github.com/GladysAssistant/Gladys/issues/3198)).
- Only the changed states are published, plus a heartbeat every 6 hours.
- Nothing is written to `/data`: the session lives in memory, and the WLAN passphrases the
  controller returns are dropped as soon as the answer is read.
- The controller's certificate is not checked (self-signed on every Unleashed), like aioruckus.

## Limits

- Developed without the hardware (see above).
- Wired clients are not reported.
- A phone with a private (random) Wi-Fi address for the home network cannot be followed: turn the
  private address off for that network.
- One controller per integration.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
```

## Credits

- [aioruckus](https://github.com/ms264556/aioruckus) by ms264556 (MIT) — the login, CSRF and
  session handling, the AJAX requests and the field names.
- The Home Assistant
  [`ruckus_unleashed`](https://github.com/home-assistant/core/tree/dev/homeassistant/components/ruckus_unleashed)
  integration (Apache-2.0).
- Published answers of Unleashed controllers (aioruckus tests, community notes), anonymized, for
  the test fixtures.
- Cover: the RUCKUS wordmark from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:CS-Ruckus-logo.png) (public domain, a
  trademark of its owner).
- Built from the official
  [integration template](https://github.com/GladysAssistant/integration-template-js) and
  [SDK](https://github.com/GladysAssistant/integration-sdk-js) of Gladys Assistant.

## License

[Apache-2.0](LICENSE).
