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
   - Email OTP sign-up (`UC-01`) & Email/Password / Google OAuth login (`UC-02`)
   - Unified media discovery with Top Result Hero Card + horizontal Songs & YouTube carousels and automatic room creation (`UC-03`, `UC-04`)
   - 6-character invite code sharing & Home-screen join (`UC-04`, `UC-05`)
   - Synchronized playback state (`<= 500 ms` drift) across Music & YouTube (`UC-06`)
   - Collaborative Music queue add & drag-and-drop reorder (`UC-07`, `UC-08`)
   - Persistent room chat & Music ↔ YouTube mode switching (`UC-09`, `UC-10`)
   - Configurable YouTube landscape chat mode: Option A (landscape overlay) vs. Option B (auto-rotate to portrait split-view) (`UC-11`)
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
# Edit server/.env with your PostgreSQL DATABASE_URL and JWT_SECRET
psql "$DATABASE_URL" -f server/src/db/schema.sql
pnpm server
```

The server starts on `http://localhost:4000` (health check at `GET /health`) with both REST routes (`/api/v1/*`) and the Socket.IO WebSocket gateway attached.

### 4. Run or Build the Mobile Application (`@chilltogether/mobile`)

```bash
pnpm mobile
```

Press `a` to open on an Android emulator, `i` for iOS simulator, or scan the QR code with Expo Go. For native compilation (`npx expo prebuild` / EAS Build / `expo run:android`), `.npmrc` sets `node-linker=hoisted` so React Native's Metro bundler and native autolinking resolve `node_modules` reliably inside the pnpm monorepo.

---

## Change Log Against Assignment 01 Spec

All design deviations between the Assignment 01 specification and the Assignment 02 implementation (`mobile/`, `server/`) are tracked below per the course rubric.

| Date | Area | Spec Reference | Change & Rationale |
| :--- | :--- | :--- | :--- |
| 2026-11-16 | Project Scaffold | Assignment 01 Ch. 4 & Ch. 5 | Initial repository scaffold aligning `mobile/` 4-layer Clean Architecture and `server/` unified Express + Socket.IO + PostgreSQL contracts. |
| 2026-11-16 | Monorepo & Tooling | Assignment 01 Ch. 4 | Adopted **PNPM Workspaces + Turborepo** (`node-linker=hoisted`) and Expo (`expo-sqlite`, `expo-secure-store`, `expo-screen-orientation`) for fast cached monorepo tasks and unified cross-platform builds. |
| 2026-12-02 | Synchronized Media Playback (UC-06) | Assignment 01 Ch. 4 & FR-04 | Integrated `react-native-youtube-iframe` (`react-native-webview`) for Watch Party playback and `expo-audio` (official Expo SDK 58 audio module) for Music playback so synchronized playback and `<= 500 ms` drift correction run natively inside Expo Go without requiring custom native prebuilds. |
| 2026-12-02 | Watch Party Native UI & Sync Tolerance (UC-06 / NFR-P05) | Assignment 01 Ch. 2, Ch. 3, Ch. 6 & App. A | Adopted YouTube's unobstructed native embed controls (`controls: true`, `contentScale: 0.9`) with a slim `LIVE SYNC · WATCH PARTY` title and `Switch` strip below the 16:9 frame to comply with YouTube IFrame API overlay policies. Tuned YouTube Watch Party drift trigger from `300 ms` (`<= 500 ms` spec) to `600 ms` with `450 ms` initial adaptive buffer-lag lead compensation (capped at `1200 ms`), `4 s` settle cooldown, `600 ms` pause debounce, and max `1` follow-up seek (preserving `300 ms` for Music mode) to eliminate redundant iOS reload loops during live two-phone Expo Go testing. |

## Start project locally

1. Make sure same version 
2. Install Expo Go
2. pnpm dlx expo login
3. Ins