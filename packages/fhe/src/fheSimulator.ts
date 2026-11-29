import { MYSTERY_BOX_ODDS, MYSTERY_VAULT_CARDS, SECRET_MISSION_CATALOG } from './constants.js';
import type {
  CiphertextHandleInfo,
  ConfidentialBalanceView,
  ConfidentialMysteryBoxPull,
  EncryptedDiceReceipt,
  EncryptedMissionRecord,
  EncryptedTrapState,
  EncryptedVaultCardHold,
  FheCipherType,
  FheExecutionMode,
  FheOpKind,
  FheOperationRecord,
  MysteryBoxTierId,
  SealedAuctionSettlement,
  SealedBidReceipt,
  TrapProbeResult,
} from './types.js';

const TYPE_SUFFIX_BYTE: Record<FheCipherType, string> = {
  ebool: '00',
  euint8: '02',
  euint16: '03',
  euint32: '04',
  euint64: '05',
  eaddress: '07',
};

/** Fast, deterministic 256-bit mixing function for client-side FHE handle & proof generation. */
function deterministicHex32(seed: string, suffixByte = '05'): string {
  const lanes = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    for (let j = 0; j < lanes.length; j++) {
      let x = (lanes[j] ^ ((ch + i * 31 + j * 131) >>> 0)) >>> 0;
      x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
      x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
      lanes[j] = (x ^ (x >>> 16)) >>> 0;
    }
  }
  const body = lanes.map((v) => v.toString(16).padStart(8, '0')).join('');
  return `0x${body.slice(0, 62)}${suffixByte}`;
}

interface InternalCipherEntry {
  info: CiphertextHandleInfo;
  plaintext: number | boolean;
  acl: Set<string>;
}

interface InternalAuction {
  auctionId: number;
  tileId: number;
  tileName: string;
  reservePrice: number;
  bids: Array<{
    bidderId: string;
    bidderName: string;
    rawBidHandle: string;
    validBid: number;
  }>;
  settled: boolean;
  settlement?: SealedAuctionSettlement;
}

interface InternalTrap {
  state: EncryptedTrapState;
  secretTile: number;
  secretBounty: number;
}

/**
 * Deterministic Local Zama FHE Coprocessor Simulator (`LocalFheCoprocessor`).
 *
 * Mirrors the exact state machine, ciphertext handle format, least-privilege ACL table,
 * anti-revert-oracle bid clamping, Vickrey (2nd-price) homomorphic auction solver,
 * Fog-of-War encrypted trap probing, and KMS public decryption proof workflow of
 * `ConfidentialDodToken.sol` (ERC-7984) and `DodMonoConfidentialArena.sol`.
 *
 * Used for zero-wallet 1-click gameplay and automatically upgrades to live Ethereum Sepolia
 * FHEVM transactions when a player connects an EIP-1193 wallet.
 */
export class LocalFheCoprocessor {
  private readonly mode: FheExecutionMode;
  private readonly cipherStore = new Map<string, InternalCipherEntry>();
  private readonly balances = new Map<string, { playerName: string; amount: number; handle: string }>();
  private readonly auctions = new Map<number, InternalAuction>();
  private readonly traps = new Map<number, InternalTrap>();
  private readonly missions = new Map<string, { record: EncryptedMissionRecord; secretMissionId: number }>();
  private readonly vaultCards = new Map<number, { hold: EncryptedVaultCardHold; secretCardId: number }>();
  private readonly mysteryBoxes = new Map<
    number,
    { pull: ConfidentialMysteryBoxPull; secretTier: MysteryBoxTierId; secretPayout: number }
  >();
  private readonly operations: FheOperationRecord[] = [];
  private readonly listeners = new Set<(op: FheOperationRecord) => void>();

  private opSeq = 0;
  private handleSeq = 0;
  private rollSeq = 0;
  private auctionSeq = 0;
  private trapSeq = 0;
  private cardHoldSeq = 0;
  private boxSeq = 0;

  constructor(mode: FheExecutionMode = 'local-coprocessor') {
    this.mode = mode;
  }

