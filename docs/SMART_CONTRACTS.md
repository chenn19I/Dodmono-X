# Smart Contracts Reference & Sepolia Deployment Guide

> **License:** `BSD-3-Clause-Clear` • **Solidity:** `0.8.27` (`evmVersion: cancun`, `viaIR: true`) • **Zama Libraries:** `@fhevm/solidity@0.11.1`, `@openzeppelin/confidential-contracts@0.5.3`, `@fhevm/hardhat-plugin@0.4.2`

---

## 1. Contract Suite Overview

| Contract | File | Base Contracts | Purpose |
|---|---|---|---|
| **`ConfidentialDodToken` (`cDOD`)** | [`contracts/contracts/ConfidentialDodToken.sol`](../contracts/contracts/ConfidentialDodToken.sol) | `ERC7984`, `ZamaEthereumConfig`, `Ownable` | Confidential Monopoly banknote (`euint64` balances, integer `0` decimals, Sepolia faucet, least-privilege `clampAffordableBid()` solvency gate, ERC-7984 operator settlements). |
| **`DodMonoConfidentialArena`** | [`contracts/contracts/DodMonoConfidentialArena.sol`](../contracts/contracts/DodMonoConfidentialArena.sol) | `IDodMonoArena`, `ZamaEthereumConfig`, `ReentrancyGuard` | Core FHE Monopoly engine: match lifecycle, `FHE.randEuint8` encrypted dice, Zero-Leak Sealed-Bid Vickrey auctions, Fog-of-War encrypted Shadow Traps, private Mystery Vault cards, and encrypted Secret Missions. |
| **`IDodMonoArena`** | [`contracts/contracts/interfaces/IDodMonoArena.sol`](../contracts/contracts/interfaces/IDodMonoArena.sol) | Interface | Complete typed ABI surface, custom errors, enums (`MatchStatus`, `AuctionStatus`), and ciphertext handle audit events. |

---

## 2. Verified Zama Protocol Sepolia Infrastructure (`Chain ID 11155111`)

Both contracts inherit **`ZamaEthereumConfig`** from `@fhevm/solidity/config/ZamaConfig.sol`, which automatically detects `block.chainid` (`11155111` Sepolia, `1` Mainnet, `31337` Local Hardhat Mock) and configures the coprocessor endpoints with zero hardcoded drift:

| Component | Ethereum Sepolia (`11155111`) Address / Endpoint |
|---|---|
| **ACL Contract** | `0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D` |
| **FHEVM Executor (Coprocessor)** | `0x92C920834Ec8941d2C77D188936E1f7A6f49c127` |
| **KMS Verifier** | `0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A` |
| **HCU Limit Contract** | `0xa10998783c8CF88D886Bc30307e631D6686F0A22` |
| **Input Verifier** | `0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0` |
| **Zama Testnet Relayer** | `https://relayer.testnet.zama.org` (`Gateway Chain ID 10901`) |

### Live Deployed DodMono X Contracts on Ethereum Sepolia

