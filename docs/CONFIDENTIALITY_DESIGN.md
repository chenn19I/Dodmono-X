# Confidentiality Design & Threat Model — DodMono X

> Designed specifically for **Zama Developer Program Mainnet Season 5: Confidential Gaming** — proving how Fully Homomorphic Encryption unlocks Monopoly strategy mechanics that are **mathematically impossible** on transparent public blockchains.

---

## 1. Public vs. Encrypted State Matrix

Every piece of game state in **DodMono X** is classified strictly by **minimum necessary visibility**:

| State Element | Solidity Type | Visibility | ACL Principals (`FHE.allow`) | When Revealed? | Why Confidentiality Matters |
|---|---|---|---|---|---|
| **Player `cDOD` Bankroll** | `euint64` (`ERC7984`) | **Encrypted** | `ConfidentialDodToken`, `owner` *(NOT even Arena!)* | Only to owner via EIP-712 `userDecrypt` | Stops rivals from calculating bankruptcy thresholds or extorting cash-poor players in trades & auctions |
| **Individual Auction Bids** | `euint64` | **Encrypted Forever** | `Arena`, `bidder` *(transient to `cDOD` during clamp)* | **NEVER** publicly decrypted | Prevents bid sniping during auctions AND preserves private property valuations after settlement |
| **Auction Highest Bid** | `euint64` | **Encrypted Forever** | `Arena` only | **NEVER** publicly decrypted | Even the winner's maximum willingness-to-pay stays private in a Vickrey 2nd-price auction! |
| **Auction Winner & Clearing Price** | `euint8`, `euint64`, `ebool` | **Encrypted -> Public on Close** | `Arena` -> `makePubliclyDecryptable` | After close/all-bid via KMS `FHE.checkSignatures` | Necessary to assign property deed ownership and verify fair settlement |
| **Shadow Trap Tile & Bounty** | `euint8`, `euint64` | **Encrypted** | `Arena`, `trapOwner` | **NEVER on miss**; tile implied only when victim lands & hits | Creates true Fog-of-War on a public blockchain! Misses leak only 1 bit (`isHit == false`) |
| **Trap Probe Result (`isHit`)** | `ebool` | **1-Bit Public Reveal** | `Arena` -> `makePubliclyDecryptable` | Immediately per landing probe via KMS proof | Reveals collision without leaking trap location on misses or bounty size on-chain |
| **Dice Faces (`d1`, `d2`)** | `euint8`, `euint8` | **Encrypted -> Public after Roll** | `Arena` -> `makePubliclyDecryptable` | Immediately after generation via KMS proof | Prevents validators, miners, or hosts from predicting or biasing dice before commitment |
| **Mystery Vault Cards** | `euint8` (`0..7`) | **Encrypted Hand** | `Arena`, `drawer` | Only when owner strategically activates & claims | Restores poker-like hidden hands (hidden rent shield, ambush, tax shelter) |
| **Mystery Box Pulls** | `euint8` tier, `euint64` prize | **Provable Odds, Private Result** | `Arena`, `opener` | **NEVER** publicly decrypted (owner-only `userDecrypt`) | Publicly verifiable 5%/15%/30%/50% odds in bytecode while prize & ERC-7984 mint remain strictly confidential |
| **Secret Victory Missions** | `euint8` (`0..3`) | **Encrypted Objective** | `Arena`, `player` | Only when player claims mission victory | Turns property trades and auctions into psychological mind games |
| **Board Position & Deed Owner** | `uint8`, `address` | **Public** | N/A (Plaintext) | Always public | Required for 3D board rendering, movement animation, and rent triggering |

---

## 2. Core FHE Protocol Sequences

### 2.1 Zero-Leak Sealed-Bid Vickrey (2nd-Price) Auction

