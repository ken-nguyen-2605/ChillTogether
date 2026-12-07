# ChillTogether — Social Music & Video Streaming with Real-Time Group Interaction

ChillTogether is a mobile-first social entertainment application that unifies persistent group chat, synchronized music streaming, and YouTube watch parties in a single real-time experience.

## Course & Team Information

- **University:** Vietnam National University – Ho Chi Minh City, University of Technology (HCMUT)
- **Course:** Mobile Application Development (HK261)
- **Instructor:** Dr. Phan Tran Minh Khue
- **Students:**
  - Nguyen Phuc Dien (`2352258`)
  - Le Minh Anh Tuan (`2453351`)
  - Le Quang Thang (`2453186`)

---

## Repository Structure (PNPM Workspaces + Turborepo)

```text
ChillTogether/
├── .npmrc                   # node-linker=hoisted for React Native / Expo native compilation
├── package.json             # Root Turborepo scripts & workspace configuration
├── pnpm-workspace.yaml      # PNPM workspace packages (mobile, server)
├── turbo.json               # Turborepo task pipeline & build caching
├── mobile/                  # @chilltogether/mobile (React Native Expo + TypeScript, 4-Layer Clean Architecture)
│   ├── App.tsx
│   ├── app.json
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── enterprise-business-rules/   # Layer 1: Enterprise Business Rules (Entities & Invariants)
│       ├── application-business-rules/  # Layer 2: Application Business Rules (Use Cases, Interactors & Repository Interfaces)
│       ├── interface-adapters/          # Layer 3: Interface Adapters (Controllers, Presenters, DTO Mappers)
│       └── frameworks-and-drivers/      # Layer 4: Frameworks & Drivers (UI Screens, HTTP/WSS, SQLite, Repo Impls)
├── server/                  # @chilltogether/server (Express.js REST + Socket.IO WSS + PostgreSQL)
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── db/schema.sql    # PostgreSQL relational schema
│       ├── types/contracts.ts
│       └── index.ts         # Single unified HTTP + Socket.IO server entry point
└── README.md
```

---

## Architecture Overview

1. **Mobile Client (`mobile/` / `@chilltogether/mobile`)** — React Native (Expo + TypeScript) organized strictly into four concentric Clean Architecture layers (`enterprise-business-rules` ← `application-business-rules` ← `interface-adapters` ← `frameworks-and-drivers`), supporting:
   - Guest access with a locally stored device identity and invite-code room membership
   - Unified media discovery with Top Result Hero Card + horizontal Songs & YouTube carousels and automatic room creation (`UC-03`, `UC-04`)
   - 6-character invite code sharing & Home-screen join (`UC-04`, `UC-05`)
   - Synchronized playback state (`<= 500 ms` drift) across Music & YouTube (`UC-06`)
   - Collaborative Music queue add & drag-and-drop reorder (`UC-07`, `UC-08`)
   - Persistent room chat & Music ↔ YouTube mode switching (`UC-09`, `UC-10`)
   - YouTube landscape chat: opens a side-by-side chat panel next to the video without leaving landscape (`UC-11`)
2. **Unified Backend (`server/` / `@chilltogether/server`)** — A single Node.js process mounting both **Express.js** (stateless REST API) and **Socket.IO** (room-scoped WSS channels) on the same HTTP server, backed by **PostgreSQL** (`schema.sql`).

---

## Getting Started

### Prerequisites

- **Node.js** >= 20.x
- **pnpm** >= 10.x (configured with `node-linker=hoisted` in `.npmrc` for React Native Metro/Gradle/CocoaPods compatibility)
- **PostgreSQL** >= 15.x (for persistent server storage)
- **Expo Go** or Android/iOS emulator (for running the mobile client)

### 1. Install Monorepo Dependencies

```bash
pnpm install
```

### 2. Typecheck & Build via Turborepo

```bash
pnpm typecheck
pnpm build
```

### 3. Run the Unified Backend Server (`@chilltogether/server`)

```bash
cp server/.env.example server/.env
# Edit server/.env with your optional PostgreSQL DATABASE_URL and YouTube API key
psql "$DATABASE_URL" -f server/src/db/schema.sql
pnpm --filter @chilltogether/server run dev
```

The server starts on `http://localhost:4000` (health check at `GET /health`) with both REST routes (`/api/v1/*`) and the Socket.IO WebSocket gateway attached.

### 4. Run or Build the Mobile Application (`@chilltogether/mobile`)

