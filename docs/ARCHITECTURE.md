# Technical Architecture — DodMono X (Zama FHEVM)

This document explains how **DodMono X** cleanly bridges a real-time **3D Three.js multiplayer Monopoly engine** with **Zama FHEVM confidential smart contracts** on **Ethereum Sepolia (`11155111`)**, delivering both **1-click zero-wallet onboarding** and **verifiable on-chain FHE execution**.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph PlayerBrowser["Player Browser"]
        Three["Three.js 3D Engine<br/>Zama Cipher Vault Board<br/>Spinning Golden FHE Core"]
        AppShell["DoodleAppShell<br/>Game HUD, Masked cDOD Cards,<br/>26 Mini-Game Arenas"]
        ZamaUI["ZamaUiController<br/>FHE Lab, Vault & Traps,<br/>Live FHE Proof Inspector"]
    end

    subgraph FheLayer["@dodmono/fhe SDK"]
        LocalCoproc["LocalFheCoprocessor<br/>Strict ACL Table, Vickrey Solver,<br/>Encrypted Traps & KMS Receipts"]
        SepoliaClient["Sepolia EIP-1193 Client<br/>Wallet Connect, RPC Infra Probe,<br/>ERC-7984 Calldata Encoders"]
    end

    subgraph GameLayer["Multiplayer & Rules"]
        Shared["@doodle-dash/shared<br/>Pure Deterministic State Machine<br/>40-Tile Perimeter & Zod Schemas"]
        Server["@doodle-dash/server<br/>Express + Socket.IO Rooms<br/>or Serverless P2P MQTT Relay"]
    end

    subgraph SepoliaFHE["Ethereum Sepolia (11155111) + Zama Protocol"]
        CDOD["ConfidentialDodToken.sol<br/>ERC-7984 euint64 Banknotes"]
        Arena["DodMonoConfidentialArena.sol<br/>ZamaEthereumConfig Game Logic"]
        ZamaNet["Zama Coprocessor Network<br/>ACL · FHEVMExecutor · KMSVerifier"]
    end

    Three <--> AppShell
    AppShell <--> ZamaUI
    AppShell --> Shared
    AppShell <--> Server
    ZamaUI --> LocalCoproc
    ZamaUI --> SepoliaClient
    SepoliaClient --> CDOD
    SepoliaClient --> Arena
    Arena <-->|"clampAffordableBid + ERC-7984 settlement"| CDOD
    Arena <--> ZamaNet
    CDOD <--> ZamaNet
