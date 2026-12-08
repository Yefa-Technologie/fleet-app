# FLEETENERGY Driver Mobile

Application mobile installable pour les chauffeurs, les gestionnaires de station, les gestionnaires de flotte (superviseurs) et les super administrateurs.

## Fonctions incluses

- Connexion par numéro de téléphone et mot de passe mobile, après association par QR code dans **Mon Profil** sur FleetEnergy web
- Déverrouillage par empreinte digitale ou PIN local, configurable dans l’onglet **Profil**
- Parc et appel du chauffeur pour les superviseurs et super administrateurs
- Cloche des alertes de consommation, d’échéance et de stock
- Header entreprise (nom/logo depuis `/api/company-settings`)
- Dashboard chauffeur mobile
- Mon véhicule mobile
- Rapports chauffeur mobile
- Profil + déconnexion

## Prérequis

- Node.js 18+
- Android Studio (Android) ou Xcode (iOS)
- Pour le mode Local, backend démarré sur un port accessible depuis le téléphone ou l’émulateur.

## Installation

```bash
cd mobile-driver
npm install
```

## Configuration API

Ouvre **Serveur** sur l’écran de connexion ou dans **Profil**.

- **Production** est sélectionné par défaut et utilise `https://fleet.yefa-technologie.org/api`.
- **Local** utilise l’adresse saisie. Sur un téléphone connecté au même réseau que le PC, saisis par exemple `http://192.168.1.20:3000` avec l’adresse IP réelle du PC. Dans l’émulateur Android, utilise `http://10.0.2.2:3000`. L’application ajoute `/api` si besoin.

Le réglage est mémorisé sur l’appareil. Un changement de serveur ferme la session. Connecte-toi avec les identifiants mobiles configurés sur le serveur sélectionné.

## Lancer en dev

```bash
npm run start
```

## Build installable

### APK Android locale (si environnement natif prêt)

```bash
npm run android
```

### Build cloud (EAS)

1. Installer EAS:
```bash
npm i -g eas-cli
```
2. Login:
```bash
eas login
```
3. Configurer:
```bash
eas build:configure
```
4. Build Android:
```bash
eas build -p android
```
5. Build iOS:
```bash
eas build -p ios
```

## Sécurité côté rôle

Dans FleetEnergy web, ouvre **Administration → Association mobile** pour créer un accès mobile avec un numéro de téléphone ou de permis et un mot de passe de quatre lettres ou chiffres minimum. Le permis est obligatoire pour les chauffeurs. À la première connexion, saisis ces identifiants et scanne le QR code à usage unique valable cinq minutes. Révoque un appareil perdu depuis la même page.
Le backend vérifie l’accès au parc, au contact des chauffeurs et aux alertes selon le rôle. Le bouton d’appel ouvre le composeur du téléphone.
