# ChillTogether

Listen to music and watch YouTube in sync with friends, with live chat in the same room.
Built with React Native (Expo SDK 58) and a Node.js (Express + Socket.IO) server.

**Course:** Mobile Application Development (HK261) \
**Instructor:** Dr. Phan Tran Minh Khue \
**Students:**
- Nguyen Phuc Dien (`2352258`)
- Le Minh Anh Tuan (`2453351`)
- Le Quang Thang (`2453186`)

## Table of contents

[1. Run modes](#1-run-modes)\
[2. Install the Android app](#2-install-the-android-app)\
[3. Run from source](#3-run-from-source)\
&emsp;&emsp;&emsp;&emsp;[3.1 Mock mode (app only)](#31-mock-mode-app-only)\
&emsp;&emsp;&emsp;&emsp;[3.2 Development mode (app and local server)](#32-development-mode-app-and-local-server)\
&emsp;&emsp;&emsp;&emsp;[3.3 Production mode from source](#33-production-mode-from-source)\
[4. Build and publish with EAS](#4-build-and-publish-with-eas)\
&emsp;&emsp;&emsp;&emsp;[4.1 Build the Android preview APK](#41-build-the-android-preview-apk)\
&emsp;&emsp;&emsp;&emsp;[4.2 Update the preview (JavaScript only)](#42-update-the-preview-javascript-only)\
[5. Tests](#5-tests)\
[6. Interactive design prototype](#6-interactive-design-prototype)\
[7. Repository structure](#7-repository-structure)

## 1. Run modes

| Mode | Server | Data | Use it to | How |
| --- | --- | --- | --- | --- |
| **Mock** | none | built-in demo songs, videos, and rooms on the phone | look at the app quickly | [3.1](#31-mock-mode-app-only) |
| **Development** | local server on your computer | in memory (lost when the server stops) | develop and test with two phones | [3.2](#32-development-mode-app-and-local-server) |
| **Production** | deployed AWS server | DynamoDB | use the real app | [2](#2-install-the-android-app) or [3.3](#33-production-mode-from-source) |

## 2. Install the Android app

The quickest way to try the app. Download and install the APK from the
[EAS build page](https://expo.dev/accounts/ken-nguyen-2605/projects/chilltogether/builds/25d96727-ff00-468a-982e-c4d609f9ff1c).
It connects to the deployed server, so nothing has to run locally.

## 3. Run from source

Requirements: Node.js 20 or newer, pnpm 10 or newer (`corepack enable`), and the
**Expo Go** app on an Android phone or iPhone (or an Android emulator).

Install the dependencies once, from the repository root:

```bash
pnpm install
```

### 3.1 Mock mode (app only)

```bash
pnpm --filter @chilltogether/mobile start
```

Scan the QR code with Expo Go. Without a `mobile/.env` file the app uses its built-in mock
data, so no server is needed.

### 3.2 Development mode (app and local server)

1. Start the server in a first terminal:

   ```bash
   cp server/.env.example server/.env
   pnpm --filter @chilltogether/server run dev
   ```

   It listens on `http://localhost:4000` (check `http://localhost:4000/health`). The defaults
   keep data in memory, so no database or API key is needed. Optional settings in
   `server/.env`: `YOUTUBE_API_KEY` for live YouTube search, `DATABASE_URL` for PostgreSQL.

2. Start the app in a second terminal:

   ```bash
   cp mobile/.env.example mobile/.env
   ```

   In `mobile/.env`, set `EXPO_PUBLIC_USE_MOCKS=false`, then run:

   ```bash
   pnpm --filter @chilltogether/mobile start --lan
   ```

   Connect the phone to the same Wi-Fi as the computer and scan the QR code with Expo Go.

### 3.3 Production mode from source

Use the deployed server without running one locally. In `mobile/.env` set:

```dotenv
EXPO_PUBLIC_USE_MOCKS=false
EXPO_PUBLIC_API_URL=https://d1061v9y4dd5kq.cloudfront.net
```

Then start the app with `pnpm --filter @chilltogether/mobile start` and scan the QR code.

## 4. Build and publish with EAS

Both steps run on Expo's servers through the workflows in `mobile/.eas/workflows/`, which
already set the production server URL and turn mock data off. Before the first run, install the
EAS CLI and log in to the Expo account that owns the project (`ken-nguyen-2605`):

```bash
npm install -g eas-cli
eas login
eas whoami
```

Run the commands below from the `mobile/` folder.

### 4.1 Build the Android preview APK

```bash
eas workflow:run .eas/workflows/build-android-preview.yml
```

This builds an installable APK with the `preview` profile in `mobile/eas.json`. When it
finishes, the download link appears on the project's
[builds page](https://expo.dev/accounts/ken-nguyen-2605/projects/chilltogether/builds).
A new build is needed after native changes (a new native package, `app.json` settings) or a
new app `version`.

### 4.2 Update the preview (JavaScript only)

First edit the `message` line in `mobile/.eas/workflows/publish-preview-update.yml` so the
update is labelled with what changed, then run:

```bash
eas workflow:run .eas/workflows/publish-preview-update.yml
```

This publishes the current code to the EAS Update `preview` branch. Installed preview APKs
with the same app `version` download it the next time the app is restarted, and Expo Go loads
it when the `preview` branch is opened, so no new APK is needed for JavaScript and asset
changes.

## 5. Tests

```bash
pnpm --filter @chilltogether/mobile run test:guest
pnpm --filter @chilltogether/mobile run test:chat
pnpm --filter @chilltogether/server run test:guest
pnpm --filter @chilltogether/server run test:chat
pnpm --filter @chilltogether/server run test:room-mode
pnpm --filter @chilltogether/server run test:concurrency
```

## 6. Interactive design prototype

A clickable prototype of every screen, with seed data instead of a server, runs in Figma Make:
<https://www.figma.com/make/Dlw2EVHRl7xZgtskh7pbmA>. \
Its source is in
[`design/figma-prototype/`](design/figma-prototype/) (`npm install`, then `npm run dev`).

## 7. Repository structure

| Folder | Contents |
| --- | --- |
| `mobile/` | Expo app (Clean Architecture: entities, use cases, adapters, UI) |
| `server/` | Express + Socket.IO server; `server/infra/` holds the AWS (Pulumi) setup |
| `design/figma-prototype/` | Interactive web prototype imported into Figma Make |
| `MobileDev/` | Specification report (LaTeX) |