```mermaid
sequenceDiagram
    autonumber
    actor Alice as Alice ($15K cDOD)
    actor Bob as Bob ($15K cDOD)
    actor Charlie as Charlie (Bluff $50K!)
    participant Arena as DodMonoConfidentialArena
    participant Token as ConfidentialDodToken (ERC-7984)
    participant KMS as Zama KMS / Relayer

    Note over Arena: openSealedAuction(matchId, tile=38, reserve=2000)

    Alice->>Arena: submitSealedBid(enc(5000), zkProof)
    Arena->>Token: FHE.allowTransient(rawBid) + clampAffordableBid(Alice, rawBid, 2000)
    Token-->>Arena: validBid = FHE.select(5000<=15000 && 5000>=2000, 5000, 0) [euint64]
    Note over Arena: Homomorphic Top-2 update: highest=enc(5000), second=enc(0), winner=enc(0)

    Bob->>Arena: submitSealedBid(enc(3200), zkProof)
    Arena->>Token: clampAffordableBid(Bob, enc(3200), 2000)
    Token-->>Arena: validBid = enc(3200)
    Note over Arena: Homomorphic Top-2 update: highest=enc(5000), second=enc(3200), winner=enc(0)

    Charlie->>Arena: submitSealedBid(enc(50000), zkProof)
    Arena->>Token: clampAffordableBid(Charlie, enc(50000), 2000)
    Note right of Token: Anti-Revert-Oracle!<br/>50000 > 15000 does NOT revert!<br/>Silently clamped to enc(0) via FHE.select!
    Token-->>Arena: validBid = enc(0)
    Note over Arena: State unchanged: highest=enc(5000), second=enc(3200), winner=enc(0)

    Alice->>Arena: finalizeSealedAuction(auctionId)
    Note over Arena: clearingPrice = FHE.select(second>0, second, reserve) = enc(3200)<br/>makePubliclyDecryptable(hasValidBid, winnerIndex, clearingPrice)<br/>highestBid & ALL individual bids STAY ENCRYPTED FOREVER!

    Arena-->>KMS: Emit SealedAuctionFinalized(handles[3])
    KMS-->>Alice: publicDecrypt(handles) -> (true, seat=0, price=3200) + KMS Proof

    Alice->>Arena: settleSealedAuction(cleartexts, decryptionProof)
    Arena->>Arena: FHE.checkSignatures(handles, cleartexts, decryptionProof) ✓
    Arena->>Token: arenaBurnClearAmount(Alice, 3200) [ERC-7984 encrypted debit]
    Note over Arena: Tile #38 assigned to Alice! Alice pays $3,200 (2nd price),<br/>saving $1,800 while her $5,000 max bid NEVER leaks!
```

---

### 2.2 Fog-of-War Encrypted Shadow Traps (1-Bit Probe + Oblivious Bounty)

```mermaid
sequenceDiagram
    autonumber
    actor Alice as Alice (Trap Owner)
    actor Bob as Bob (Rival Moving)
    participant Arena as DodMonoConfidentialArena
    participant Token as ConfidentialDodToken (ERC-7984)
    participant KMS as Zama KMS

    Alice->>Arena: armEncryptedTrap(matchId, encTile=14, encBounty=1200, zkProof)
    Note over Arena: Clamps tile in [1..40] & bounty in [500..2500] homomorphically.<br/>ACL: ONLY Arena + Alice! Bob CANNOT decrypt tile #14!

    Bob->>Arena: probeEncryptedTrap(trapId, landedTile=8) [MISS]
    Note over Arena: isHit = FHE.and(armed, FHE.eq(enc(14), 8)) -> enc(false)<br/>payout = FHE.select(isHit, enc(1200), enc(0)) -> enc(0)<br/>makePubliclyDecryptable(isHit) ONLY!
    Arena->>Token: arenaSettleEncrypted(Bob, Alice, enc(0)) [Oblivious transfer!]
    KMS-->>Bob: publicDecrypt(isHit) -> false + proof
    Bob->>Arena: settleTrapProbe(false, proof) -> FHE.checkSignatures() ✓
    Note over Bob: Trap stays ARMED & Tile #14 remains 100% SECRET!

    Bob->>Arena: probeEncryptedTrap(trapId, landedTile=14) [HIT!]
    Note over Arena: isHit = FHE.and(armed, FHE.eq(enc(14), 14)) -> enc(true)<br/>payout = FHE.select(isHit, enc(1200), enc(0)) -> enc(1200)<br/>trap.armed = FHE.and(armed, FHE.not(isHit)) -> enc(false)
    Arena->>Token: arenaSettleEncrypted(Bob, Alice, enc(1200)) [Oblivious ERC-7984 bounty!]
    KMS-->>Bob: publicDecrypt(isHit) -> true + proof
    Bob->>Arena: settleTrapProbe(true, proof) -> FHE.checkSignatures() ✓
    Note over Alice,Bob: Bob (-1,200 cDOD), Alice (+1,200 cDOD), Trap disarmed!
```

---

### 2.3 Verifiably Fair Encrypted Dice & Private Mystery Vault Cards

