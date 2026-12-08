# Ruckus Unleashed

Suivez votre Wi-Fi Ruckus Unleashed dans Gladys : qui est à la maison (les téléphones sur le
Wi-Fi), l'état de chaque borne, les clients par borne et par WLAN, et le Wi-Fi invité, qu'une scène
ou un bouton du tableau de bord peut activer ou couper. Tout reste sur votre réseau local :
l'intégration parle à la borne maître Unleashed comme le fait son interface web.

> **Développée sans le matériel : vos retours sont les bienvenus.** L'intégration suit l'API
> utilisée par l'intégration Home Assistant (bibliothèque aioruckus) et elle est testée contre une
> simulation fidèle d'un contrôleur Unleashed, pas contre un vrai. Si quelque chose semble faux,
> ouvrez une issue sur GitHub avec les journaux (`LOG_LEVEL=debug`).

Sans lien avec Ruckus ni CommScope.

## Ce que vous obtenez

- **Bornes** : un appareil par borne, avec **En ligne** et **Clients Wi-Fi**.
- **WLAN** : un appareil par WLAN (réseau Wi-Fi), avec ses **Clients Wi-Fi** et s'il est
  **Activé**.
- **Présence** : chaque téléphone ajouté devient un capteur de présence, avec un délai de départ.
- **Déclencheurs de scène** : un client Wi-Fi arrivé ou parti, une borne hors ligne.
- **Action de scène** et **widget** pour activer ou couper le Wi-Fi invité (désactivé par défaut).

## Prérequis

- **Ruckus Unleashed** (tout firmware 200.x récent) ou un **ZoneDirector**. **SmartZone** et
  **RUCKUS One** utilisent une autre API et ne sont pas pris en charge.
- Un compte administrateur du contrôleur. Créez-en un dédié si vous le pouvez : l'intégration s'en
  sert pour se reconnecter à chaque expiration de session.
- Gladys 5.1 ou plus.

## Configuration

Installez l'intégration (Intégrations → Installer depuis GitHub, adresse
`https://github.com/guim31/gladys-ruckus`), puis remplissez son onglet **Configuration** :

| Réglage                            | Ce qu'il faut saisir                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| Adresse du contrôleur              | Adresse IP ou nom de la borne maître Unleashed (une borne membre convient aussi) |
| Identifiant, Mot de passe          | Le compte administrateur                                                         |
| Proposer les clients Wi-Fi         | Activé : les clients en ligne apparaissent dans l'onglet Découverte              |
| Délai de départ                    | Minutes d'absence avant qu'un téléphone soit parti (5 par défaut)                |
| Intervalle de rafraîchissement     | De 30 secondes à 5 minutes (1 minute par défaut)                                 |
| Autoriser l'activation des WLAN    | Désactivé par défaut : nécessaire à l'action, à l'action de scène et au bouton   |
| Langue des noms de fonctionnalités | Fixée à l'ajout d'un appareil                                                    |

Appuyez ensuite sur **Tester la connexion** : la réponse donne le nom et la version du contrôleur
et ce qu'il a trouvé. Ajoutez les appareils voulus depuis l'onglet **Découverte**.

Le certificat du contrôleur n'est pas vérifié : chaque Unleashed est livré avec un certificat
auto-signé, et le contrôleur est sur votre réseau local.

## Appareils

| Appareil     | Fonctionnalités         | Remarques                                                  |
| ------------ | ----------------------- | ---------------------------------------------------------- |
| Borne        | En ligne, Clients Wi-Fi | Pas de nombre de clients tant que la borne est hors ligne  |
| WLAN         | Clients Wi-Fi, Activé   | Nommé d'après son SSID ; un WLAN invité l'indique (modèle) |
| Client Wi-Fi | Présence                | Présent jusqu'à une absence plus longue que le délai       |

Un téléphone en veille profonde quitte le Wi-Fi quelques minutes : augmentez le délai de départ si
un téléphone « part » alors qu'il est encore à la maison. Quand le contrôleur ne répond pas, personne n'est déclaré parti. Les téléphones utilisent par défaut une adresse Wi-Fi privée (MAC aléatoire) : désactivez-la pour votre réseau sur les téléphones à suivre (« Adresse Wi-Fi privée » sur iOS, « Utiliser la MAC de l'appareil » sur Android), sinon leur adresse change et le capteur de présence ne fonctionne plus.

## Actions

- **Tester la connexion** : se reconnecte et lit le réseau.
- **Activer ou désactiver un WLAN** : indiquez le nom du WLAN ou son SSID, ou laissez vide pour
  tous les WLAN invités. Il faut **Autoriser l'activation des WLAN** ; couper un WLAN déconnecte
  tous ses appareils, y compris votre téléphone s'il l'utilise.

## Scènes

| Déclencheur         | Filtres      | Variables                 |
| ------------------- | ------------ | ------------------------- |
| Client Wi-Fi arrivé | Client, SSID | Nom, MAC, SSID, borne, IP |
| Client Wi-Fi parti  | Client       | Nom, MAC                  |
| Borne hors ligne    | Borne        | Borne, modèle, MAC        |

Les déclencheurs d'arrivée et de départ ne suivent que les clients ajoutés à Gladys, et respectent
le délai de départ. Exemple : « À minuit, s'il n'y a plus de client sur le Wi-Fi invité, le couper »
avec l'action de scène **Activer ou désactiver un WLAN**.

## Tableau de bord

Le widget **Wi-Fi Ruckus** affiche les clients Wi-Fi, les bornes en ligne, les invités, l'état de
chaque WLAN et les bornes hors ligne. Avec **Autoriser l'activation des WLAN**, un bouton active ou
coupe le Wi-Fi invité (avec confirmation). Ses réglages masquent les invités, la liste des WLAN, les bornes hors ligne ou le bouton.

## Limites

- Les clients filaires ne sont pas affichés : Unleashed ne remonte que ceux du Wi-Fi.
- Un seul contrôleur par intégration.
- L'intégration fait trois lectures par rafraîchissement (bornes, clients, WLAN) et garde une
  session administrateur ouverte.

## Dépannage

- **Identifiant ou mot de passe refusé** : vérifiez-les dans l'interface web d'Unleashed.
- **Ne répond pas comme un Ruckus Unleashed ou ZoneDirector** : vérifiez l'adresse ; SmartZone
  n'est pas pris en charge.
- **Contrôleur de secours** : une paire de ZoneDirector ; utilisez l'adresse donnée dans le
  message.
- **Reconstruit son réseau** : Unleashed élit une nouvelle borne maître ou est dans son assistant
  d'installation ; l'intégration réessaie d'elle-même.
