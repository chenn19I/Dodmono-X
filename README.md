# DodMono

A **Semi-Doodle** 3D multiplayer tabletop **Monopoly** board game set on a textured sketchbook desk: **100 looping tiles** with 40 street properties across 10 color groups, 4 train stations, 4 city utilities, Chance & Community Chest decks, Jail mechanics, Free Parking pot, live Auctions, multi-asset Player-to-Player Trading, dynamic City Market waves, tactical Doodle Shop items, interactive **24+ Mini-Game Arenas**, a 3D **Character & Accessory Studio**, procedural Web Audio SFX + BGM, Online Multiplayer (Socket.IO + P2P MQTT relay), Local Hot-Seat Mode, and Smart Bots.

## Monorepo Architecture

- `packages/shared` (`@doodle-dash/shared`): Pure deterministic Monopoly engine (no DOM dependency), seeded PRNG, 100-tile Monopoly board/property data & `data/tiles.json` generator, 32-card Chance/Chest decks, tactical item system, dynamic city market waves, bot AI (buying, bidding, building, trading, items), Zod multiplayer protocol schemas, 1,000-match bot simulator, and Vitest unit tests.
- `apps/server` (`@doodle-dash/server`): Authoritative Node.js + TypeScript + Socket.IO + Express server (4-letter room codes, anti-cheat mini-game validation, live auctions & trades, 60-second reconnect recovery with bot takeover, configurable `CORS_ORIGIN`, live emotes, and spectators).
- `apps/client` (`@doodle-dash/client`): Vite + TypeScript + Three.js + GSAP web client with smooth toon cel shading, 3D ownership pennants, monopoly stars, houses & hotels, corner landmarks (Jail bars, Free Parking coin pot, Police siren), tap-to-inspect 3D raycasting, interactive Monopoly HUD/modals (Title Deeds, Live Auction, Property Portfolio, Trade Composer, Tactical Item Shop), bilingual ID/EN UI, procedural audio, and 3D Character Studio.
- `data/board.json` & `data/tiles.json`: 100-tile looping Monopoly board layout and deterministic tile definitions.

## Getting Started

```bash
npm install
npm run generate:tiles   # optional: deterministically regenerate data/tiles.json
npm run dev              # start both backend server (:3001) and Vite client (:5173)
```

## Testing & Build

```bash
npm run build            # compile shared, server, and client for production
npm test                 # run Vitest suites (@doodle-dash/shared and @doodle-dash/server)
npm run sim              # run 1,000-match bot-vs-bot Monopoly simulation
```

## Public Deployment

- **Frontend (`vercel.json`)**: Builds `@doodle-dash/shared` and `@doodle-dash/client` (`apps/client/dist`) with SPA rewrites. Works standalone with Local Hot-Seat, Smart Bots, and P2P MQTT relay, or connects to `VITE_SERVER_URL`.
- **Backend (`render.yaml`)**: Runs `@doodle-dash/server` with health check `/health` and configurable `CORS_ORIGIN`.

## Core Monopoly Features

1. **100-Tile Looping Board**: Pass or land on **START (Tile 1)** to collect Rp2,000 salary (boosted by Mochi's perk and Festival City Market waves).
2. **Properties, Monopolies, Houses & Hotels**: Collect all 4 streets of a color group to unlock **Group Monopoly** status and build up to **4 Houses + 1 Hotel** evenly (displayed live in 3D on the board).
3. **Live Auctions & Multi-Asset Trading**: Declining a property triggers a round-robin auction; players can propose multi-asset trades (cash, deeds, Get-Out-Of-Jail-Free cards) at `TURN_BEGIN`.
4. **Mortgage & Bankruptcy Liquidation**: Mortgage unbuilt properties for 50% cash or sell houses evenly; unable-to-pay debtors automatically liquidate before bankruptcy.
5. **Jail & Free Parking Pot**: Triple doubles, Police tile (76), or Chance cards send pawns to Jail (tile 26); escape by rolling doubles, paying Rp1,000, or using a Jail-Free card. Taxes and fines fill the Free Parking coin pot at tile 51.
6. **Doodle Tactical Shop & Dynamic City Market Waves**: Buy random Gacha items or hand-pick specific items (including Rent Insurance Shields, Golden Dice, Brake, Turbo, Double Reward, Rival Brake, Money Magnet, Mystery Box), while City Market headlines (`Festival Kota`, `Diskon Tukang`, `Bebas Pajak`, `Jam Sibuk Kota`) spice up every 8 turns.
7. **24+ Interactive Mini-Game Arenas**: Challenge tiles launch quick solo or 1v1 duel mini-games for extra cash, items, and combo streaks.
