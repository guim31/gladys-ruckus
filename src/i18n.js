// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface. German says "du", Spanish says "usted" (maintainer's choice).
// Brands and protocol words (Ruckus, Unleashed, ZoneDirector, Wi-Fi, SSID,
// WLAN) are not translated, except the German "WLAN" for Wi-Fi.
//
// The feature names are frozen by Gladys when the user adds the device: they
// follow the `language` of the configuration at that moment.
// Placeholders are written {name} and filled by format().
// -----------------------------------------------------------------------------

/** Feature names, by language. */
export const NAMES = {
  en: { online: 'Online', clients: 'Wi-Fi clients', enabled: 'Enabled', presence: 'Presence' },
  fr: { online: 'En ligne', clients: 'Clients Wi-Fi', enabled: 'Activé', presence: 'Présence' },
  de: { online: 'Online', clients: 'WLAN-Clients', enabled: 'Aktiviert', presence: 'Anwesenheit' },
  es: { online: 'En línea', clients: 'Clientes Wi-Fi', enabled: 'Activada', presence: 'Presencia' },
};

/** Messages: connection status, action results, errors. */
export const TEXT = {
  notConfigured: {
    en: 'Fill in the controller address, the username and the password.',
    fr: "Renseignez l'adresse du contrôleur, l'identifiant et le mot de passe.",
    de: 'Gib die Adresse des Controllers, den Benutzernamen und das Passwort ein.',
    es: 'Introduzca la dirección del controlador, el usuario y la contraseña.',
  },
  unreachable: {
    en: 'Ruckus controller unreachable: {reason}',
    fr: 'Contrôleur Ruckus injoignable : {reason}',
    de: 'Ruckus-Controller nicht erreichbar: {reason}',
    es: 'Controlador Ruckus inaccesible: {reason}',
  },
  initFailed: {
    en: 'Initialization failed, check the integration logs.',
    fr: "L'initialisation a échoué, consultez les journaux de l'intégration.",
    de: 'Die Initialisierung ist fehlgeschlagen, schau in die Protokolle der Integration.',
    es: 'La inicialización ha fallado, consulte los registros de la integración.',
  },
  testOk: {
    en: 'Connected to {name} ({version}): {aps} access point(s), {wlans} WLAN(s), {clients} Wi-Fi client(s).',
    fr: 'Connecté à {name} ({version}) : {aps} borne(s), {wlans} WLAN, {clients} client(s) Wi-Fi.',
    de: 'Mit {name} verbunden ({version}): {aps} Access Point(s), {wlans} WLAN(s), {clients} WLAN-Client(s).',
    es: 'Conectado a {name} ({version}): {aps} punto(s) de acceso, {wlans} WLAN, {clients} cliente(s) Wi-Fi.',
  },
  wlanDisabled: {
    en: 'WLAN control is off: turn on "Allow turning WLANs on and off" in the configuration.',
    fr: "Le pilotage des WLAN est désactivé : activez « Autoriser l'activation des WLAN » dans la configuration.",
    de: 'Die WLAN-Steuerung ist aus: Aktiviere „Ein- und Ausschalten der WLANs erlauben“ in der Konfiguration.',
    es: 'El control de las WLAN está desactivado: active «Permitir activar y desactivar las WLAN» en la configuración.',
  },
  notReady: {
    en: 'The controller has not been read yet: try again in a minute.',
    fr: "Le contrôleur n'a pas encore été lu : réessayez dans une minute.",
    de: 'Der Controller wurde noch nicht gelesen: Versuch es in einer Minute noch mal.',
    es: 'El controlador aún no se ha leído: inténtelo de nuevo dentro de un minuto.',
  },
  noGuestWlan: {
    en: 'No guest WLAN on this controller: give the name of the WLAN to switch.',
    fr: 'Aucun WLAN invité sur ce contrôleur : indiquez le nom du WLAN à piloter.',
    de: 'Kein Gäste-WLAN auf diesem Controller: Gib den Namen des WLANs an, das du schalten willst.',
    es: 'No hay ninguna WLAN de invitados en este controlador: indique el nombre de la WLAN.',
  },
  wlanUnknown: {
    en: 'No WLAN named "{wlan}". WLANs: {list}.',
    fr: 'Aucun WLAN nommé « {wlan} ». WLAN : {list}.',
    de: 'Kein WLAN mit dem Namen „{wlan}“. WLANs: {list}.',
    es: 'Ninguna WLAN se llama «{wlan}». WLAN: {list}.',
  },
  invalidState: {
    en: 'Choose "On" or "Off".',
    fr: 'Choisissez « Activé » ou « Désactivé ».',
    de: 'Wähle „Ein“ oder „Aus“.',
    es: 'Elija «Activado» o «Desactivado».',
  },
  wlanOn: {
    en: 'WLAN {wlan} turned on.',
    fr: 'WLAN {wlan} activé.',
    de: 'WLAN {wlan} eingeschaltet.',
    es: 'WLAN {wlan} activada.',
  },
  wlanOff: {
    en: 'WLAN {wlan} turned off.',
    fr: 'WLAN {wlan} désactivé.',
    de: 'WLAN {wlan} ausgeschaltet.',
    es: 'WLAN {wlan} desactivada.',
  },
  commandFailed: {
    en: 'The controller refused the change: {reason}',
    fr: 'Le contrôleur a refusé le changement : {reason}',
    de: 'Der Controller hat die Änderung abgelehnt: {reason}',
    es: 'El controlador ha rechazado el cambio: {reason}',
  },
};