| Contract / Verified Transaction | Address / Tx Hash | Sepolia Etherscan |
|---|---|---|
| **`ConfidentialDodToken` (`cDOD`)** | `0x48B36bdd898C047477B24A85afF0e96e15F04d6a` | [Etherscan ↗](https://sepolia.etherscan.io/address/0x48B36bdd898C047477B24A85afF0e96e15F04d6a) |
| **`DodMonoConfidentialArena`** | `0xeC3f240Fa905e2CDeAD8815F38e0b7084f788E4f` | [Etherscan ↗](https://sepolia.etherscan.io/address/0xeC3f240Fa905e2CDeAD8815F38e0b7084f788E4f) |
| **`cDOD.setArena(Arena)`** | `0x2a523b96d439a70c2f7fe86281e42c855ae1315a8441643fd587952c2a12184d` | [Tx ↗](https://sepolia.etherscan.io/tx/0x2a523b96d439a70c2f7fe86281e42c855ae1315a8441643fd587952c2a12184d) |
| **`startSoloMatch(15000)`** | `0x8a1eb5d622ed4e1ce1e192ef88a24324a2e12d87d7373ed038711902f88a97b3` | [Tx ↗](https://sepolia.etherscan.io/tx/0x8a1eb5d622ed4e1ce1e192ef88a24324a2e12d87d7373ed038711902f88a97b3) |
| **`rollEncryptedDice(#1)`** | `0xff99de00a33e7b9c569877c44fb6275e5229320cb03483cb72958ab6cf4695aa` | [Tx ↗](https://sepolia.etherscan.io/tx/0xff99de00a33e7b9c569877c44fb6275e5229320cb03483cb72958ab6cf4695aa) |
| **`openConfidentialMysteryBox(#1)`** | `0x57c6f02f824cbe3e6f9888c391f45e9398b530412571f0779a23574a54c46a0b` | [Tx ↗](https://sepolia.etherscan.io/tx/0x57c6f02f824cbe3e6f9888c391f45e9398b530412571f0779a23574a54c46a0b) |
| **`drawMysteryVaultCard(#1)`** | `0x46569a4488bdea6e31cd76c545c5c467e81f3ac455c487dfb55e42072a21c2d8` | [Tx ↗](https://sepolia.etherscan.io/tx/0x46569a4488bdea6e31cd76c545c5c467e81f3ac455c487dfb55e42072a21c2d8) |

---

## 3. Contract API & FHE Operation Map

### `ConfidentialDodToken.sol` (ERC-7984 `cDOD`)

| Function | Access | FHE / ACL Operations | Behavior |
|---|---|---|---|
| `faucetMint()` | Public (5 min cooldown) | `FHE.asEuint64(15000)`, `ERC7984._mint` | Mints `15,000` encrypted `cDOD` to caller for Sepolia testing. |
| `setArena(address newArena)` | `onlyOwner` | — | Binds `DodMonoConfidentialArena` as authorized match controller. |
| `mintMatchBankroll(address player, uint64 amount)` | `onlyArena` | `ERC7984._mint`, `FHE.allowTransient` | Mints starting bankroll, START salary (`+2,000`), card rewards, and mission bonuses (`+3,000`). |
| `mintEncryptedReward(address player, euint64 encryptedAmount)` | `onlyArena` | `FHE.isAllowed`, `ERC7984._mint`, `FHE.allowTransient` | Obliviously mints an already-encrypted reward (e.g., private Mystery Box prize) directly into `player`'s ERC-7984 balance without revealing the payout. |
| `clampAffordableBid(address bidder, euint64 encryptedBid, uint64 reservePrice)` | `onlyArena` | `FHE.isAllowed`, `FHE.le`, `FHE.ge`, `FHE.and`, `FHE.select`, `FHE.allowTransient` | **Anti-revert-oracle gate**: returns `encryptedBid` if `bid <= balance && bid >= reservePrice`, else `enc(0)`. Arena never gains permanent ACL to user balance. |
| `arenaSettleEncrypted(address from, address to, euint64 encryptedAmount)` | `onlyArena` + ERC-7984 `isOperator` | `FHE.isAllowed`, `ERC7984._transfer`, `FHE.allowTransient` | Oblivious encrypted player-to-player transfer (e.g., Shadow Trap bounty). |
| `arenaBurnClearAmount(address from, uint64 clearAmount)` | `onlyArena` + ERC-7984 `isOperator` | `FHE.asEuint64`, `ERC7984._burn` | Debits KMS-verified Vickrey clearing price to the Monopoly Bank. |

### `DodMonoConfidentialArena.sol`

| Module | Functions | Core FHE Primitives |
|---|---|---|
| **Match & Secret Missions** | `createMatch`, `joinMatch`, `startMatch`, `requestMissionReveal`, `settleMissionReveal` | `FHE.randEuint8()`, `FHE.rem(..., 4)`, `FHE.allowThis`, `FHE.allow(mission, player)`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Verifiable Encrypted Dice** | `rollEncryptedDice`, `settleDiceRoll` | `FHE.randEuint8()`, `FHE.rem(..., 6)`, `FHE.add(..., 1)`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Sealed-Bid Vickrey Auctions** | `openSealedAuction`, `submitSealedBid`, `finalizeSealedAuction`, `settleSealedAuction` | `FHE.fromExternal`, `FHE.allowTransient`, `FHE.gt`, `FHE.and`, `FHE.or`, `FHE.not`, `FHE.select`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Fog-of-War Shadow Traps** | `armEncryptedTrap`, `probeEncryptedTrap`, `settleTrapProbe` | `FHE.fromExternal`, `FHE.ge`, `FHE.le`, `FHE.lt`, `FHE.gt`, `FHE.eq`, `FHE.and`, `FHE.not`, `FHE.select`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Private Mystery Vault Cards** | `drawMysteryVaultCard`, `requestMysteryCardReveal`, `claimMysteryVaultCard` | `FHE.randEuint8()`, `FHE.rem(..., 8)`, `FHE.allow(card, msg.sender)`, `FHE.makePubliclyDecryptable`, `FHE.checkSignatures` |
| **Provable-Odds Private Mystery Box** | `openConfidentialMysteryBox`, `getMysteryBoxHandles` | `FHE.randEuint8()`, `FHE.rem(..., 100)`, `FHE.lt`, `FHE.and`, `FHE.not`, `FHE.select`, `FHE.allow(tier/payout, msg.sender)`, `FHE.allowTransient` -> `mintEncryptedReward` |

---

## 4. Contract Interaction Topology

```mermaid
flowchart LR
    Player["Player EOA / Wallet"]
    Token["ConfidentialDodToken (ERC-7984)"]
    Arena["DodMonoConfidentialArena"]
    KMS["Zama KMS / Relayer"]

    Player -->|"1. setOperator(Arena, until)"| Token
    Player -->|"2. createEncryptedInput() -> submitSealedBid / armEncryptedTrap"| Arena
    Arena -->|"3. FHE.allowTransient(bid) -> clampAffordableBid()"| Token
    Token -->|"4. FHE.allowTransient(validBid)"| Arena
    Arena -->|"5. FHE.makePubliclyDecryptable(outputHandles)"| KMS
    KMS -->|"6. publicDecrypt -> cleartexts + decryptionProof"| Player
    Player -->|"7. settle*(cleartexts, decryptionProof) -> FHE.checkSignatures()"| Arena
    Arena -->|"8. arenaBurnClearAmount / arenaSettleEncrypted"| Token
```

---

## 5. Automated Hardhat FHEVM Test Suite (`15 / 15` Passing)

Run the full FHEVM test suite locally (powered by `@fhevm/hardhat-plugin` mock coprocessor):

```bash
npm run contracts:compile
npm run contracts:test
```

| Test Suite | Verified Invariant |
|---|---|
| `ConfidentialDodToken.test.ts` (5 tests) | ERC-7984 metadata (`cDOD`, `0` decimals); `faucetMint` `15,000` cDOD + owner `userDecrypt` + rival `ACL_DENIED`; cooldown enforcement; encrypted `confidentialTransfer` via `createEncryptedInput`; `onlyOwner` / `onlyArena` access control. |
| `DodMonoConfidentialArena.test.ts` (10 tests) | Match setup with ERC-7984 bankrolls & owner-only Secret Missions; `FHE.randEuint8` dice + KMS `checkSignatures` + forged proof revert; 3-player Sealed-Bid Vickrey auction (`$5,000` vs `$3,200` vs `$50,000` bluff clamp -> Alice wins at `$3,200`, losing/max bids permanently private); Fog-of-War trap miss secrecy + hit oblivious `$1,200` transfer; Private Mystery Vault cards + mission reveal; single-bidder Vickrey clears at `reservePrice`; all-bluff zero-winner auction + `fhevm.computeTransactionHCU()` budget verification; anti-replay & self-probe guards; Provable 5%/15%/30%/50% Mystery Box odds with strictly private ERC-7984 payout (rival ACL denied & publicDecrypt blocked); **complete 1-wallet solo Sepolia round via `startSoloMatch()`**. |

---

## 6. Deploying & Verifying End-to-End on Ethereum Sepolia Testnet

1. Obtain free Sepolia ETH from a testnet faucet (e.g., Google Cloud Web3 / Alchemy / Chainlink Sepolia Faucet).
2. Configure `.env` at the repository root:
   ```env
   SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
   DEPLOYER_PRIVATE_KEY=0xYOUR_SEPOLIA_TESTNET_PRIVATE_KEY
   ```
3. Run the automated deployment & live round verification scripts:
   ```bash
   npm run contracts:deploy:sepolia
   npm run contracts:verify:sepolia
   ```
4. What `deploySepolia.ts` does automatically:
   - Deploys `ConfidentialDodToken` (ERC-7984)
   - Deploys `DodMonoConfidentialArena` linked to `ConfidentialDodToken`
   - Calls `dodToken.setArena(arenaAddress)`
   - Writes deployed addresses directly into [`packages/fhe/src/deployments.sepolia.json`](../packages/fhe/src/deployments.sepolia.json)
   - Prints direct `https://sepolia.etherscan.io/address/...` links for verification & Zama submission!
5. Rebuild & redeploy the frontend (`npm run build`), or paste the deployed Sepolia addresses directly into **FHE Lab -> Tab 3 (ERC-7984 cDOD & Sepolia Bridge)** inside the live app.