```mermaid
sequenceDiagram
    autonumber
    actor Player as Active Player
    participant Arena as DodMonoConfidentialArena
    participant KMS as Zama KMS / Relayer

    rect rgba(255, 210, 8, 0.08)
        Note over Player,KMS: Flow A — Verifiably Fair Encrypted Dice (Public Reveal)
        Player->>Arena: rollEncryptedDice(matchId)
        Note over Arena: d1 = FHE.add(FHE.rem(FHE.randEuint8(), 6), 1)<br/>d2 = FHE.add(FHE.rem(FHE.randEuint8(), 6), 1)<br/>FHE.makePubliclyDecryptable(d1, d2)
        KMS-->>Player: publicDecrypt([d1, d2]) -> (d1, d2) + threshold signature proof
        Player->>Arena: settleDiceRoll(rollId, abiEncoded(d1, d2), proof)
        Arena->>Arena: FHE.checkSignatures(handles, cleartexts, proof) ✓
    end

    rect rgba(45, 212, 191, 0.08)
        Note over Player,KMS: Flow B — Private Mystery Vault Card (Owner-Only Hand)
        Player->>Arena: drawMysteryVaultCard(matchId)
        Note over Arena: card = FHE.rem(FHE.randEuint8(), 8)<br/>FHE.allowThis(card) + FHE.allow(card, Player)<br/>NOT publicly decryptable!
        Player->>KMS: EIP-712 Signed userDecrypt(cardHandle)
        KMS-->>Player: Private cleartext cardId (rivals receive ACL_DENIED!)
        Note over Player: Player holds secret card across turns, then reveals strategically:
        Player->>Arena: requestMysteryCardReveal(cardHoldId) -> makePubliclyDecryptable
        KMS-->>Player: publicDecrypt(cardHandle) + proof
        Player->>Arena: claimMysteryVaultCard(cardHoldId, cleartext, proof) -> FHE.checkSignatures() ✓
    end
```

---

## 3. Security Threat Model & Mitigations

| Threat / Attack Vector | How Naive On-Chain Games Fail | **DodMono X Defense (Verified in Hardhat Tests)** |
|---|---|---|
| **Revert-Oracle Balance Probing** | Calling `require(bid <= balance)` reverts when a bid exceeds balance, leaking a player's cash range via binary search! | **`ConfidentialDodToken.clampAffordableBid()`** uses pure branchless `FHE.le` + `FHE.select` to clamp unaffordable/under-reserve bids to `enc(0)` **without reverting**. Proven by `$50,000` bluff test in `DodMonoConfidentialArena.test.ts`. |
| **Over-Privileged Arena ACL** | Granting game contract permanent ACL to player token balances violates least-privilege security. | `DodMonoConfidentialArena` **never** holds permanent ACL on player `cDOD` balances. Solvency checks run inside `ConfidentialDodToken` using ephemeral `FHE.allowTransient`. |
| **Rival Ciphertext Decryption** | Missing or loose ACL permissions let opponents read secret bids, trap coordinates, vault cards, or missions. | Every private ciphertext grants strict `[contract, owner]` ACL only. Hardhat tests explicitly assert rivals fail `userDecrypt` AND `publicDecrypt` on balances, raw bids, traps, cards, and missions. |
| **Forged / Tampered Decryption Proofs** | Accepting off-chain decrypted dice/auction outputs without signature verification allows arbitrary cheating (`[6, 6]` every roll). | Every settlement entrypoint (`settleDiceRoll`, `settleSealedAuction`, `settleTrapProbe`, `claimMysteryVaultCard`, `settleMissionReveal`) enforces **`FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof)`**. Forged cleartext test reverts on-chain. |
| **Trap Bounty Amount Leakage** | Only transferring tokens on a trap hit leaks whether a trap was hit AND reveals the bounty in ERC-20 `Transfer` logs. | `probeEncryptedTrap` ALWAYS executes an **oblivious ERC-7984 transfer** (`enc(bounty)` on hit, `enc(0)` on miss), hiding bounty value completely in ciphertext! |
| **Replay, Double-Bid & Self-Probe Exploits** | Players bidding twice to corrupt running Top-2 state, re-settling dice rolls, or probing own trap for free stats. | Explicit state guards (`AlreadyBid`, `RollAlreadySettled`, `ProbeAlreadySettled`, `CannotProbeOwnTrap`, `ReentrancyGuard`) verified in dedicated security invariant tests. |
| **Multiplayer WebSocket Answer Peeking** | Sending challenge answers (`correctAnswer`, `hiddenRivalBid`) to client browsers in online games. | `redactChallengeForClient` strips `correctAnswer`, `hiddenRivalBid`, `optimalBid`, `validPair`, and `word` server-side before broadcasting state to clients. |