```bash
pnpm mobile
```

Press `a` to open on an Android emulator, `i` for iOS simulator, or scan the QR code with Expo Go. For native compilation (`npx expo prebuild` / EAS Build / `expo run:android`), `.npmrc` sets `node-linker=hoisted` so React Native's Metro bundler and native autolinking resolve `node_modules` reliably inside the pnpm monorepo.

---

## Guest Access

The app opens directly on Feed. Start a song or YouTube video to create a room, then share its six-character code. Other devices enter the code on Feed to join the same room. The current scope uses guests instead of account registration or sign-in.

Each device keeps its own guest ID locally. The same ID is sent in the HTTP `X-Guest-Id` header and the Socket.IO guest handshake, keeping room hosts, chat senders and queue requesters consistent. It identifies a guest device and is not a login token. Media discovery and health checks do not require an identity header.

Open **Settings** to change your display name. Your display name and recent searches are stored on the device. Guest IDs do not provide cross-device account synchronization.

The active account-oriented UC-01/UC-02 code, endpoints and configuration have been consolidated into this guest flow by team decision. The historical change log below records the earlier implementation and this scope revision.

Run `pnpm --filter @chilltogether/mobile run test:guest` and `pnpm --filter @chilltogether/server run test:guest` for guest identity, settings, HTTP and WebSocket regression checks, and `pnpm --filter @chilltogether/server run test:concurrency` to check that simultaneous room edits are never lost (memory, DynamoDB, and PostgreSQL drivers). Set `TEST_DATABASE_URL` to a dedicated PostgreSQL test database to include persistence checks; CI provisions one automatically.

## Room Chat While Playing + SQLite Cache (UC-09)

In a Music or YouTube room, portrait split-view docks the active player at the top (compact audio bar or 16:9 YouTube frame) with the live chat feed below. Opening the keyboard adjusts the chat pane smoothly without unmounting or interrupting playback, and scrolling up pauses auto-scroll with a **New messages** jump button.

Messages and quick reactions are persisted idempotently via `POST /api/v1/groups/:id/messages` (keyed by `client_message_id`) and broadcast live to room participants over Socket.IO `chat:message`. On mobile, `ChatWhilePlayingInteractor` caches up to 100 `SENT` messages per group in `expo-sqlite` (`messages` table) while retaining unsent `PENDING` messages offline and flushing them idempotently on reconnect; permanently rejected messages (`FAILED`) show a tap-to-retry action reusing the same `client_message_id`.

Run `pnpm --filter @chilltogether/server run test:chat` and `pnpm --filter @chilltogether/mobile run test:chat` for server idempotency/broadcast, SQLite 100-message cap/migration, offline queue flush, and two-client live chat regression tests.

## Change Log Against Assignment 01 Spec

All design deviations between the Assignment 01 specification and the Assignment 02 implementation (`mobile/`, `server/`) are tracked below per the course rubric.

