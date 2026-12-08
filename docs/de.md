# Ruckus Unleashed

Verfolge dein Ruckus-Unleashed-WLAN in Gladys: wer zu Hause ist (die Handys im WLAN), den Zustand
jedes Access Points, die Clients pro Access Point und pro WLAN, und das Gäste-WLAN, das eine Szene
oder eine Taste im Dashboard ein- und ausschalten kann. Alles bleibt in deinem lokalen Netzwerk:
Die Integration spricht mit dem Unleashed-Master wie seine Weboberfläche.

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Die Integration folgt der API der
> Home-Assistant-Integration (Bibliothek aioruckus) und wird gegen eine getreue Simulation eines
> Unleashed-Controllers getestet, nicht gegen einen echten. Wenn etwas falsch aussieht, eröffne
> ein Issue auf GitHub mit den Protokollen (`LOG_LEVEL=debug`).

Nicht mit Ruckus oder CommScope verbunden.

## Was du bekommst

- **Access Points**: ein Gerät pro AP, mit **Online** und **WLAN-Clients**.
- **WLANs**: ein Gerät pro WLAN (Funknetz), mit seinen **WLAN-Clients** und ob es **Aktiviert**
  ist.
- **Anwesenheit**: jedes Handy, das du hinzufügst, wird ein Anwesenheitssensor, mit einer
  Abwesenheitsverzögerung.
- **Szenen-Auslöser**: ein WLAN-Client angekommen oder gegangen, ein Access Point offline.
- **Szenen-Aktion** und **Dashboard-Widget**, um das Gäste-WLAN ein- oder auszuschalten
  (standardmäßig aus).

## Voraussetzungen

- **Ruckus Unleashed** (jede aktuelle 200.x-Firmware) oder ein **ZoneDirector**. **SmartZone** und
  **RUCKUS One** nutzen eine andere API und werden nicht unterstützt.
- Ein Administratorkonto des Controllers. Leg wenn möglich ein eigenes an: Die Integration meldet
  sich damit an, sobald die Sitzung abläuft.
- Gladys 5.1 oder neuer.

## Konfiguration

Installiere die Integration (Integrationen → Von GitHub installieren, Adresse
`https://github.com/guim31/gladys-ruckus`) und füll dann ihren Tab **Konfiguration** aus:

| Einstellung                             | Was du eingibst                                                          |
| --------------------------------------- | ------------------------------------------------------------------------ |
| Adresse des Controllers                 | IP-Adresse oder Name des Unleashed-Masters (ein Mitglieds-AP geht auch)  |
| Benutzername, Passwort                  | Das Administratorkonto                                                   |
| WLAN-Clients anbieten                   | An: Die Clients, die online sind, erscheinen unter „Entdecken“           |
| Abwesenheitsverzögerung                 | Minuten, die ein Handy weg sein muss, bevor es abwesend ist (Standard 5) |
| Aktualisierungsintervall                | 30 Sekunden bis 5 Minuten (Standard 1 Minute)                            |
| Ein- und Ausschalten der WLANs erlauben | Standardmäßig aus: nötig für die Aktion, die Szenen-Aktion und die Taste |
| Sprache der Funktionsnamen              | Wird beim Hinzufügen eines Geräts festgelegt                             |

Drück dann auf **Verbindung testen**: Die Antwort nennt Name und Version des Controllers und was
er gefunden hat. Füge die gewünschten Geräte im Tab **Entdecken** hinzu.

Das Zertifikat des Controllers wird nicht geprüft: Jedes Unleashed hat ab Werk ein
selbstsigniertes, und der Controller steht in deinem lokalen Netzwerk.

## Geräte

| Gerät        | Funktionen              | Hinweise                                                  |
| ------------ | ----------------------- | --------------------------------------------------------- |
| Access Point | Online, WLAN-Clients    | Keine Client-Zahl, solange der AP offline ist             |
| WLAN         | WLAN-Clients, Aktiviert | Nach seiner SSID benannt; ein Gäste-WLAN sagt es (Modell) |
| WLAN-Client  | Anwesenheit             | Anwesend, bis es länger als die Verzögerung weg ist       |

Ein Handy im Tiefschlaf verlässt das WLAN für ein paar Minuten: Erhöhe die
Abwesenheitsverzögerung, wenn ein Handy „geht“, obwohl es noch zu Hause ist. Wenn der Controller
nicht antwortet, gilt niemand als abwesend. Handys nutzen standardmäßig eine private WLAN-Adresse (zufällige MAC): Schalte sie auf den Handys, die du verfolgen willst, für dein Heimnetz aus („Private WLAN-Adresse“ unter iOS, „Geräte-MAC verwenden“ unter Android), sonst ändert sich ihre Adresse und der Anwesenheitssensor funktioniert nicht mehr.

## Aktionen

- **Verbindung testen**: meldet sich neu an und liest das Netzwerk.
- **Ein WLAN ein- oder ausschalten**: Gib den Namen des WLANs oder seine SSID an, oder lass das
  Feld leer für alle Gäste-WLANs. Dafür muss **Ein- und Ausschalten der WLANs erlauben** an sein;
  ein ausgeschaltetes WLAN trennt alle Geräte darin, auch dein eigenes Handy, wenn es darin ist.

## Szenen

| Auslöser               | Filter       | Variablen                         |
| ---------------------- | ------------ | --------------------------------- |
| WLAN-Client angekommen | Client, SSID | Name, MAC, SSID, Access Point, IP |
| WLAN-Client gegangen   | Client       | Name, MAC                         |
| Access Point offline   | Access Point | Access Point, Modell, MAC         |

Die Auslöser für Ankunft und Weggang beobachten nur die Clients, die in Gladys hinzugefügt sind,
und folgen der Abwesenheitsverzögerung. Beispiel: „Um Mitternacht, wenn kein Client mehr im
Gäste-WLAN ist, schalte es aus“ mit der Szenen-Aktion **Ein WLAN ein- oder ausschalten**.

## Dashboard

Das Widget **Ruckus-WLAN** zeigt die WLAN-Clients, die Access Points online, die Gäste, den
Zustand jedes WLANs und die Access Points offline. Mit **Ein- und Ausschalten der WLANs erlauben**
schaltet eine Taste das Gäste-WLAN ein oder aus (mit Bestätigung). Seine Einstellungen blenden die Gäste, die WLAN-Liste, die Access Points offline oder die Taste aus.

## Grenzen

- Kabel-Clients werden nicht angezeigt: Unleashed meldet nur die WLAN-Clients.
- Ein Controller pro Integration.
- Die Integration liest dreimal pro Aktualisierung (Access Points, Clients, WLANs) und hält eine
  Administratorsitzung offen.

## Fehlerbehebung

- **Benutzername oder Passwort abgelehnt**: Prüf sie in der Weboberfläche von Unleashed.
- **Antwortet nicht wie ein Ruckus Unleashed oder ZoneDirector**: Prüf die Adresse; SmartZone wird
  nicht unterstützt.
- **Standby-Controller**: ein ZoneDirector-Paar; nimm die Adresse aus der Meldung.
- **Baut sein Netzwerk neu auf**: Unleashed wählt einen neuen Master oder ist im
  Einrichtungsassistenten; die Integration versucht es von selbst wieder.