```

---

## 2. On-Chain Entity & Ciphertext Relationship Model

```mermaid
erDiagram
    MATCH_INFO ||--o{ PLAYER_BOARD_STATE : contains
    MATCH_INFO ||--o{ DICE_ROLL_RECORD : emits
    MATCH_INFO ||--o{ SEALED_AUCTION : hosts
    MATCH_INFO ||--o{ ENCRYPTED_TRAP : hides
    MATCH_INFO ||--o{ MYSTERY_CARD_HOLD : deals
    CONFIDENTIAL_DOD_TOKEN ||--o{ PLAYER_BOARD_STATE : backs_bankroll

    CONFIDENTIAL_DOD_TOKEN {
        address holder PK
        euint64 encryptedBalance "Owner-only ACL"
        uint48 operatorUntil "ERC-7984 Arena auth"
    }

    MATCH_INFO {
        uint256 id PK
        address creator
        uint8 status "LOBBY | ACTIVE | FINISHED"
        uint8 currentTurnIndex
        uint32 turnNumber
    }

    PLAYER_BOARD_STATE {
        address player PK
        uint8 position "1..40"
        uint8 propertiesOwned
        euint8 secretMission "Owner-only ACL (0..3)"
        bool missionSettled
    }

    SEALED_AUCTION {
        uint256 id PK
        uint8 tileId
        uint64 reservePrice
        euint64 highestBid "NEVER decrypted"
        euint64 secondHighestBid "NEVER decrypted directly"
        euint8 winnerIndex "Public on finalize"
        euint64 clearingPrice "Vickrey 2nd price, public on finalize"
        ebool hasValidBid "Public on finalize"
    }

    ENCRYPTED_TRAP {
        uint256 id PK
        address owner
        euint8 encryptedTile "Owner-only ACL (1..40)"
        euint64 encryptedBounty "Owner-only ACL (500..2500)"
        ebool armed "Homomorphic armed flag"
    }

    MYSTERY_CARD_HOLD {
        uint256 id PK
        address owner
        euint8 encCardId "Owner-only ACL until reveal"
        bool claimed
    }
```

---

## 3. Sealed-Bid Vickrey Auction & Match State Machine

```mermaid
stateDiagram-v2
    [*] --> LOBBY : createMatch / joinMatch
    LOBBY --> ACTIVE : startMatch()\nMint cDOD + Deal euint8 Secret Missions

    state ACTIVE {
        [*] --> TURN_BEGIN
        TURN_BEGIN --> DICE_ENCRYPTED : rollEncryptedDice()\nFHE.randEuint8 x2
        DICE_ENCRYPTED --> LANDED : settleDiceRoll()\nKMS FHE.checkSignatures
        LANDED --> TRAP_PROBED : probeEncryptedTrap()\n1-bit FHE.eq + oblivious cDOD transfer
        TRAP_PROBED --> AUCTION_OPEN : Property unowned & auctioned

        state AUCTION_OPEN {
            [*] --> COLLECTING_BIDS : submitSealedBid()\nclampAffordableBid + Top-2 FHE.select
            COLLECTING_BIDS --> AWAITING_KMS : finalizeSealedAuction()\nmakePubliclyDecryptable(winner, clearingPrice)
            AWAITING_KMS --> AUCTION_SETTLED : settleSealedAuction()\nKMS checkSignatures + cDOD burn
        }

        AUCTION_SETTLED --> TURN_BEGIN : Next Player Turn
        TRAP_PROBED --> TURN_BEGIN : Owned / Tax / Card / Challenge Resolved
    }

    ACTIVE --> FINISHED : Bankruptcy or Turn Limit\nrequestMissionReveal + settleMissionReveal
    FINISHED --> [*]
```

---

## 4. Workspace & Module Responsibilities

| Workspace / Folder | Language / Stack | Responsibility |
|---|---|---|
| `contracts/` (`@dodmono/contracts`) | Solidity `0.8.27` (Cancun), Hardhat, `@fhevm/solidity@0.11.1`, `@openzeppelin/confidential-contracts@0.5.3` | Authoritative Zama FHEVM on-chain contracts (`ConfidentialDodToken`, `DodMonoConfidentialArena`), Sepolia deploy script, and `13` FHEVM mock integration tests. Isolated from root ESM workspaces to prevent CJS/ESM hoisting conflicts. |
| `packages/fhe/` (`@dodmono/fhe`) | Pure TypeScript (ESM, zero runtime deps) | Typed ABIs, verified Zama Sepolia infra addresses (`ACL`, `FHEVMExecutor`, `KMSVerifier`, `Relayer`), live Sepolia EIP-1193 wallet bridge, and `LocalFheCoprocessor` simulator enforcing identical ACL/Vickrey/Trap semantics for zero-wallet instant play. |
| `packages/shared/` (`@doodle-dash/shared`) | TypeScript + Zod | Deterministic 40-tile Monopoly engine, `zama_vault` confidential rule preset (`+$3K` cDOD, 100 turns, Zama market waves), 40 Zama Cipher Vault tile overlays, smart Bot AI, and `26` validated mini-game archetypes (including `cipher_auction` and `acl_keymaster`). |
| `apps/client/` (`@doodle-dash/client`) | Vite 6 + Three.js + GSAP | Real-time 3D **Zama Cipher Vault** tabletop (obsidian + Zama Gold + spinning Golden FHE Lattice Core pulsing on every ciphertext op) + instant Classic Doodle toggle, masked rival `cDOD` HUD pills, `zamaPanels.ts` (FHE Lab + Live Proof Inspector), and 26 mini-game renderers. |
| `apps/server/` (`@doodle-dash/server`) | Node.js + Express + Socket.IO | Authoritative online multiplayer rooms (2–6 players + spectators), challenge parameter redaction (`hiddenRivalBid` & `correctAnswer` stripped before broadcast), anti-cheat rate limits, and reconnect tokens. |

---

## 5. Dual-Mode Execution Strategy (Zero Friction + Real On-Chain FHE)

Most Web3 games lose judges and players at the wallet modal before they ever see gameplay. **DodMono X** solves this cleanly with a two-tier FHE bridge:

1. **Instant Zero-Wallet Play (`LocalFheCoprocessor`)**:
   - Opens straight onto the interactive 3D Zama Cipher Vault board — zero wallet wall, zero gas prompt.
   - Mirrors the exact Solidity contract handles (`euint8`, `euint64`, `ebool`), strict ACL isolation (`ACL_DENIED` on rival decryption attempts), anti-revert-oracle bluff clamping, Vickrey 2nd-price settlement, and Fog-of-War 1-bit trap probes.
   - Simultaneously probes live Ethereum Sepolia RPCs in the background to verify live Zama FHEVM ACL/Executor/KMS contract bytecode (`Sepolia #<block> • Zama ACL ✓`).
2. **Live Ethereum Sepolia FHEVM Mode (`sepoliaClient.ts`)**:
   - Click **Sepolia Wallet** in the top bar to connect MetaMask/Rabby and auto-switch to **Ethereum Sepolia (`11155111`)**.
   - Interact directly with deployed `ConfidentialDodToken` (`faucetMint`, `setOperator`, `confidentialBalanceOf`) and `DodMonoConfidentialArena` contracts, or load custom Sepolia contract addresses right from the FHE Lab UI.