  public onOperation(cb: (op: FheOperationRecord) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public getMode(): FheExecutionMode {
    return this.mode;
  }

  public getOperations(): FheOperationRecord[] {
    return [...this.operations];
  }

  public getHandles(): CiphertextHandleInfo[] {
    return [...this.cipherStore.values()].map((e) => ({
      ...e.info,
      acl: [...e.acl],
    }));
  }

  public getActiveTraps(): EncryptedTrapState[] {
    return [...this.traps.values()].map((t) => ({ ...t.state }));
  }

  public getPlayerVaultCards(playerId: string): EncryptedVaultCardHold[] {
    return [...this.vaultCards.values()]
      .filter((v) => v.hold.ownerId === playerId)
      .map((v) => ({ ...v.hold }));
  }

  public getPlayerMysteryBoxes(playerId: string): ConfidentialMysteryBoxPull[] {
    return [...this.mysteryBoxes.values()]
      .filter((b) => b.pull.ownerId === playerId)
      .map((b) => ({ ...b.pull }));
  }

  public getPlayerMission(playerId: string): EncryptedMissionRecord | null {
    const entry = this.missions.get(playerId);
    return entry ? { ...entry.record } : null;
  }

  public reset(): void {
    this.cipherStore.clear();
    this.balances.clear();
    this.auctions.clear();
    this.traps.clear();
    this.missions.clear();
    this.vaultCards.clear();
    this.mysteryBoxes.clear();
    this.operations.length = 0;
    this.opSeq = 0;
    this.handleSeq = 0;
    this.rollSeq = 0;
    this.auctionSeq = 0;
    this.trapSeq = 0;
    this.cardHoldSeq = 0;
    this.boxSeq = 0;
  }

  // =========================================================================
  // ERC-7984 CONFIDENTIAL BANKNOTES (cDOD)
  // =========================================================================

  public syncPlayerBalance(playerId: string, playerName: string, clearBalance: number): ConfidentialBalanceView {
    const safeAmount = Math.max(0, Math.round(clearBalance));
    const existing = this.balances.get(playerId);
    if (existing && existing.amount === safeAmount) {
      return this.buildBalanceView(playerId, existing, false);
    }

    const handle = this.allocateCipher(
      'euint64',
      safeAmount,
      `cDOD.balance(${playerName})`,
      playerId,
      ['ConfidentialDodToken', playerId],
      false,
    );

    const record = { playerName, amount: safeAmount, handle };
    this.balances.set(playerId, record);

    this.recordOp({
      op: existing ? 'ERC7984.confidentialTransferFrom' : 'ERC7984.mint',
      contract: 'ConfidentialDodToken',
      functionName: existing ? '_update(euint64)' : 'mintMatchBankroll(address,uint64)',
      summary: existing
        ? `Encrypted cDOD balance updated for ${playerName} (amount stays private)`
        : `Minted confidential ERC-7984 cDOD bankroll for ${playerName}`,
      ciphertextHandles: [handle],
      aclPrincipals: ['ConfidentialDodToken', playerId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { token: 'cDOD', standard: 'ERC-7984', aclOwnerOnly: true },
    });

    return this.buildBalanceView(playerId, record, false);
  }

  public getBalanceView(playerId: string, requesterId: string): ConfidentialBalanceView | null {
    const record = this.balances.get(playerId);
    if (!record) return null;
    const isOwner = requesterId === playerId;
    return this.buildBalanceView(playerId, record, isOwner);
  }

  /**
   * Simulates EIP-712 `userDecrypt` with strict Zama ACL enforcement.
   * Throws `ACL_DENIED` if `requesterId` does not have `FHE.allow(handle, requesterId)`.
   */
  public userDecrypt(handle: string, requesterId: string): number | boolean {
    const entry = this.cipherStore.get(handle);
    if (!entry) {
      throw new Error(`HANDLE_NOT_FOUND: Unknown ciphertext handle ${handle}`);
    }
    if (!entry.acl.has(requesterId)) {
      throw new Error(
        `ACL_DENIED: Principal "${requesterId}" is not authorized via FHE.allow() to decrypt ${entry.info.label} (${handle.slice(0, 12)}…)`,
      );
    }
    this.recordOp({
      op: 'KMS.userDecrypt',
      contract: 'ZamaKMS',
      functionName: 'userDecrypt(EIP-712)',
      summary: `${requesterId} privately decrypted ${entry.info.label} via EIP-712 ACL signature`,
      ciphertextHandles: [handle],
      aclPrincipals: [...entry.acl],
      publiclyDecryptable: entry.info.publiclyDecryptable,
      kmsVerified: true,
      details: { requester: requesterId, label: entry.info.label },
    });
    return entry.plaintext;
  }

  /**
   * Simulates `publicDecrypt` + `FHE.checkSignatures`: only succeeds on handles explicitly
   * flagged via `FHE.makePubliclyDecryptable()`.
   */
  public publicDecrypt(handle: string): { value: number | boolean; kmsProofHash: string } {
    const entry = this.cipherStore.get(handle);
    if (!entry) {
      throw new Error(`HANDLE_NOT_FOUND: Unknown ciphertext handle ${handle}`);
    }
    if (!entry.info.publiclyDecryptable) {
      throw new Error(
        `NOT_PUBLICLY_DECRYPTABLE: Handle ${handle.slice(0, 12)}… (${entry.info.label}) was never marked via FHE.makePubliclyDecryptable()`,
      );
    }
    const kmsProofHash = deterministicHex32(`kms-proof:${handle}:${String(entry.plaintext)}`, '00');
    this.recordOp({
      op: 'FHE.checkSignatures',
      contract: 'ZamaKMS',
      functionName: 'checkSignatures(handles,cleartexts,proof)',
      summary: `KMS verified public decryption for ${entry.info.label}`,
      ciphertextHandles: [handle],
      aclPrincipals: ['PUBLIC_KMS'],
      publiclyDecryptable: true,
      kmsVerified: true,
      details: { kmsProofHash: `${kmsProofHash.slice(0, 14)}…` },
    });
    return { value: entry.plaintext, kmsProofHash };
  }

  // =========================================================================
  // VERIFIABLY FAIR ENCRYPTED DICE (FHE.randEuint8 + KMS checkSignatures)
  // =========================================================================

  public recordEncryptedDiceRoll(
    playerId: string,
    playerName: string,
    d1: number,
    d2: number,
  ): EncryptedDiceReceipt {
    const rollId = ++this.rollSeq;
    const safeD1 = Math.max(1, Math.min(6, Math.round(d1)));
    const safeD2 = Math.max(1, Math.min(6, Math.round(d2)));

    const d1Handle = this.allocateCipher(
      'euint8',
      safeD1,
      `DiceRoll#${rollId}.die1`,
      playerId,
      ['DodMonoConfidentialArena'],
      true,
    );
    const d2Handle = this.allocateCipher(
      'euint8',
      safeD2,
      `DiceRoll#${rollId}.die2`,
      playerId,
      ['DodMonoConfidentialArena'],
      true,
    );

    const kmsProofHash = deterministicHex32(`dice-kms:${rollId}:${d1Handle}:${d2Handle}:${safeD1}:${safeD2}`, '00');

    this.recordOp({
      op: 'FHE.randEuint8',
      contract: 'DodMonoConfidentialArena',
      functionName: 'rollEncryptedDice + settleDiceRoll',
      summary: `${playerName} rolled FHE.randEuint8() dice -> KMS verified [${safeD1} + ${safeD2} = ${safeD1 + safeD2}]`,
      ciphertextHandles: [d1Handle, d2Handle],
      aclPrincipals: ['DodMonoConfidentialArena', 'PUBLIC_KMS'],
      publiclyDecryptable: true,
      kmsVerified: true,
      details: {
        rollId,
        d1: safeD1,
        d2: safeD2,
        doubles: safeD1 === safeD2,
        kmsProof: `${kmsProofHash.slice(0, 14)}…`,
      },
    });

    return {
      rollId,
      playerId,
      playerName,
      d1Handle,
      d2Handle,
      d1: safeD1,
      d2: safeD2,
      total: safeD1 + safeD2,
      isDoubles: safeD1 === safeD2,
      kmsProofHash,
      timestamp: Date.now(),
    };
  }

  // =========================================================================
  // ZERO-LEAK SEALED-BID VICKREY (2ND-PRICE) PROPERTY AUCTIONS
  // =========================================================================

  public openSealedAuction(tileId: number, tileName: string, reservePrice: number): number {
    const auctionId = ++this.auctionSeq;
    this.auctions.set(auctionId, {
      auctionId,
      tileId,
      tileName,
      reservePrice: Math.max(100, Math.round(reservePrice)),
      bids: [],
      settled: false,
    });

    this.recordOp({
      op: 'FHE.allowThis',
      contract: 'DodMonoConfidentialArena',
      functionName: 'openSealedAuction(matchId,tileId,reserve)',
      summary: `Opened Zero-Leak Sealed-Bid Vickrey auction #${auctionId} for ${tileName} (reserve $${reservePrice.toLocaleString()})`,
      ciphertextHandles: [],
      aclPrincipals: ['DodMonoConfidentialArena'],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { auctionId, tileId, reservePrice },
    });

    return auctionId;
  }

  public submitSealedBid(
    auctionId: number,
    bidderId: string,
    bidderName: string,
    clearBid: number,
    bidderBalance: number,
  ): SealedBidReceipt {
    const auction = this.auctions.get(auctionId);
    if (!auction) throw new Error(`Auction #${auctionId} not found`);
    if (auction.settled) throw new Error(`Auction #${auctionId} already settled`);
    if (auction.bids.some((b) => b.bidderId === bidderId)) {
      throw new Error(`Player ${bidderName} already submitted a sealed bid for Auction #${auctionId}`);
    }

    const sanitizedBid = Math.max(0, Math.round(clearBid));
    const bidHandle = this.allocateCipher(
      'euint64',
      sanitizedBid,
      `Auction#${auctionId}.bid(${bidderName})`,
      bidderId,
      ['DodMonoConfidentialArena', bidderId], // STRICT: rivals NEVER get ACL; NEVER publicly decryptable!
      false,
    );
    const inputProofHash = deterministicHex32(`zk-input-proof:${auctionId}:${bidderId}:${bidHandle}`, '00');

    // Anti-revert-oracle homomorphic solvency + reserve clamp inside ConfidentialDodToken.clampAffordableBid
    const affordable = sanitizedBid <= Math.max(0, Math.round(bidderBalance));
    const meetsReserve = sanitizedBid >= auction.reservePrice;
    const validBid = affordable && meetsReserve ? sanitizedBid : 0;

    auction.bids.push({
      bidderId,
      bidderName,
      rawBidHandle: bidHandle,
      validBid,
    });

    this.recordOp({
      op: 'FHE.select',
      contract: 'DodMonoConfidentialArena',
      functionName: 'submitSealedBid + clampAffordableBid',
      summary: `${bidderName} sealed encrypted bid on ${auction.tileName} (FHE.le + FHE.select anti-revert-oracle)`,
      ciphertextHandles: [bidHandle],
      aclPrincipals: ['DodMonoConfidentialArena', bidderId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: {
        auctionId,
        tileId: auction.tileId,
        inputProof: `${inputProofHash.slice(0, 14)}…`,
        bidLeaked: false,
      },
    });

    return {
      auctionId,
      tileId: auction.tileId,
      tileName: auction.tileName,
      bidderId,
      bidderName,
      bidHandle,
      inputProofHash,
      reservePrice: auction.reservePrice,
      timestamp: Date.now(),
    };
  }

  public finalizeAndSettleAuction(auctionId: number): SealedAuctionSettlement {
    const auction = this.auctions.get(auctionId);
    if (!auction) throw new Error(`Auction #${auctionId} not found`);
    if (auction.settled && auction.settlement) return auction.settlement;

    let highestBid = 0;
    let secondHighestBid = 0;
    let winnerIdx = -1;

    auction.bids.forEach((entry, idx) => {
      if (entry.validBid <= 0) return;
      if (entry.validBid > highestBid) {
        secondHighestBid = highestBid;
        highestBid = entry.validBid;
        winnerIdx = idx;
      } else if (entry.validBid > secondHighestBid) {
        secondHighestBid = entry.validBid;
      }
    });

    const hasWinner = winnerIdx >= 0 && highestBid > 0;
    const clearingPrice = !hasWinner
      ? 0
      : secondHighestBid > 0
        ? secondHighestBid
        : auction.reservePrice;

    const winnerEntry = hasWinner ? auction.bids[winnerIdx] : null;

    const winnerIndexHandle = this.allocateCipher(
      'euint8',
      hasWinner ? winnerIdx : 0,
      `Auction#${auctionId}.winnerIndex`,
      'DodMonoConfidentialArena',
      ['DodMonoConfidentialArena'],
      true,
    );
    const clearingPriceHandle = this.allocateCipher(
      'euint64',
      clearingPrice,
      `Auction#${auctionId}.vickreyClearingPrice`,
      'DodMonoConfidentialArena',
      ['DodMonoConfidentialArena'],
      true,
    );

    const kmsProofHash = deterministicHex32(
      `auction-kms:${auctionId}:${winnerIndexHandle}:${clearingPriceHandle}:${clearingPrice}`,
      '00',
    );

    const settlement: SealedAuctionSettlement = {
      auctionId,
      tileId: auction.tileId,
      tileName: auction.tileName,
      reservePrice: auction.reservePrice,
      bidderCount: auction.bids.length,
      hasWinner,
      winnerId: winnerEntry?.bidderId ?? null,
      winnerName: winnerEntry?.bidderName ?? null,
      clearingPrice,
      winnerIndexHandle,
      clearingPriceHandle,
      kmsProofHash,
      losingBidsEncryptedForever: true,
      timestamp: Date.now(),
    };

    auction.settled = true;
    auction.settlement = settlement;

    this.recordOp({
      op: 'FHE.makePubliclyDecryptable',
      contract: 'DodMonoConfidentialArena',
      functionName: 'finalizeSealedAuction + settleSealedAuction',
      summary: hasWinner
        ? `Vickrey auction #${auctionId} (${auction.tileName}): ${winnerEntry!.bidderName} wins at $${clearingPrice.toLocaleString()} (max & losing bids remain encrypted!)`
        : `Vickrey auction #${auctionId} (${auction.tileName}): no valid bids met reserve/solvency`,
      ciphertextHandles: [winnerIndexHandle, clearingPriceHandle],
      aclPrincipals: ['DodMonoConfidentialArena', 'PUBLIC_KMS'],
      publiclyDecryptable: true,
      kmsVerified: true,
      details: {
        auctionId,
        hasWinner,
        clearingPrice,
        losingBidsHidden: true,
        kmsProof: `${kmsProofHash.slice(0, 14)}…`,
      },
    });

    return settlement;
  }

  // =========================================================================
  // FOG-OF-WAR ENCRYPTED BOARD TRAPS (euint8 HIDDEN TILE + 1-BIT PROBE)
  // =========================================================================

  public armEncryptedTrap(
    ownerId: string,
    ownerName: string,
    tileId: number,
    bounty: number,
  ): EncryptedTrapState {
    const trapId = ++this.trapSeq;
    const clampedTile = tileId >= 1 && tileId <= 40 ? Math.round(tileId) : 2;
    const clampedBounty = Math.max(500, Math.min(2500, Math.round(bounty)));

    const tileHandle = this.allocateCipher(
      'euint8',
      clampedTile,
      `ShadowTrap#${trapId}.tile(${ownerName})`,
      ownerId,
      ['DodMonoConfidentialArena', ownerId], // STRICT: rivals CANNOT see trapped tile!
      false,
    );
    const bountyHandle = this.allocateCipher(
      'euint64',
      clampedBounty,
      `ShadowTrap#${trapId}.bounty(${ownerName})`,
      ownerId,
      ['DodMonoConfidentialArena', ownerId],
      false,
    );

    const state: EncryptedTrapState = {
      trapId,
      ownerId,
      ownerName,
      tileHandle,
      bountyHandle,
      armed: true,
      probeCount: 0,
      createdAt: Date.now(),
    };
    this.traps.set(trapId, { state, secretTile: clampedTile, secretBounty: clampedBounty });

    this.recordOp({
      op: 'FHE.fromExternal',
      contract: 'DodMonoConfidentialArena',
      functionName: 'armEncryptedTrap(euint8,euint64)',
      summary: `${ownerName} armed encrypted Shadow Trap #${trapId} (tile coordinate & bounty hidden via FHE.allow)`,
      ciphertextHandles: [tileHandle, bountyHandle],
      aclPrincipals: ['DodMonoConfidentialArena', ownerId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { trapId, owner: ownerName, tileEncrypted: true },
    });

    return { ...state };
  }

  public probeTrapsAtTile(
    victimId: string,
    victimName: string,
    landedTile: number,
  ): TrapProbeResult[] {
    const results: TrapProbeResult[] = [];

    for (const trap of this.traps.values()) {
      if (!trap.state.armed || trap.state.ownerId === victimId) continue;
      trap.state.probeCount += 1;

      const hit = trap.secretTile === landedTile;
      const hitHandle = this.allocateCipher(
        'ebool',
        hit,
        `Trap#${trap.state.trapId}.probe(tile#${landedTile})`,
        'DodMonoConfidentialArena',
        ['DodMonoConfidentialArena'],
        true, // ONLY 1-bit collision result is revealed!
      );
      const kmsProofHash = deterministicHex32(
        `trap-probe:${trap.state.trapId}:${landedTile}:${hitHandle}:${hit}`,
        '00',
      );

      let bountyPaid = 0;
      if (hit) {
        trap.state.armed = false;
        trap.state.triggeredById = victimId;
        trap.state.triggeredByName = victimName;
        trap.state.revealedTile = trap.secretTile;
        trap.state.revealedBounty = trap.secretBounty;
        bountyPaid = trap.secretBounty;
      }

      this.recordOp({
        op: 'FHE.eq',
        contract: 'DodMonoConfidentialArena',
        functionName: 'probeEncryptedTrap + settleTrapProbe',
        summary: hit
          ? `SHADOW TRAP #${trap.state.trapId} SPRUNG on Tile #${landedTile}! ${victimName} pays $${bountyPaid.toLocaleString()} cDOD to ${trap.state.ownerName}`
          : `Probed Shadow Trap #${trap.state.trapId} on Tile #${landedTile}: 1-bit FHE.eq = false (real tile stays 100% hidden!)`,
        ciphertextHandles: [hitHandle],
        aclPrincipals: ['DodMonoConfidentialArena', 'PUBLIC_KMS'],
        publiclyDecryptable: true,
        kmsVerified: true,
        details: {
          trapId: trap.state.trapId,
          probedTile: landedTile,
          hit,
          tileRemainsSecret: !hit,
        },
      });

      results.push({
        trapId: trap.state.trapId,
        probedTile: landedTile,
        probedById: victimId,
        probedByName: victimName,
        hit,
        hitHandle,
        kmsProofHash,
        bountyPaid,
        tileRemainsSecret: !hit,
      });
    }

    return results;
  }

  // =========================================================================
  // PRIVATE MYSTERY VAULT CARDS & ENCRYPTED SECRET MISSIONS
  // =========================================================================

  public assignSecretMission(playerId: string, playerName: string, missionId: number): EncryptedMissionRecord {
    const safeId = ((missionId % SECRET_MISSION_CATALOG.length) + SECRET_MISSION_CATALOG.length) % SECRET_MISSION_CATALOG.length;
    const handle = this.allocateCipher(
      'euint8',
      safeId,
      `SecretMission(${playerName})`,
      playerId,
      ['DodMonoConfidentialArena', playerId],
      false,
    );

    const record: EncryptedMissionRecord = {
      playerId,
      missionHandle: handle,
      aclOnlyOwner: true,
      revealed: false,
      completed: false,
    };
    this.missions.set(playerId, { record, secretMissionId: safeId });

    this.recordOp({
      op: 'FHE.allow',
      contract: 'DodMonoConfidentialArena',
      functionName: 'startMatch -> SecretMissionAssigned',
      summary: `Dealt encrypted Secret Mission to ${playerName} (ACL restricted to owner only)`,
      ciphertextHandles: [handle],
      aclPrincipals: ['DodMonoConfidentialArena', playerId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { owner: playerName, aclOnlyOwner: true },
    });

    return { ...record };
  }

  public decryptOwnMission(playerId: string): { missionId: number; record: EncryptedMissionRecord } {
    const entry = this.missions.get(playerId);
    if (!entry) throw new Error(`No encrypted mission for ${playerId}`);
    const val = Number(this.userDecrypt(entry.record.missionHandle, playerId));
    entry.record.decryptedMissionId = val;
    return { missionId: val, record: { ...entry.record } };
  }

  public revealAndSettleMission(playerId: string): { missionId: number; kmsProofHash: string } {
    const entry = this.missions.get(playerId);
    if (!entry) throw new Error(`No encrypted mission for ${playerId}`);
    const cipher = this.cipherStore.get(entry.record.missionHandle);
    if (cipher) cipher.info.publiclyDecryptable = true;
    const { value, kmsProofHash } = this.publicDecrypt(entry.record.missionHandle);
    entry.record.revealed = true;
    entry.record.completed = true;
    entry.record.decryptedMissionId = Number(value);
    entry.record.kmsProofHash = kmsProofHash;
    return { missionId: Number(value), kmsProofHash };
  }

  public drawMysteryVaultCard(playerId: string, playerName: string, cardIndex?: number): EncryptedVaultCardHold {
    const holdId = ++this.cardHoldSeq;
    const picked =
      cardIndex !== undefined
        ? ((cardIndex % MYSTERY_VAULT_CARDS.length) + MYSTERY_VAULT_CARDS.length) % MYSTERY_VAULT_CARDS.length
        : Math.floor(Math.random() * MYSTERY_VAULT_CARDS.length);

    const handle = this.allocateCipher(
      'euint8',
      picked,
      `MysteryVaultCard#${holdId}(${playerName})`,
      playerId,
      ['DodMonoConfidentialArena', playerId],
      false,
    );

    const hold: EncryptedVaultCardHold = {
      holdId,
      ownerId: playerId,
      cardHandle: handle,
      aclOnlyOwner: true,
      revealed: false,
      used: false,
      drawnAt: Date.now(),
    };
    this.vaultCards.set(holdId, { hold, secretCardId: picked });

    this.recordOp({
      op: 'FHE.randEuint8',
      contract: 'DodMonoConfidentialArena',
      functionName: 'drawMysteryVaultCard(matchId)',
      summary: `${playerName} drew private Mystery Vault card #${holdId} (encrypted euint8, owner-only ACL)`,
      ciphertextHandles: [handle],
      aclPrincipals: ['DodMonoConfidentialArena', playerId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { holdId, owner: playerName, hiddenFromRivals: true },
    });

    return { ...hold };
  }

  public decryptOwnVaultCard(holdId: number, requesterId: string): { cardId: number; hold: EncryptedVaultCardHold } {
    const entry = this.vaultCards.get(holdId);
    if (!entry) throw new Error(`Mystery Vault card #${holdId} not found`);
    const cardId = Number(this.userDecrypt(entry.hold.cardHandle, requesterId));
    entry.hold.decryptedCardId = cardId;
    return { cardId, hold: { ...entry.hold } };
  }

  public revealAndClaimVaultCard(holdId: number, requesterId: string): { cardId: number; kmsProofHash: string } {
    const entry = this.vaultCards.get(holdId);
    if (!entry) throw new Error(`Mystery Vault card #${holdId} not found`);
    if (entry.hold.ownerId !== requesterId) {
      throw new Error(`ACL_DENIED: Only card owner can reveal Mystery Vault card #${holdId}`);
    }
    const cipher = this.cipherStore.get(entry.hold.cardHandle);
    if (cipher) cipher.info.publiclyDecryptable = true;
    const { value, kmsProofHash } = this.publicDecrypt(entry.hold.cardHandle);
    entry.hold.revealed = true;
    entry.hold.used = true;
    entry.hold.decryptedCardId = Number(value);
    return { cardId: Number(value), kmsProofHash };
  }

  /**
   * Provable Odds (5% Legendary / 15% Epic / 30% Rare / 50% Common), Private Result:
   * Evaluates encrypted roll in [0..99], mints encrypted ERC-7984 payout directly,
   * and restricts ACL strictly to `ownerId` (NEVER publicly decryptable).
   */
  public openConfidentialMysteryBox(
    ownerId: string,
    ownerName: string,
    forcedRoll100?: number,
  ): ConfidentialMysteryBoxPull {
    const boxId = ++this.boxSeq;
    const roll100 =
      forcedRoll100 !== undefined
        ? ((Math.round(forcedRoll100) % 100) + 100) % 100
        : Math.floor(Math.random() * 100);

    const matched =
      MYSTERY_BOX_ODDS.find((entry) => roll100 <= entry.cutoffMax) ?? MYSTERY_BOX_ODDS[MYSTERY_BOX_ODDS.length - 1];

    const tierHandle = this.allocateCipher(
      'euint8',
      matched.tier,
      `MysteryBox#${boxId}.tier(${ownerName})`,
      ownerId,
      ['DodMonoConfidentialArena', ownerId],
      false,
    );
    const payoutHandle = this.allocateCipher(
      'euint64',
      matched.prizeCdod,
      `MysteryBox#${boxId}.payout(${ownerName})`,
      ownerId,
      ['DodMonoConfidentialArena', ownerId],
      false,
    );

    const pull: ConfidentialMysteryBoxPull = {
      boxId,
      ownerId,
      ownerName,
      tierHandle,
      payoutHandle,
      aclOnlyOwner: true,
      openedAt: Date.now(),
    };
    this.mysteryBoxes.set(boxId, { pull, secretTier: matched.tier, secretPayout: matched.prizeCdod });

    this.recordOp({
      op: 'FHE.select',
      contract: 'DodMonoConfidentialArena',
      functionName: 'openConfidentialMysteryBox(matchId)',
      summary: `${ownerName} opened Mystery Box #${boxId} (provable 5/15/30/50% odds -> private ERC-7984 payout, owner-only ACL)`,
      ciphertextHandles: [tierHandle, payoutHandle],
      aclPrincipals: ['DodMonoConfidentialArena', ownerId],
      publiclyDecryptable: false,
      kmsVerified: false,
      details: { boxId, provableOdds: '5/15/30/50%', resultPrivate: true },
    });

    return { ...pull };
  }

  public decryptOwnMysteryBox(
    boxId: number,
    requesterId: string,
  ): { tier: MysteryBoxTierId; payout: number; pull: ConfidentialMysteryBoxPull } {
    const entry = this.mysteryBoxes.get(boxId);
    if (!entry) throw new Error(`Confidential Mystery Box #${boxId} not found`);
    const tier = Number(this.userDecrypt(entry.pull.tierHandle, requesterId)) as MysteryBoxTierId;
    const payout = Number(this.userDecrypt(entry.pull.payoutHandle, requesterId));
    entry.pull.decryptedTier = tier;
    entry.pull.decryptedPayout = payout;
    return { tier, payout, pull: { ...entry.pull } };
  }

  public exportAuditJson(): string {
    return JSON.stringify(
      {
        protocol: 'Zama FHEVM (Ethereum Sepolia 11155111)',
        game: 'DodMono X — Confidential 3D Monopoly',
        mode: this.mode,
        exportedAt: new Date().toISOString(),
        totalOperations: this.operations.length,
        totalCiphertextHandles: this.cipherStore.size,
        handles: this.getHandles(),
        operations: this.operations,
      },
      null,
      2,
    );
  }

  // =========================================================================
  // INTERNAL HELPERS
  // =========================================================================

  private allocateCipher(
    cipherType: FheCipherType,
    plaintext: number | boolean,
    label: string,
    owner: string,
    aclPrincipals: string[],
    publiclyDecryptable: boolean,
  ): string {
    const seq = ++this.handleSeq;
    const handle = deterministicHex32(
      `zama-fhevm:${seq}:${cipherType}:${label}:${owner}:${String(plaintext)}`,
      TYPE_SUFFIX_BYTE[cipherType],
    );
    const acl = new Set(aclPrincipals);
    this.cipherStore.set(handle, {
      info: {
        handle,
        cipherType,
        label,
        owner,
        acl: [...acl],
        publiclyDecryptable,
        createdAt: Date.now(),
      },
      plaintext,
      acl,
    });
    return handle;
  }

  private buildBalanceView(
    playerId: string,
    record: { playerName: string; amount: number; handle: string },
    revealAmount: boolean,
  ): ConfidentialBalanceView {
    const tier =
      record.amount >= 18_000
        ? 'Vault Whale'
        : record.amount >= 8_000
          ? 'Liquid'
          : 'Tight';

    return {
      playerId,
      playerName: record.playerName,
      tokenSymbol: 'cDOD',
      balanceHandle: record.handle,
      decryptedBalance: revealAmount ? record.amount : null,
      solvencyTier: revealAmount ? tier : 'Encrypted',
      lastDecryptedAt: revealAmount ? Date.now() : undefined,
    };
  }

  private recordOp(params: {
    op: FheOpKind;
    contract: FheOperationRecord['contract'];
    functionName: string;
    summary: string;
    ciphertextHandles: string[];
    aclPrincipals: string[];
    publiclyDecryptable: boolean;
    kmsVerified: boolean;
    txHash?: string;
    blockNumber?: number;
    details?: Record<string, string | number | boolean>;
  }): FheOperationRecord {
    const seq = ++this.opSeq;
    const rec: FheOperationRecord = {
      id: `fhe-op-${seq}`,
      seq,
      timestamp: Date.now(),
      mode: this.mode,
      latencyMs: this.mode === 'sepolia-fhevm' ? 420 : 12 + (seq % 19),
      ...params,
    };
    this.operations.unshift(rec);
    if (this.operations.length > 120) {
      this.operations.length = 120;
    }
    for (const cb of this.listeners) {
      try {
        cb(rec);
      } catch {
        // Isolate subscriber errors
      }
    }
    return rec;
  }
}
