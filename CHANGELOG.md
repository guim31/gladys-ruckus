# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-08

### Added

- First version: Ruckus Unleashed and ZoneDirector over the local network, by the AJAX API of the
  controller's web interface (login, CSRF token, expired session renewed).
- Presence of the Wi-Fi clients added from the Discovery tab, with a departure delay.
- One device per access point (online, Wi-Fi clients) and per WLAN (Wi-Fi clients, enabled).
- Scene triggers: Wi-Fi client arrived, Wi-Fi client left, access point offline.
- Turn a WLAN on or off (by default the guest WLAN), off by default: Configuration button, scene
  action and dashboard widget button.
- "Ruckus Wi-Fi" dashboard widget.
- English, French, German and Spanish texts and documentation.

[Unreleased]: https://github.com/guim31/gladys-ruckus/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-ruckus/releases/tag/v1.0.0
