# DodMono X — Confidential 3D Multiplayer Monopoly on Zama FHEVM

> **Zama Developer Program — Mainnet Season 5: Confidential Gaming**  
> **Network:** Ethereum Sepolia (`Chain ID 11155111`) • **Protocol:** Zama FHEVM (`@fhevm/solidity` + `ERC-7984`) • **Tests:** `108 / 108` Passing (`14` FHEVM Hardhat + `7` FHE SDK + `64` Shared Engine + `23` Multiplayer Server)

> [!WARNING]
> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

[![Zama FHEVM](https://img.shields.io/badge/Zama-FHEVM%20Sepolia-FFD208?style=for-the-badge&logoColor=black)](https://docs.zama.org/)
[![ERC-7984](https://img.shields.io/badge/Token-ERC--7984%20cDOD-2DD4BF?style=for-the-badge)](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts)
[![Solidity 0.8.27](https://img.shields.io/badge/Solidity-0.8.27%20Cancun-A78BFA?style=for-the-badge)](./contracts)
[![Tests Passing](https://img.shields.io/badge/Tests-108%20%2F%20108%20Passing-34D399?style=for-the-badge)](#3-run-all-automated-tests-108--108-passing)

**DodMono X** transforms classic 3D multiplayer Monopoly into a **zero-leak psychological strategy game that literally could not exist on a transparent public blockchain**. Powered by **Fully Homomorphic Encryption (Zama FHEVM)** and **OpenZeppelin ERC-7984 (`cDOD`)**, players compete with hidden bankrolls, zero-leak Sealed-Bid Vickrey property auctions, verifiably fair on-chain encrypted dice, Fog-of-War hidden board traps, and private Mystery Vault cards — all playable in **1 click with zero wallet friction**, or live on **Ethereum Sepolia** via MetaMask/Rabby.

---

## Why DodMono X Could Not Exist on a Transparent Blockchain

| Game Mechanic | Transparent On-Chain Monopoly (Broken) | **DodMono X on Zama FHEVM (Confidential)** | Zama Primitive Used |
|---|---|---|---|
| **Player Bankrolls** | Publicly visible on Etherscan — rivals calculate exact bankruptcy & extort trades | **Encrypted `euint64` ERC-7984 (`cDOD`)** — rivals see `🔒 cDOD ••••`; only owner decrypts via EIP-712 `userDecrypt` | `ERC7984`, `FHE.allow`, `KMS.userDecrypt` |
| **Property Auctions** | Open bids enable last-second sniping; commit-reveal exposes losing bids or stalls | **Zero-Leak Sealed-Bid Vickrey (2nd-Price) Auctions** — homomorphic Top-2 solver + anti-revert-oracle bluff clamping; **losing bids & winner's max bid stay encrypted forever** | `externalEuint64`, `FHE.fromExternal`, `FHE.le`, `FHE.gt`, `FHE.select`, `FHE.allowTransient`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Dice Rolls** | Host/validator sees seed or block hash before rolling | **On-Chain Threshold Encrypted Dice** generated via `FHE.randEuint8()`, revealed only with KMS cryptographic signature proof | `FHE.randEuint8`, `FHE.rem`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Board Traps (Fog-of-War)** | Impossible — contract storage exposes trapped tile coordinate immediately | **Hidden `euint8` Shadow Traps** — landing triggers a 1-bit `FHE.eq` probe + oblivious encrypted `cDOD` bounty transfer; **misses never expose the trapped tile** | `externalEuint8`, `FHE.eq`, `FHE.and`, `FHE.not`, `FHE.select`, `ERC7984._transfer` |
| **Mystery Cards & Secret Missions** | Every Chance card and goal is public state | **Hands That Stay Hidden Until Played** — Private `euint8` cards & victory missions ACL-restricted strictly to owner until revealed & KMS-verified | `FHE.randEuint8`, `FHE.allow(handle, owner)`, `FHE.checkSignatures` |
| **Mystery Box Pulls** | Either odds are hidden off-chain OR prize results leak publicly in token transfer logs | **Provable Odds, Private Results** — Publicly auditable `5% / 15% / 30% / 50%` bytecode odds (`+5,000 / +2,500 / +1,200 / +500 cDOD`) evaluated in `FHE.lt`/`FHE.select` with oblivious ERC-7984 encrypted mint; **only the opener can decrypt their pull** | `FHE.randEuint8`, `FHE.rem(..., 100)`, `FHE.lt`, `FHE.select`, `ERC7984._mint` |

---

## Live Screenshots

### 1. 3D Zama Cipher Vault Tabletop & Animated Golden FHE Core
![DodMono X 3D Zama Cipher Vault Menu](./docs/screenshots/01-zama-vault-menu.png)
*Instant 1-click launch over a custom Three.js obsidian & Zama Gold 40-tile board with a spinning 3D Golden FHE Octahedron Lattice Core, pulsing on every ciphertext operation, plus 1-click toggle to Classic Doodle mode.*

### 2. Zero-Leak Sealed-Bid Vickrey FHE Auction & Live ACL Attack Defense
![Interactive Sealed-Bid Vickrey FHE Lab](./docs/screenshots/02-fhe-lab-vickrey.png)
*Alice bids `$5,000`, Bob bids `$3,200`, and Charlie submits an unaffordable `$50,000` bluff (silently clamped to `$0` via `FHE.select` with zero revert-oracle!). Alice wins at the **$3,200 Vickrey 2nd-price**, while Bob's simulated attempt to decrypt Alice's bid is immediately rejected with `ACL_DENIED`.*

### 3. Fog-of-War Encrypted Shadow Traps & Private Mystery Vault Cards
![Shadow Traps & Mystery Vault Cards](./docs/screenshots/03-fhe-lab-traps-vault.png)
*Players encrypt secret trap coordinates (`euint8`) and bounties (`euint64`); a rival landing on Tile #8 triggers a 1-bit `FHE.eq = false` probe while keeping Tile #14 100% hidden. Private Mystery Vault cards and Secret Missions decrypt strictly via owner-only EIP-712 `userDecrypt`.*

### 4. Active 3D Gameplay: Masked ERC-7984 Rival Bankrolls & Live FHE Proof Inspector
![Active 3D Gameplay with Encrypted HUD and FHE Proof Drawer](./docs/screenshots/04-gameplay-encrypted-hud-proofs.png)
*Top bar verifies live Ethereum Sepolia Zama ACL status (`Sepolia #12,237,482 • Zama ACL ✓`). Your HUD displays your decrypted `$18,000 cDOD 🔓` while rivals are masked (`🔒 cDOD ••••`), and the Live FHE Proof Inspector streams every `FHE.randEuint8`, `FHE.eq`, `FHE.allow`, and `KMS.userDecrypt` handle with 1-click JSON audit export.*

### 5. Interactive FHE Mini-Game: Cipher Vault Auction (`26` Total Mini-Games)
![Cipher Vault Auction Mini-Game](./docs/screenshots/05-fhe-minigame-cipher-auction.png)
*Includes 24 classic party mini-games plus 2 brand-new Zama FHEVM educational arenas: **Cipher Vault Auction** (sealed-bid Vickrey bluffing) and **ACL Keymaster Audit** (Solidity FHEVM security rules).*

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Browser 3D Client (@doodle-dash/client — Three.js + Vite)"]
        UI["Zama Cipher Vault 3D Board<br/>Golden FHE Core & Masked cDOD HUD"]
        Lab["Interactive FHE Lab &<br/>Live FHE Proof Inspector Drawer"]
        Games["26 Mini-Game Arenas<br/>(incl. Cipher Auction & ACL Keymaster)"]
    end

    subgraph SDK["Zama FHE Bridge (@dodmono/fhe)"]
        Sim["LocalFheCoprocessor<br/>(Zero-Wallet Sandbox • Exact ACL & Vickrey State Machine)"]
        SepBridge["Sepolia EIP-1193 Client<br/>(MetaMask / Rabby • Auto-Switch Chain 11155111)"]
    end

    subgraph Engine["Deterministic Game Core (@doodle-dash/shared + @doodle-dash/server)"]
        Mono["40-Tile Monopoly Engine<br/>Zama Vault Preset, Auctions, Trades & Smart Bots"]
        Net["Authoritative Socket.IO Server +<br/>Serverless P2P MQTT Relay"]
    end

    subgraph Chain["Ethereum Sepolia (Chain ID 11155111) — Zama Protocol FHEVM"]
        Token["ConfidentialDodToken.sol<br/>(ERC-7984 cDOD + clampAffordableBid)"]
        Arena["DodMonoConfidentialArena.sol<br/>(ZamaEthereumConfig • Dice, Vickrey, Traps, Cards, Missions)"]
        Infra["Zama Coprocessor Infrastructure<br/>ACL · FHEVMExecutor · KMSVerifier · Relayer"]
    end

    UI --> Mono
    UI --> Lab
    Games --> Mono
    Mono <--> Net
    Lab --> Sim
    Lab --> SepBridge
    SepBridge --> Token
    SepBridge --> Arena
    Arena <-->|"FHE.allowTransient + clampAffordableBid / ERC-7984 Settlement"| Token
    Arena <-->|"FHE ops + KMS FHE.checkSignatures"| Infra
    Token <-->|"Encrypted euint64 balances + ACL"| Infra
```

---

## Repository Structure

```text
Dodmono-X/
├── contracts/                          # @dodmono/contracts (Hardhat + @fhevm/hardhat-plugin + Solidity 0.8.27)
│   ├── contracts/
│   │   ├── ConfidentialDodToken.sol    # ERC-7984 cDOD banknote + anti-revert-oracle clampAffordableBid()
│   │   ├── DodMonoConfidentialArena.sol# Encrypted Dice, Sealed Vickrey Auctions, Shadow Traps, Vault Cards & Missions
│   │   └── interfaces/IDodMonoArena.sol# Clean NatSpec interface, custom errors & handle audit events
│   ├── deploy/deploySepolia.ts         # One-command Sepolia deployment + automatic frontend manifest export
│   └── test/                           # 13 real Zama FHEVM Hardhat tests (ACL, KMS proofs, Vickrey, Traps, HCU)
├── packages/
│   ├── fhe/                            # @dodmono/fhe: Typed ABIs, Sepolia infra probe, LocalFheCoprocessor simulator
│   └── shared/                         # @doodle-dash/shared: 40-tile Monopoly engine, zama_vault preset, 26 mini-games
├── apps/
│   ├── client/                         # @doodle-dash/client: Three.js Zama Cipher Vault 3D board, zamaPanels.ts, zama.css
│   └── server/                         # @doodle-dash/server: Express + Socket.IO authoritative multiplayer & anti-cheat
├── docs/
│   ├── ARCHITECTURE.md                 # Full system, ER & state-machine Mermaid diagrams
│   ├── CONFIDENTIALITY_DESIGN.md       # Public vs. Encrypted state matrix, threat model & FHE sequence diagrams
│   ├── SMART_CONTRACTS.md              # Solidity API reference, Sepolia addresses & deployment runbook
│   ├── GAMEPLAY_GUIDE.md               # Player guide: Confidential Mode, Sealed Auctions, Traps & 26 mini-games
│   ├── SUBMISSION_KIT.md               # Zama Season 5 rubric alignment, 3-min video script (EN/ID) & X thread
│   └── screenshots/                    # 5 high-resolution rendered screenshots of the live 3D app
└── README.md
```

---

## Quickstart

### Prerequisites
- **Node.js** `20+` (verified on Node `22` & `24` LTS) and **npm** `10+`

### 1. Install & Build Everything
```bash
git clone https://github.com/chenn19I/Dodmono-X.git
cd Dodmono-X
npm install
npm install --prefix contracts
npm run build
npm run contracts:compile
```

### 2. Launch the 3D App Locally (Zero Wallet Required!)
```bash
npm run dev
```
Open `http://localhost:5173` — click **Quick Play — Zama FHE Mode** for instant 3D gameplay, or open **FHE Lab** in the top bar to test Sealed-Bid Vickrey Auctions, ACL Attack Defenses, Shadow Traps, and Sepolia Wallet connectivity.

### 3. Run All Automated Tests (`108 / 108` Passing)
```bash
npm run test:all
```
This runs:
- `@dodmono/fhe` (`7` tests) — ACL isolation, Vickrey math, bluff clamping, Shadow Trap secrecy, provable Mystery Box odds, ABI codecs
- `@doodle-dash/shared` (`64` tests) — 40-tile Monopoly economy, `zama_vault` preset, `cipher_auction` & `acl_keymaster` validators
- `@doodle-dash/server` (`23` tests) — Socket.IO rooms, P2P MQTT relay, leave stability, full 4-player E2E match
- `@dodmono/contracts` (`14` Zama FHEVM Hardhat tests) — ERC-7984 `cDOD`, `FHE.randEuint8` dice + KMS proof forgery rejection, Zero-Leak Vickrey auctions + `$50K` bluff clamping, Fog-of-War traps, Mystery Vault cards, provable-odds private Mystery Box pulls, Secret Missions & Zama HCU verification

### 4. Deploy Smart Contracts to Ethereum Sepolia
```bash
cp .env.example .env
# Add your funded Sepolia testnet DEPLOYER_PRIVATE_KEY and SEPOLIA_RPC_URL in .env
npm run contracts:deploy:sepolia
```
`deploySepolia.ts` deploys `ConfidentialDodToken` (ERC-7984) and `DodMonoConfidentialArena`, wires `setArena()`, prints Sepolia Etherscan links, and automatically writes the deployed addresses into `packages/fhe/src/deployments.sepolia.json` so the frontend connects to your live Sepolia contracts immediately.

---

## Documentation Index

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Monorepo topology, 3D scene & dual-mode FHE architecture, ER & state-machine Mermaid diagrams |
| [CONFIDENTIALITY_DESIGN.md](./docs/CONFIDENTIALITY_DESIGN.md) | Public vs. Encrypted state matrix, 3 FHE sequence diagrams, threat model & revert-oracle defense |
| [SMART_CONTRACTS.md](./docs/SMART_CONTRACTS.md) | `ConfidentialDodToken` (ERC-7984) & `DodMonoConfidentialArena` API reference, Sepolia infra & deploy guide |
| [GAMEPLAY_GUIDE.md](./docs/GAMEPLAY_GUIDE.md) | Complete player handbook for Confidential Mode, 40-tile Zama Cipher Vault board & 26 mini-games |
| [SUBMISSION_KIT.md](./docs/SUBMISSION_KIT.md) | Zama Developer Program Season 5 checklist, 3-minute real-person pitch script (EN/ID) & X launch thread |

---

## License & Disclaimer

Smart contracts under `contracts/` use **`BSD-3-Clause-Clear`** (matching Zama `@fhevm/solidity` ecosystem standards). Application workspaces are open-source for Zama Developer Program Season 5 review.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.
