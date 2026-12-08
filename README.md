# ChillTogether

Listen to music and watch YouTube in sync with friends, with live chat in the same room.
Built with React Native (Expo SDK 58) and a Node.js (Express + Socket.IO) server.

Mobile Application Development (HK261), HCMUT. Instructor: Dr. Phan Tran Minh Khue.
Team: Nguyen Phuc Dien (2352258), Le Minh Anh Tuan (2453351), Le Quang Thang (2453186).

## Run modes

| Mode | Server | Data | Use it to |
| --- | --- | --- | --- |
| **Mock** | none | built-in demo songs, videos, and rooms on the phone | look at the app quickly |
| **Development** | local server on your computer | in memory (lost when the server stops) | develop and test with two phones |
| **Production** | deployed AWS server | DynamoDB | use the real app (APK or Expo Go) |

## Production: install the Android app

Download and install the APK from the
[EAS build page](https://expo.dev/accounts/ken-nguyen-2605/projects/chilltogether/builds/25d96727-ff00-468a-982e-c4d609f9ff1c).
It connects to the deployed server, so nothing has to run locally.

## Interactive design prototype

A clickable prototype of every screen, with seed data instead of a server, runs in Figma Make:
<https://www.figma.com/make/Dlw2EVHRl7xZgtskh7pbmA>. Its source is in
[`design/figma-prototype/`](design/figma-prototype/) (`npm install`, then `npm run dev`).

## Run from source

Requirements: Node.js 20 or newer, pnpm 10 or newer (`corepack enable`), and the
**Expo Go** app on an Android phone or iPhone (or an Android emulator).

```bash
pnpm install
```

### Mock mode (app only)

```bash
pnpm --filter @chilltogether/mobile start
```

Scan the QR code with Expo Go. Without a `mobile/.env` file the app uses its built-in mock
data, so no server is needed.

### Development mode (app and local server)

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

### Production mode from source

Use the deployed server without running one locally. In `mobile/.env` set:

```dotenv
EXPO_PUBLIC_USE_MOCKS=false
EXPO_PUBLIC_API_URL=https://d1061v9y4dd5kq.cloudfront.net
```

Then start the app with `pnpm --filter @chilltogether/mobile start` and scan the QR code.

## Tests

```bash
pnpm --filter @chilltogether/mobile run test:guest
pnpm --filter @chilltogether/mobile run test:chat
pnpm --filter @chilltogether/server run test:guest
pnpm --filter @chilltogether/server run test:chat
pnpm --filter @chilltogether/server run test:room-mode
pnpm --filter @chilltogether/server run test:concurrency
```

## Repository

| Folder | Contents |
| --- | --- |
| `mobile/` | Expo app (Clean Architecture: entities, use cases, adapters, UI) |
| `server/` | Express + Socket.IO server; `server/infra/` holds the AWS (Pulumi) setup |
| `design/figma-prototype/` | Interactive web prototype imported into Figma Make |
| `MobileDev/` | Specification report (LaTeX) |
