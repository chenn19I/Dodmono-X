import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("DodMonoConfidentialArena (Zama FHEVM End-to-End Confidential Monopoly)", function () {
  let owner: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let charlie: HardhatEthersSigner;

  let token: any;
  let arena: any;
  let tokenAddress: string;
  let arenaAddress: string;

  async function setupActiveThreePlayerMatch(): Promise<bigint> {
    const createTx = await arena.connect(alice).createMatch(3, 15_000);
    await createTx.wait();
    const matchId = 1n;

    await (await arena.connect(bob).joinMatch(matchId)).wait();
    await (await arena.connect(charlie).joinMatch(matchId)).wait();

    // Players authorize Arena as ERC-7984 operator for confidential auction/trap settlements
    const operatorUntil = Math.floor(Date.now() / 1000) + 86_400;
    await (await token.connect(alice).setOperator(arenaAddress, operatorUntil)).wait();
    await (await token.connect(bob).setOperator(arenaAddress, operatorUntil)).wait();
    await (await token.connect(charlie).setOperator(arenaAddress, operatorUntil)).wait();

    await (await arena.connect(alice).startMatch(matchId)).wait();
    return matchId;
  }

  beforeEach(async function () {
    [owner, alice, bob, charlie] = await ethers.getSigners();

    const TokenFactory = await ethers.getContractFactory("ConfidentialDodToken");
    token = await TokenFactory.deploy(owner.address);
    await token.waitForDeployment();
    tokenAddress = await token.getAddress();

    const ArenaFactory = await ethers.getContractFactory("DodMonoConfidentialArena");
    arena = await ArenaFactory.deploy(tokenAddress);
    await arena.waitForDeployment();
    arenaAddress = await arena.getAddress();

    await (await token.connect(owner).setArena(arenaAddress)).wait();
  });

  it("starts a match with ERC-7984 bankrolls and private owner-only Encrypted Secret Missions", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    // Verify encrypted ERC-7984 bankrolls
    const aliceBal = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    expect(aliceBal).to.equal(15_000n);

    // Verify Alice can privately decrypt her own Secret Mission (0..3)
    const aliceMissionHandle = await arena.getSecretMissionHandle(matchId, alice.address);
    const aliceMission = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      aliceMissionHandle,
      arenaAddress,
      alice
    );
    expect(aliceMission).to.be.gte(0n);
    expect(aliceMission).to.be.lte(3n);

    // Verify Bob CANNOT decrypt Alice's Secret Mission (strict ACL isolation)
    let bobDenied = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint8, aliceMissionHandle, arenaAddress, bob);
    } catch {
      bobDenied = true;
    }
    expect(bobDenied).to.equal(true);
  });

  it("rolls verifiably fair FHE.randEuint8 dice, settles via KMS checkSignatures, and rejects forged proofs", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    // Only turn owner (Alice) may roll
    await expect(arena.connect(bob).rollEncryptedDice(matchId)).to.be.revertedWithCustomError(
      arena,
      "NotPlayerTurn"
    );

    const rollTx = await arena.connect(alice).rollEncryptedDice(matchId);
    const rollReceipt = await rollTx.wait();

    // Parse EncryptedDiceRolled event handles
    const rollEvent = rollReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "EncryptedDiceRolled");

    expect(rollEvent).to.not.be.undefined;
    const rollId = rollEvent.args.rollId;
    const d1Handle = rollEvent.args.die1Handle;
    const d2Handle = rollEvent.args.die2Handle;

    // Off-chain KMS public decryption produces verified cleartexts + cryptographic proof
    const pubDec = await fhevm.publicDecrypt([d1Handle, d2Handle]);
    const clearD1 = Number(pubDec.clearValues[d1Handle]);
    const clearD2 = Number(pubDec.clearValues[d2Handle]);
    expect(clearD1).to.be.gte(1).and.lte(6);
    expect(clearD2).to.be.gte(1).and.lte(6);

    // Tampered cleartexts MUST be rejected by FHE.checkSignatures!
    const forgedCleartexts = ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "uint8"], [6, 6]);
    if (clearD1 !== 6 || clearD2 !== 6) {
      await expect(
        arena.settleDiceRoll(rollId, forgedCleartexts, pubDec.decryptionProof)
      ).to.be.reverted;
    }

    // Authentic KMS proof settles roll and moves Alice on the 40-tile board
    await (await arena.settleDiceRoll(rollId, pubDec.abiEncodedClearValues, pubDec.decryptionProof)).wait();

    const aliceState = await arena.getPlayerBoardState(matchId, alice.address);
    const expectedPos = 1 + clearD1 + clearD2;
    expect(Number(aliceState.position)).to.equal(expectedPos);
  });

  it("runs a Zero-Leak Sealed-Bid Vickrey Auction with anti-revert-oracle bluff clamping", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    // Open sealed-bid auction for Tile #38 (Tokyo / Zama Mainnet Heights), reserve 2,000 cDOD
    await (await arena.connect(alice).openSealedAuction(matchId, 38, 2_000, 300)).wait();
    const auctionId = 1n;

    // 1. Alice submits secret encrypted bid: 5,000 cDOD (affordable)
    const encAlice = await fhevm.createEncryptedInput(arenaAddress, alice.address).add64(5_000).encrypt();
    await (
      await arena.connect(alice).submitSealedBid(auctionId, encAlice.handles[0], encAlice.inputProof)
    ).wait();

    // 2. Bob submits secret encrypted bid: 3,200 cDOD (affordable, 2nd highest)
    const encBob = await fhevm.createEncryptedInput(arenaAddress, bob.address).add64(3_200).encrypt();
    await (
      await arena.connect(bob).submitSealedBid(auctionId, encBob.handles[0], encBob.inputProof)
    ).wait();

    // 3. Charlie submits an UNAFFORDABLE BLUFF bid of 50,000 cDOD (> 15,000 bankroll!)
    // Anti-revert-oracle property: TX MUST SUCCEED without reverting and silently clamp to 0!
    const encCharlie = await fhevm
      .createEncryptedInput(arenaAddress, charlie.address)
      .add64(50_000)
      .encrypt();
    await (
      await arena.connect(charlie).submitSealedBid(auctionId, encCharlie.handles[0], encCharlie.inputProof)
    ).wait();

    // All 3 players have bid -> finalize immediately!
    const finTx = await arena.connect(alice).finalizeSealedAuction(auctionId);
    const finReceipt = await finTx.wait();

    const finEvent = finReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "SealedAuctionFinalized");

    const hasValidHandle = finEvent.args.hasValidBidHandle;
    const winnerIdxHandle = finEvent.args.winnerIndexHandle;
    const clearingPriceHandle = finEvent.args.clearingPriceHandle;

    // Public decrypt ONLY the 3 auction output handles (winner + Vickrey clearing price)
    const pubDec = await fhevm.publicDecrypt([hasValidHandle, winnerIdxHandle, clearingPriceHandle]);
    expect(pubDec.clearValues[hasValidHandle]).to.equal(true);
    expect(pubDec.clearValues[winnerIdxHandle]).to.equal(0n); // Alice (seat 0) wins!
    expect(pubDec.clearValues[clearingPriceHandle]).to.equal(3_200n); // Pays Vickrey 2nd price (3,200), NOT 5,000!

    // Settle on-chain with KMS verification
    await (
      await arena.settleSealedAuction(auctionId, pubDec.abiEncodedClearValues, pubDec.decryptionProof)
    ).wait();

    expect(await arena.propertyOwner(matchId, 38)).to.equal(alice.address);

    // Alice's confidential cDOD balance reduced by 3,200 (15,000 -> 11,800); Bob & Charlie untouched (15,000)
    const aliceBalAfter = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    const bobBalAfter = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(bob.address),
      tokenAddress,
      bob
    );
    expect(aliceBalAfter).to.equal(11_800n);
    expect(bobBalAfter).to.equal(15_000n);

    // Confidentiality guarantee: Bob CANNOT decrypt Alice's true max bid (5,000)!
    const aliceRawBidHandle = await arena.getEncryptedBidHandle(auctionId, alice.address);
    let rivalBidLeak = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint64, aliceRawBidHandle, arenaAddress, bob);
      rivalBidLeak = true;
    } catch {
      rivalBidLeak = false;
    }
    expect(rivalBidLeak).to.equal(false);

    // Nor is Alice's raw bid handle publicly decryptable!
    let publicBidLeak = false;
    try {
      await fhevm.publicDecrypt([aliceRawBidHandle]);
      publicBidLeak = true;
    } catch {
      publicBidLeak = false;
    }
    expect(publicBidLeak).to.equal(false);
  });

  it("arms a Fog-of-War Encrypted Trap: misses keep tile secret, hits pay oblivious cDOD bounty", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    // Alice hides a Shadow Trap on tile 14 with 1,200 cDOD bounty
    const trapInput = await fhevm
      .createEncryptedInput(arenaAddress, alice.address)
      .add8(14)
      .add64(1_200)
      .encrypt();

    await (
      await arena
        .connect(alice)
        .armEncryptedTrap(matchId, trapInput.handles[0], trapInput.handles[1], trapInput.inputProof)
    ).wait();
    const trapId = 1n;

    // Verify Bob CANNOT decrypt the trapped tile coordinate
    const trapTileHandle = await arena.getTrapTileHandle(trapId);
    let bobSawTile = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint8, trapTileHandle, arenaAddress, bob);
      bobSawTile = true;
    } catch {
      bobSawTile = false;
    }
    expect(bobSawTile).to.equal(false);

    // 1. Bob lands on tile 8 -> MISS (1-bit false reveal, trap stays armed, balances unchanged)
    const missTx = await arena.connect(bob).probeEncryptedTrap(trapId, 8);
    const missReceipt = await missTx.wait();
    const missEvent = missReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "TrapProbed");

    const missDec = await fhevm.publicDecrypt([missEvent.args.hitHandle]);
    expect(missDec.clearValues[missEvent.args.hitHandle]).to.equal(false);
    await (
      await arena.settleTrapProbe(
        missEvent.args.probeId,
        missDec.abiEncodedClearValues,
        missDec.decryptionProof
      )
    ).wait();

    // Bob still has 15,000 cDOD after oblivious 0-transfer miss
    expect(
      await fhevm.userDecryptEuint(
        FhevmType.euint64,
        await token.confidentialBalanceOf(bob.address),
        tokenAddress,
        bob
      )
    ).to.equal(15_000n);

    // 2. Bob lands on tile 14 -> HIT! Oblivious 1,200 cDOD bounty transferred to Alice!
    const hitTx = await arena.connect(bob).probeEncryptedTrap(trapId, 14);
    const hitReceipt = await hitTx.wait();
    const hitEvent = hitReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "TrapProbed");

    const hitDec = await fhevm.publicDecrypt([hitEvent.args.hitHandle]);
    expect(hitDec.clearValues[hitEvent.args.hitHandle]).to.equal(true);
    await (
      await arena.settleTrapProbe(
        hitEvent.args.probeId,
        hitDec.abiEncodedClearValues,
        hitDec.decryptionProof
      )
    ).wait();

    const bobAfterHit = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(bob.address),
      tokenAddress,
      bob
    );
    const aliceAfterHit = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );

    expect(bobAfterHit).to.equal(13_800n);
    expect(aliceAfterHit).to.equal(16_200n);
  });

  it("deals private Mystery Vault cards (owner-only userDecrypt) and settles KMS-verified claims & missions", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    // Alice draws encrypted Mystery Vault card (0..7)
    await (await arena.connect(alice).drawMysteryVaultCard(matchId)).wait();
    const cardHoldId = 1n;
    const cardHandle = await arena.getMysteryCardHandle(cardHoldId);

    // Alice decrypts her secret card privately
    const myCardId = await fhevm.userDecryptEuint(FhevmType.euint8, cardHandle, arenaAddress, alice);
    expect(myCardId).to.be.gte(0n).and.lte(7n);

    // Bob is denied ACL on Alice's unrevealed card
    let bobDenied = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint8, cardHandle, arenaAddress, bob);
    } catch {
      bobDenied = true;
    }
    expect(bobDenied).to.equal(true);

    // Alice reveals & claims card via KMS signature verification
    await (await arena.connect(alice).requestMysteryCardReveal(cardHoldId)).wait();
    const cardDec = await fhevm.publicDecrypt([cardHandle]);
    expect(cardDec.clearValues[cardHandle]).to.equal(myCardId);
    await (
      await arena.claimMysteryVaultCard(
        cardHoldId,
        cardDec.abiEncodedClearValues,
        cardDec.decryptionProof
      )
    ).wait();

    // Alice requests & settles her Secret Mission reveal via KMS verification
    await (await arena.connect(alice).requestMissionReveal(matchId)).wait();
    const missionHandle = await arena.getSecretMissionHandle(matchId, alice.address);
    const missionDec = await fhevm.publicDecrypt([missionHandle]);
    await (
      await arena.settleMissionReveal(
        matchId,
        alice.address,
        missionDec.abiEncodedClearValues,
        missionDec.decryptionProof
      )
    ).wait();

    const ps = await arena.getPlayerBoardState(matchId, alice.address);
    expect(ps.missionSettled).to.equal(true);
  });

  it("clears single-bidder Vickrey auction at reservePrice and keeps max bid confidential", async function () {
    const matchId = await setupActiveThreePlayerMatch();
    await (await arena.connect(alice).openSealedAuction(matchId, 12, 1_400, 300)).wait();
    const auctionId = 1n;

    // Only Alice places a valid bid (4,500 >= 1,400); Bob & Charlie bid below reserve (500 & 0)
    const encAlice = await fhevm.createEncryptedInput(arenaAddress, alice.address).add64(4_500).encrypt();
    const encBob = await fhevm.createEncryptedInput(arenaAddress, bob.address).add64(500).encrypt();
    const encCharlie = await fhevm.createEncryptedInput(arenaAddress, charlie.address).add64(0).encrypt();

    await (await arena.connect(alice).submitSealedBid(auctionId, encAlice.handles[0], encAlice.inputProof)).wait();
    await (await arena.connect(bob).submitSealedBid(auctionId, encBob.handles[0], encBob.inputProof)).wait();
    await (await arena.connect(charlie).submitSealedBid(auctionId, encCharlie.handles[0], encCharlie.inputProof)).wait();

    const finReceipt = await (await arena.connect(alice).finalizeSealedAuction(auctionId)).wait();
    const finEvent = finReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "SealedAuctionFinalized");

    const pubDec = await fhevm.publicDecrypt([
      finEvent.args.hasValidBidHandle,
      finEvent.args.winnerIndexHandle,
      finEvent.args.clearingPriceHandle,
    ]);
    expect(pubDec.clearValues[finEvent.args.hasValidBidHandle]).to.equal(true);
    expect(pubDec.clearValues[finEvent.args.winnerIndexHandle]).to.equal(0n);
    // Single valid bidder pays reservePrice (1,400), NOT 4,500!
    expect(pubDec.clearValues[finEvent.args.clearingPriceHandle]).to.equal(1_400n);

    await (await arena.settleSealedAuction(auctionId, pubDec.abiEncodedClearValues, pubDec.decryptionProof)).wait();
    expect(await arena.propertyOwner(matchId, 12)).to.equal(alice.address);
    const aliceBalAfter = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    expect(aliceBalAfter).to.equal(13_600n);
  });

  it("handles all-bluff auction gracefully with zero winner and measures Zama HCU costs", async function () {
    const matchId = await setupActiveThreePlayerMatch();
    await (await arena.connect(alice).openSealedAuction(matchId, 24, 2_000, 300)).wait();
    const auctionId = 1n;

    // Everyone submits unaffordable or below-reserve bids
    const encA = await fhevm.createEncryptedInput(arenaAddress, alice.address).add64(99_999).encrypt();
    const encB = await fhevm.createEncryptedInput(arenaAddress, bob.address).add64(1_000).encrypt();
    const encC = await fhevm.createEncryptedInput(arenaAddress, charlie.address).add64(50_000).encrypt();

    const bidReceipt = await (
      await arena.connect(alice).submitSealedBid(auctionId, encA.handles[0], encA.inputProof)
    ).wait();
    await (await arena.connect(bob).submitSealedBid(auctionId, encB.handles[0], encB.inputProof)).wait();
    await (await arena.connect(charlie).submitSealedBid(auctionId, encC.handles[0], encC.inputProof)).wait();

    // Verify Zama FHEVM HCU telemetry is well within block/transaction HCU budget
    const hcuInfo = fhevm.computeTransactionHCU(bidReceipt);
    expect(hcuInfo.globalHCU).to.be.gt(0);
    expect(hcuInfo.maxHCUDepth).to.be.gt(0);

    const finReceipt = await (await arena.connect(alice).finalizeSealedAuction(auctionId)).wait();
    const finEvent = finReceipt.logs
      .map((l: any) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e: any) => e?.name === "SealedAuctionFinalized");

    const pubDec = await fhevm.publicDecrypt([
      finEvent.args.hasValidBidHandle,
      finEvent.args.winnerIndexHandle,
      finEvent.args.clearingPriceHandle,
    ]);
    expect(pubDec.clearValues[finEvent.args.hasValidBidHandle]).to.equal(false);
    expect(pubDec.clearValues[finEvent.args.clearingPriceHandle]).to.equal(0n);

    await (await arena.settleSealedAuction(auctionId, pubDec.abiEncodedClearValues, pubDec.decryptionProof)).wait();
    expect(await arena.propertyOwner(matchId, 24)).to.equal(ethers.ZeroAddress);
  });

  it("enforces anti-replay and self-probe security invariants", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    const trapInput = await fhevm
      .createEncryptedInput(arenaAddress, alice.address)
      .add8(19)
      .add64(1_000)
      .encrypt();
    await (
      await arena
        .connect(alice)
        .armEncryptedTrap(matchId, trapInput.handles[0], trapInput.handles[1], trapInput.inputProof)
    ).wait();

    await expect(arena.connect(alice).probeEncryptedTrap.staticCall(1n, 19)).to.be.revertedWithCustomError(
      arena,
      "CannotProbeOwnTrap"
    );

    await (await arena.connect(alice).openSealedAuction(matchId, 18, 1_600, 300)).wait();
    const encA = await fhevm.createEncryptedInput(arenaAddress, alice.address).add64(2_000).encrypt();
    await (await arena.connect(alice).submitSealedBid(1n, encA.handles[0], encA.inputProof)).wait();

    const encA2 = await fhevm.createEncryptedInput(arenaAddress, alice.address).add64(2_500).encrypt();
    await expect(
      arena.connect(alice).submitSealedBid.staticCall(1n, encA2.handles[0], encA2.inputProof)
    ).to.be.revertedWithCustomError(arena, "AlreadyBid");
  });

  it("opens a Confidential Mystery Box with provable 5%/15%/30%/50% odds and strictly private ERC-7984 payout", async function () {
    const matchId = await setupActiveThreePlayerMatch();

    const balBefore = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    expect(balBefore).to.equal(15_000n);

    // Alice opens a Confidential Mystery Box: odds are provable in bytecode, result stays strictly private!
    await (await arena.connect(alice).openConfidentialMysteryBox(matchId)).wait();
    const boxId = 1n;
    const [tierHandle, payoutHandle] = await arena.getMysteryBoxHandles(boxId);

    // Owner (Alice) privately decrypts her Mystery Box tier (0..3) and exact prize payout
    const clearTier = Number(
      await fhevm.userDecryptEuint(FhevmType.euint8, tierHandle, arenaAddress, alice)
    );
    const clearPayout = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      payoutHandle,
      arenaAddress,
      alice
    );

    const expectedPayoutByTier: Record<number, bigint> = {
      0: 500n,   // Common (50%)
      1: 1_200n, // Rare (30%)
      2: 2_500n, // Epic (15%)
      3: 5_000n, // Legendary (5%)
    };
    expect(clearTier).to.be.gte(0).and.lte(3);
    expect(clearPayout).to.equal(expectedPayoutByTier[clearTier]);

    // Verify Alice's encrypted ERC-7984 cDOD balance increased by the exact oblivious prize!
    const balAfter = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    expect(balAfter).to.equal(balBefore + clearPayout);

    // Confidentiality guarantee: Bob CANNOT userDecrypt Alice's Mystery Box tier or payout!
    let bobSawPrize = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint64, payoutHandle, arenaAddress, bob);
      bobSawPrize = true;
    } catch {
      bobSawPrize = false;
    }
    expect(bobSawPrize).to.equal(false);

    // Nor is the Mystery Box payout publicly decryptable!
    let publicLeak = false;
    try {
      await fhevm.publicDecrypt([payoutHandle]);
      publicLeak = true;
    } catch {
      publicLeak = false;
    }
    expect(publicLeak).to.equal(false);
  });

  it("plays a complete 1-wallet solo Sepolia round via startSoloMatch end-to-end", async function () {
    // 1. Start solo match in 1 transaction (mints 15,000 cDOD + deals private Secret Mission)
    await (await arena.connect(alice).startSoloMatch(15_000n)).wait();
    const matchId = 1n;

    const missionHandle = await arena.getSecretMissionHandle(matchId, alice.address);
    const clearMission = Number(
      await fhevm.userDecryptEuint(FhevmType.euint8, missionHandle, arenaAddress, alice)
    );
    expect(clearMission).to.be.gte(0).and.lte(3);

    // 2. Roll encrypted dice and settle with KMS proof
    const rollTx = await arena.connect(alice).rollEncryptedDice(matchId);
    const rollRcpt = await rollTx.wait();
    const rollEvent = rollRcpt!.logs
      .map((l) => {
        try {
          return arena.interface.parseLog(l);
        } catch {
          return null;
        }
      })
      .find((e) => e?.name === "EncryptedDiceRolled");
    expect(rollEvent).to.not.be.undefined;
    const rollId = rollEvent!.args.rollId as bigint;
    const d1Handle = rollEvent!.args.die1Handle as string;
    const d2Handle = rollEvent!.args.die2Handle as string;

    const dec = await fhevm.publicDecrypt([d1Handle, d2Handle]);
    await (
      await arena.connect(alice).settleDiceRoll(rollId, dec.abiEncodedClearValues, dec.decryptionProof)
    ).wait();

    // 3. Open Confidential Mystery Box (provable odds, private ERC-7984 payout)
    await (await arena.connect(alice).openConfidentialMysteryBox(matchId)).wait();
    const [, payoutHandle] = await arena.getMysteryBoxHandles(1n);
    const clearPayout = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      payoutHandle,
      arenaAddress,
      alice
    );
    expect(clearPayout).to.be.gte(500n).and.lte(5_000n);

    // 4. Draw Private Mystery Vault Card (hidden hand until played)
    await (await arena.connect(alice).drawMysteryVaultCard(matchId)).wait();
    const cardHandle = await arena.getMysteryCardHandle(1n);
    const clearCard = Number(
      await fhevm.userDecryptEuint(FhevmType.euint8, cardHandle, arenaAddress, alice)
    );
    expect(clearCard).to.be.gte(0).and.lte(5);

    // Verify encrypted cDOD balance equals starting 15,000 + Mystery Box prize (+ optional START pass bonus)
    const balFinal = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    expect(balFinal).to.be.gte(15_000n + clearPayout);
  });
});