| Date | Area | Spec Reference | Change & Rationale |
| :--- | :--- | :--- | :--- |
| 2026-12-03 | Room Chat + SQLite Cache (UC-09) | Assignment 01 FR-06 | Wired `ChatWhilePlayingInteractor` with `expo-sqlite` (100-message per-group cap, offline `PENDING` queue + `FAILED` retry), idempotent REST persistence + Socket.IO `chat:message` broadcast, and virtualized `FlatList` split-view chat with smooth keyboard handling. |
| 2026-12-03 | Guest Room Flow Refactor | Revised scope: UC-01 / UC-02 | Consolidated account flows into guest access by team decision. Devices retain a local identity for room ownership, chat and queue attribution; settings remain local. |
| 2026-12-03 | Email and Password Sign-In (UC-02a) | Assignment 01 FR-01 | Added the sign-in screen, restored SecureStore sessions, shared token refresh, and sign-out with the existing auth API. |
| 2026-12-03 | Email OTP Sign-Up (UC-01) | Assignment 01 FR-01 | Added sign-up/verification UI, SMTP delivery and resend, PostgreSQL auth persistence, one-time OTP consumption, and salted password hashing. Existing sign-in tokens and SHA-256 accounts remain compatible. |
| 2026-11-16 | Project Scaffold | Assignment 01 Ch. 4 & Ch. 5 | Initial repository scaffold aligning `mobile/` 4-layer Clean Architecture and `server/` unified Express + Socket.IO + PostgreSQL contracts. |
| 2026-11-16 | Monorepo & Tooling | Assignment 01 Ch. 4 | Adopted **PNPM Workspaces + Turborepo** (`node-linker=hoisted`) and Expo (`expo-sqlite`, `expo-secure-store`, `expo-screen-orientation`) for fast cached monorepo tasks and unified cross-platform builds. |
| 2026-12-02 | Synchronized Media Playback (UC-06) | Assignment 01 Ch. 4 & FR-04 | Integrated `react-native-youtube-iframe` (`react-native-webview`) for Watch Party playback and `expo-audio` (official Expo SDK 58 audio module) for Music playback so synchronized playback and `<= 500 ms` drift correction run natively inside Expo Go without requiring custom native prebuilds. |
| 2026-12-02 | Watch Party Native UI & Sync Tolerance (UC-06 / NFR-P05) | Assignment 01 Ch. 2, Ch. 3, Ch. 6 & App. A | Adopted YouTube's unobstructed native embed controls (`controls: true`, `contentScale: 0.9`) with a slim `LIVE SYNC · WATCH PARTY` title and `Switch` strip below the 16:9 frame to comply with YouTube IFrame API overlay policies. Tuned YouTube Watch Party drift trigger from `300 ms` (`<= 500 ms` spec) to `600 ms` with `450 ms` initial adaptive buffer-lag lead compensation (capped at `1200 ms`), `4 s` settle cooldown, `600 ms` pause debounce, and max `1` follow-up seek (preserving `300 ms` for Music mode) to eliminate redundant iOS reload loops during live two-phone Expo Go testing. |
| 2026-12-03 | Room Mode Switching (UC-10) | Assignment 01 FR-07 | Connected `room:mode_switched` to mobile room state, resetting media and queue while preserving the room, chat, and participants. Playback snapshots now include `session_type` and `current_media` so reconnecting clients recover the current mode. |

## UC-10 Verification

Run the regression tests with `pnpm --filter @chilltogether/server run test:room-mode`.

For device testing, set `EXPO_PUBLIC_USE_MOCKS=false` and connect two clients to the same backend:

1. Start a Music room, add songs, send a chat message, and join from the second device.
2. Tap Switch. Both devices should show YouTube mode within one second, stop the old media, and clear the queue. The invite code, participant count, and chat history should stay the same.
3. Switch back to Music from the second device and check that the old queue does not return.
4. Disconnect one device, switch modes on the other, then reconnect. The returning device should show the current room mode with no old media playing.
5. Try switching while offline or while a switch is pending. No extra switch should be sent; a failed request should show an error and leave the current room intact.

## Windows Local Development (PowerShell)

Run the following commands from the repository root. If the pnpm 12 launcher fails
on Windows, use the installed pnpm 10 by setting this variable in each new terminal:

```powershell
$env:npm_config_manage_package_manager_versions = "false"
pnpm install --frozen-lockfile
```

Create the environment files without overwriting existing settings:

```powershell
if (-not (Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (-not (Test-Path mobile/.env)) { Copy-Item mobile/.env.example mobile/.env }
```

For a local test without PostgreSQL or AWS, set these values in `server/.env`:

```dotenv
DATABASE_URL=
DYNAMODB_TABLE_NAME=
YOUTUBE_API_KEY=your_youtube_api_key
```

Replace `your_youtube_api_key` with your key. In `mobile/.env`, set:

```dotenv
EXPO_PUBLIC_USE_MOCKS=false
EXPO_PUBLIC_API_URL=http://localhost:4000
```

Start the backend in the first terminal:

```powershell
$env:npm_config_manage_package_manager_versions = "false"
pnpm --filter @chilltogether/server run dev
```

Wait for `ChillTogether unified server listening on http://localhost:4000`.
Use the workspace command above directly; `pnpm server` invokes pnpm's built-in
store command, and the root `pnpm run server` script starts a nested pnpm process
that can select the broken launcher on Windows.

Open a second PowerShell terminal at the repository root and start Expo:

For a physical iPhone, install Expo Go from the App Store and sign in with the
same Expo account as the CLI. If the CLI is not signed in yet, run
`pnpm --filter @chilltogether/mobile exec expo login` before starting Expo.

```powershell
$env:npm_config_manage_package_manager_versions = "false"
pnpm --filter @chilltogether/mobile start --lan --clear
```

Keep both terminals running. Connect the phone and computer to the same Wi-Fi,
then open the QR code with Expo Go. The mobile client resolves `localhost` to
Metro's LAN address on physical devices. Local in-memory data is lost when the
backend restarts.
