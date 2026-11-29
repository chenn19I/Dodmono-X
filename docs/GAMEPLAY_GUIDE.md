# Gameplay Guide — DodMono X: Confidential 3D Monopoly

Welcome to **DodMono X** — a vibrant 3D multiplayer Monopoly experience reimagined around **Zama Fully Homomorphic Encryption (FHEVM)** where hidden bankrolls, blind Vickrey auctions, secret traps, and covert victory missions create thrilling mind games every turn.

---

## 1. Quick Start (1-Click Zero Wallet Play)

![DodMono X Main Menu](./screenshots/01-zama-vault-menu.png)

1. Open the app and click **`Quick Play — Zama FHE Mode (vs 3 Bots)`** to jump straight into a 4-player confidential match — zero wallet popup, zero gas friction!
2. Drag anywhere on the 3D tabletop to orbit the **Zama Cipher Vault** diorama, scroll to zoom, or click **`Zama Vault / Classic`** in the top bar anytime to switch between the dark Obsidian + Zama Gold board and the warm Classic Doodle Sketchbook board.
3. Click **`Play Online (2-6)`** to create or join a 4-letter room code with friends (via Socket.IO or serverless P2P MQTT relay) or **`Local Pass & Play`** for couch multiplayer.

---

## 2. The 5 Confidential Mechanics (Zama Cipher Vault Mode)

### 1. Masked ERC-7984 Bankrolls (`cDOD`)
![Active Gameplay with Masked Rival Bankrolls](./screenshots/04-gameplay-encrypted-hud-proofs.png)
- Every player starts with **$18,000 cDOD** (`+$3,000` Zama Vault Grant) + 1 starter tactical item.
- Your HUD card displays your decrypted balance (`$18,000 cDOD 🔓`), while all rival players show **`🔒 cDOD ••••`** — you never know whether a rival is cash-rich or bluffing on empty pockets!
- Toggle your own balance mask anytime inside **FHE Lab -> Tab 3 (ERC-7984 cDOD & Sepolia)**.

### 2. Zero-Leak Sealed-Bid Vickrey (2nd-Price) Auctions
![Sealed-Bid Vickrey FHE Lab](./screenshots/02-fhe-lab-vickrey.png)
- When an unowned property goes to auction, players submit encrypted bids (`externalEuint64`).
- **True Vickrey Incentives**: You win if you have the highest valid bid, and you pay the **second-highest bid** (or reserve price if uncontested) — so bidding your true valuation is mathematically optimal!
- **Anti-Revert-Oracle Protection**: Bidding above your `cDOD` balance never reverts and never reveals your cash; `FHE.select` silently clamps unaffordable bluffs to `$0`.
- **Zero Post-Auction Leakage**: All losing bids AND the winner's true maximum bid remain encrypted forever.

### 3. Fog-of-War Encrypted Shadow Traps
![Shadow Traps and Mystery Vault](./screenshots/03-fhe-lab-traps-vault.png)
- Open **`Vault & Traps`** in the top bar during a match to secretly encrypt a **Shadow Trap** on any tile (`2..40`) with a hidden bounty (`$500–$2,500 cDOD`).
- Rivals see only the active trap counter (`◆ 1 Traps`) — NEVER the tile number!
- Each time a rival lands on a tile, the FHE Coprocessor runs a 1-bit `FHE.eq` check:
  - **Miss (`false`)**: Trap stays armed and its location remains 100% secret!
  - **Hit (`true`)**: Dramatic trap trigger alert + oblivious encrypted `cDOD` bounty transfer!

### 4. Verifiably Fair On-Chain Encrypted Dice (`FHE.randEuint8`)
- Every dice roll generates two encrypted dice handles (`euint8`) verified by KMS threshold signatures (`FHE.checkSignatures`), pulsing the 3D Golden FHE Cipher Core at the center of the board and streaming a live proof card into the **FHE Proof Inspector** drawer!

### 5. Private Mystery Vault Cards & Encrypted Secret Missions
- At match start, each player receives an encrypted **Secret Mission** (`euint8`, owner-only ACL):
  - *Shadow Mogul* (Buy 3 properties)
  - *Cipher Gladiator* (Win 3 arena challenges)
  - *Zero-Leak Tactician* (Build a 2-challenge streak)
  - *Vault Alchemist* (Use 2 tactical items)