/** Why the controller could not be read, by kind of failure (src/ruckus/errors.js). */
export const REASONS = {
  auth: {
    en: 'username or password refused, check them in the configuration.',
    fr: 'identifiant ou mot de passe refusé, vérifiez-les dans la configuration.',
    de: 'Benutzername oder Passwort abgelehnt, prüfe sie in der Konfiguration.',
    es: 'usuario o contraseña rechazados, compruébelos en la configuración.',
  },
  not_ruckus: {
    en: 'this address does not answer like a Ruckus Unleashed or ZoneDirector ({detail}).',
    fr: 'cette adresse ne répond pas comme un Ruckus Unleashed ou ZoneDirector ({detail}).',
    de: 'diese Adresse antwortet nicht wie ein Ruckus Unleashed oder ZoneDirector ({detail}).',
    es: 'esta dirección no responde como un Ruckus Unleashed o ZoneDirector ({detail}).',
  },
  temporary: {
    en: 'the controller is rebuilding its network or in its setup wizard, try again later.',
    fr: "le contrôleur reconstruit son réseau ou est dans son assistant d'installation, réessayez plus tard.",
    de: 'der Controller baut sein Netzwerk neu auf oder ist im Einrichtungsassistenten, versuch es später.',
    es: 'el controlador está reconstruyendo su red o en su asistente de instalación, inténtelo más tarde.',
  },
  standby: {
    en: 'this is the standby controller, use the address {detail}.',
    fr: "c'est le contrôleur de secours, utilisez l'adresse {detail}.",
    de: 'das ist der Standby-Controller, nimm die Adresse {detail}.',
    es: 'es el controlador de reserva, use la dirección {detail}.',
  },
  network: {
    en: 'no answer, check the address.',
    fr: "pas de réponse, vérifiez l'adresse.",
    de: 'keine Antwort, prüfe die Adresse.',
    es: 'sin respuesta, compruebe la dirección.',
  },
  refused: {
    en: 'unexpected answer ({detail}).',
    fr: 'réponse inattendue ({detail}).',
    de: 'unerwartete Antwort ({detail}).',
    es: 'respuesta inesperada ({detail}).',
  },
};

/** Short texts of the dashboard widget. */
export const WIDGET_TEXT = {
  clients: { en: 'Wi-Fi clients', fr: 'Clients Wi-Fi', de: 'WLAN-Clients', es: 'Clientes Wi-Fi' },
  aps: { en: 'APs online', fr: 'Bornes en ligne', de: 'APs online', es: 'AP en línea' },
  guests: { en: 'Guests', fr: 'Invités', de: 'Gäste', es: 'Invitados' },
  on: { en: 'On', fr: 'Activé', de: 'Ein', es: 'Activada' },
  off: { en: 'Off', fr: 'Désactivé', de: 'Aus', es: 'Desactivada' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Fuera de línea' },
  guestOn: {
    en: 'Guest Wi-Fi on',
    fr: 'Activer Wi-Fi invité',
    de: 'Gäste-WLAN ein',
    es: 'Activar Wi-Fi invitados',
  },
  guestOff: {
    en: 'Guest Wi-Fi off',
    fr: 'Couper Wi-Fi invité',
    de: 'Gäste-WLAN aus',
    es: 'Cortar Wi-Fi invitados',
  },
  notConfigured: {
    en: 'Configure the integration first.',
    fr: "Configurez d'abord l'intégration.",
    de: 'Konfiguriere zuerst die Integration.',
    es: 'Configure primero la integración.',
  },
  waiting: {
    en: 'Waiting for the first reading of the controller.',
    fr: 'En attente de la première lecture du contrôleur.',
    de: 'Warte auf das erste Auslesen des Controllers.',
    es: 'Esperando la primera lectura del controlador.',
  },
};

/**
 * Fill the {placeholders} of a text.
 * @param {string} template
 * @param {Record<string, string|number>} [vars]
 */
export function format(template, vars = {}) {
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    vars[key] === undefined ? match : String(vars[key]),
  );
}

/**
 * One text of a table in one language (English when the language is unknown).
 * @param {Record<string, string>} entry
 * @param {string} language
 * @param {Record<string, string|number>} [vars]
 */
export function pick(entry, language, vars) {
  return format(entry[language] ?? entry.en, vars);
}

/**
 * A multi-language object from a table entry, placeholders filled.
 * @param {Record<string, string>} entry
 * @param {Record<string, string|number> | ((lang: string) => Record<string, string|number>)} [vars]
 */
export function localized(entry, vars = {}) {
  return Object.fromEntries(
    Object.entries(entry).map(([lang, template]) => [
      lang,
      format(template, typeof vars === 'function' ? vars(lang) : vars),
    ]),
  );
}

/**
 * The reason of a failure, as a multi-language object.
 * @param {Error & { kind?: string, detail?: string }} err
 */
export function reasonOf(err) {
  const kind = err?.name === 'RuckusTransportError' ? 'network' : (err?.kind ?? 'refused');
  const entry = REASONS[kind] ?? REASONS.refused;
  return localized(entry, { detail: err?.detail ?? err?.message ?? '-' });
}

/**
 * A message with a {reason} placeholder, as a multi-language object.
 * @param {Record<string, string>} entry
 * @param {Error} err
 */
export function withReason(entry, err) {
  const reason = reasonOf(err);
  return localized(entry, (lang) => ({ reason: reason[lang] }));
}

/**
 * The error an action throws: Gladys shows a thrown message in red, in the
 * user's language (`message` is the multi-language object).
 */
export class ActionFailure extends Error {
  /** @param {Record<string, string>} text */
  constructor(text) {
    super(text.en);
    this.name = 'ActionFailure';
    this.message = text;
  }
}
