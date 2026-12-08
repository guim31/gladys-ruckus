# Ruckus Unleashed

Follow your Ruckus Unleashed Wi-Fi in Gladys: who is home (the phones on the Wi-Fi), the state of
each access point, the clients per access point and per WLAN, and the guest Wi-Fi, which a scene or
a dashboard button can turn on and off. Everything stays on your local network: the integration
talks to the Unleashed master like its web interface does.

> **Developed without the hardware: feedback welcome.** The integration follows the API used by
> the Home Assistant integration (aioruckus library) and is tested against a faithful simulation
> of an Unleashed controller, not against a real one. If something looks wrong, open an issue on
> GitHub with the logs (`LOG_LEVEL=debug`).

Not affiliated with Ruckus or CommScope.

## What you get

- **Access points**: one device per AP, with **Online** and **Wi-Fi clients**.
- **WLANs**: one device per WLAN (Wi-Fi network), with its **Wi-Fi clients** and whether it is
  **Enabled**.
- **Presence**: each phone you add becomes a presence sensor, with a departure delay.
- **Scene triggers**: a Wi-Fi client arrived or left, an access point offline.
- **Scene action** and **dashboard widget** to turn the guest Wi-Fi on or off (off by default).

## Requirements

- **Ruckus Unleashed** (any recent 200.x firmware) or a **ZoneDirector**. **SmartZone** and
  **RUCKUS One** use another API and are not supported.
- An administrator account of the controller. Create a dedicated one if you can: the integration
  logs in with it every time the session expires.
- Gladys 5.1 or later.

## Configuration

Install the integration (Integrations → Install from GitHub, address
`https://github.com/guim31/gladys-ruckus`), then fill in its **Configuration** tab:

| Setting                        | What to enter                                                                |
| ------------------------------ | ---------------------------------------------------------------------------- |
| Controller address             | IP address or name of the Unleashed master (any member AP also works)        |
| Username, Password             | The administrator account                                                    |
| Offer the Wi-Fi clients        | On: the clients online appear in the Discovery tab                           |
| Departure delay                | Minutes a phone must be gone before it is away (5 by default)                |
| Refresh interval               | 30 seconds to 5 minutes (1 minute by default)                                |
| Allow turning WLANs on and off | Off by default: needed by the action, the scene action and the widget button |
| Language of the feature names  | Fixed when a device is added                                                 |

Then press **Test the connection**: the answer gives the name and version of the controller and
what it found. Add the devices you want from the **Discovery** tab.

The certificate of the controller is not checked: every Unleashed ships a self-signed one, and the
controller is on your local network.

## Devices

| Device       | Features               | Notes                                               |
| ------------ | ---------------------- | --------------------------------------------------- |
| Access point | Online, Wi-Fi clients  | No client count while the AP is offline             |
| WLAN         | Wi-Fi clients, Enabled | Named after its SSID; a guest WLAN says so in model |
| Wi-Fi client | Presence               | Present until gone longer than the departure delay  |

A phone in deep sleep leaves the Wi-Fi for a few minutes: raise the departure delay if a phone
"leaves" while it is still home. When the controller does not answer, nobody is reported away. Phones use a private Wi-Fi address (random MAC) by default: turn it off for your home network on the phones to follow ("Private Wi-Fi Address" on iOS, "Use device MAC" on Android), otherwise their address changes and the presence sensor stops working.

## Actions

- **Test the connection**: logs in again and reads the network.
- **Turn a WLAN on or off**: give the WLAN name or its SSID, or leave it empty for every guest
  WLAN. It needs **Allow turning WLANs on and off**; turning a WLAN off disconnects every device on
  it, including your own phone if you are on it.

## Scenes

| Trigger              | Filters      | Variables                         |
| -------------------- | ------------ | --------------------------------- |
| Wi-Fi client arrived | Client, SSID | Name, MAC, SSID, access point, IP |
| Wi-Fi client left    | Client       | Name, MAC                         |
| Access point offline | Access point | Access point, model, MAC          |

The arrival and departure triggers only watch the clients added to Gladys, and follow the
departure delay. Example: "When the guest Wi-Fi has no client left at midnight, turn it off" with
the **Turn a WLAN on or off** scene action.

## Dashboard

The **Ruckus Wi-Fi** widget shows the Wi-Fi clients, the access points online, the guests, the
state of each WLAN and the access points offline. With **Allow turning WLANs on and off**, a button
turns the guest Wi-Fi on or off (with a confirmation). Its settings hide the guests, the WLAN list, the access points offline or the button.

## Limits

- Wired clients are not shown: Unleashed only reports the Wi-Fi ones.
- One controller per integration.
- The integration reads three times per refresh (access points, clients, WLANs) and keeps one
  administrator session open.

## Troubleshooting

- **Username or password refused**: check them in the web interface of Unleashed.
- **Does not answer like a Ruckus Unleashed or ZoneDirector**: check the address; SmartZone is not
  supported.
- **Standby controller**: a ZoneDirector pair; use the address given in the message.
- **Rebuilding its network**: Unleashed is electing a new master or in its setup wizard; the
  integration tries again by itself.