- Drawing **Mystery Vault** cards deals private `euint8` tactical cards (such as *Cipher Rent Shield*, *Shadow Rent Ambush*, *ZK Tax Shelter*, *ERC-7984 Vault Dividend*, or *Lattice Overclock*) readable ONLY by the owner via `EIP-712 userDecrypt`!

---

## 3. 40-Tile Zama Cipher Vault Board Districts

| Color Group | Zama Cipher Vault District | Classic World Equivalent | Properties |
|---|---|---|---|
| **Group 1** | Lattice Genesis | Bali & Lombok | `#2 Cipher Alley`, `#4 Lattice Lane` |
| **Group 2** | Cipher Edge | Southeast Asia | `#8 Nonce Terrace`, `#10 Ciphertext Strip` |
| **Group 3** | ACL Citadel | Asia Pacific | `#12 AllowThis Court`, `#14 Transient Plaza`, `#15 Zero-Leak Quay` |
| **Group 4** | Relayer Row | Middle East | `#18 Relayer Square`, `#19 Decrypt Arcade` |
| **Group 5** | KMS Enclave | Southern Europe | `#22 KMS Quorum`, `#24 Proof Boulevard` |
| **Group 6** | Coprocessor Core | Northern Europe | `#26 Bootstrap Ave`, `#28 Blind Select Row`, `#30 Encrypted Loop` |
| **Group 7** | ERC-7984 Treasury | Americas | `#32 cDOD Mint Spire`, `#33 cUSDT Reserve` |
| **Group 8** | Zama Mainnet Heights | Global Elite | `#38 Zama Citadel`, `#40 Mainnet Heights` |
| **Relayers (4)** | Relayer Network | 4 Train Stations | `#6 Sepolia Relayer`, `#16 Gateway 10901`, `#25 Sepolia Node`, `#35 FHEVM Express` |
| **Utilities (2)** | Coprocessor Plants | Electric & Water | `#13 Coprocessor Grid`, `#29 KMS Oracle Plant` |

---

## 4. 26 Interactive Mini-Game Arenas

Landing on Challenge Arena tiles (`#7`, `#9`, `#20`, `#27`, `#37`) launches rapid skill mini-games — including **2 brand-new Zama FHEVM arenas**:

![Cipher Vault Auction Mini-Game](./screenshots/05-fhe-minigame-cipher-auction.png)

1. **`Cipher Vault Auction` (`cipher_auction`)** *(Featured on Tile `#7` in Zama Mode)* — Outbid an encrypted rival ciphertext handle (`0x...05`) under budget uncertainty without triggering `FHE.select` bluff clamping!
2. **`ACL Keymaster Audit` (`acl_keymaster`)** *(Featured on Tile `#9` in Zama Mode)* — Rapidly audit real Zama FHEVM Solidity snippets (`FHE.allow`, `FHE.allowTransient`, `FHE.select`, `FHE.checkSignatures`) to stop ciphertext leaks!
3. **Plus 24 Classic Party Mini-Games**: Tap Timing, Quick Quiz, Memory Doodle, Spam Tap, Swipe Dodge, Shadow Match, Quick Math, Word Scramble, Trace Line, Lucky Wheel, Stroop Color, Quick Reflex Duel (1v1), Gift or Trap Box, Bubble Pop, Rhythm Beat, Color Count, Balance Bar, Memory Pairs, Number Order, Spot the Odd One, Pattern Next, Math Compare, Target Sum, and Arrow Blitz!

---

## 5. Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Roll Encrypted Dice |
| `P` | Open Property Portfolio / Build Houses & Hotels |
| `M` | Toggle 11×11 Board Radar Mini-Map |
| `C` | Toggle Follow Pawn / Full Board Overview Camera |
| `G` | Open Board Legend & Rules Guide |
| `Q` / `W` | Use Tactical Item Slot 1 / Slot 2 |
| `B` | Open Tactical Item Shop |
| `1` / `2` | Choose Golden Dice Pair |
| `Esc` | Close active overlay/modal |
