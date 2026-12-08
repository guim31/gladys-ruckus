# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration holds:

- the controller address, the username and the password, stored by Gladys in the integration
  configuration, never logged;
- the session cookie and CSRF token of the controller, in memory only;
- nothing in `/data`. The WLAN passphrases the controller returns with its WLAN list are dropped
  as soon as the answer is read, never stored nor logged.

Network: HTTPS (or HTTP if the address says so) to the controller address the user enters, on the
local network. The controller's certificate is not checked, as every Unleashed ships a self-signed
one. The login sends the credentials in the query string of the login page, like the controller's
own web interface and the aioruckus library do. No other host is contacted.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the Ruckus controller and access points themselves.
