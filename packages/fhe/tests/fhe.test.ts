import { describe, expect, it } from 'vitest';
import {
  LocalFheCoprocessor,
  MYSTERY_VAULT_CARDS,
  SECRET_MISSION_CATALOG,
  ZAMA_SEPOLIA_INFRA,
  encodeConfidentialBalanceOfCalldata,
  encodeDrawMysteryCardCalldata,
  encodeFaucetMintCalldata,
  encodeOpenMysteryBoxCalldata,
  encodeRollEncryptedDiceCalldata,
  encodeSetOperatorCalldata,
  encodeStartSoloMatchCalldata,
  isValidEthAddress,
} from '../src/index.js';

describe('@dodmono/fhe — Local Zama FHE Coprocessor & ABI SDK', () => {
  it('enforces strict ERC-7984 balance ACL isolation via userDecrypt', () => {
    const fhe = new LocalFheCoprocessor();
    const aliceView = fhe.syncPlayerBalance('p1', 'Alice', 15_000);
    fhe.syncPlayerBalance('p2', 'Bob', 12_000);

    // Alice can decrypt her own balance
    expect(fhe.userDecrypt(aliceView.balanceHandle, 'p1')).toBe(15_000);

    // Bob MUST be denied ACL when attempting to decrypt Alice's handle
    expect(() => fhe.userDecrypt(aliceView.balanceHandle, 'p2')).toThrow(/ACL_DENIED/);

    // Public decryption MUST fail on private ERC-7984 balances
    expect(() => fhe.publicDecrypt(aliceView.balanceHandle)).toThrow(/NOT_PUBLICLY_DECRYPTABLE/);

    // Balance view hides clear balance from rivals
    const bobSeeingAlice = fhe.getBalanceView('p1', 'p2');
    expect(bobSeeingAlice?.decryptedBalance).toBeNull();
    expect(bobSeeingAlice?.solvencyTier).toBe('Encrypted');
  });

  it('resolves Zero-Leak Sealed-Bid Vickrey auction with anti-revert-oracle bluff clamping', () => {
    const fhe = new LocalFheCoprocessor();
    const auctionId = fhe.openSealedAuction(38, 'Zama Mainnet Heights', 2_000);

    const rAlice = fhe.submitSealedBid(auctionId, 'p1', 'Alice', 5_000, 15_000);
    const rBob = fhe.submitSealedBid(auctionId, 'p2', 'Bob', 3_200, 15_000);
    // Charlie bluffs 90,000 (> 15,000 balance) — does NOT throw, silently clamped to 0!
    const rCharlie = fhe.submitSealedBid(auctionId, 'p3', 'Charlie', 90_000, 15_000);

    expect(rAlice.bidHandle.endsWith('05')).toBe(true); // euint64 suffix
    expect(rCharlie.bidHandle).toMatch(/^0x[0-9a-f]{64}$/);

    const settlement = fhe.finalizeAndSettleAuction(auctionId);
    expect(settlement.hasWinner).toBe(true);
    expect(settlement.winnerId).toBe('p1');
    expect(settlement.clearingPrice).toBe(3_200); // Vickrey 2nd price, NOT Alice's 5,000!
    expect(settlement.losingBidsEncryptedForever).toBe(true);

    // Privacy invariant: Bob cannot decrypt Alice's bid, and neither raw bid is publicly decryptable
    expect(() => fhe.userDecrypt(rAlice.bidHandle, 'p2')).toThrow(/ACL_DENIED/);
    expect(() => fhe.publicDecrypt(rAlice.bidHandle)).toThrow(/NOT_PUBLICLY_DECRYPTABLE/);
    expect(() => fhe.publicDecrypt(rBob.bidHandle)).toThrow(/NOT_PUBLICLY_DECRYPTABLE/);
  });

  it('clears single-bidder Vickrey auction at reservePrice', () => {
    const fhe = new LocalFheCoprocessor();
    const auctionId = fhe.openSealedAuction(12, 'Lattice Plaza', 1_400);

    fhe.submitSealedBid(auctionId, 'p1', 'Alice', 4_500, 15_000);
    fhe.submitSealedBid(auctionId, 'p2', 'Bob', 900, 15_000); // below reserve -> clamped to 0

    const settlement = fhe.finalizeAndSettleAuction(auctionId);
    expect(settlement.hasWinner).toBe(true);
    expect(settlement.winnerId).toBe('p1');
    expect(settlement.clearingPrice).toBe(1_400);
  });

  it('protects Fog-of-War Encrypted Shadow Traps on miss and pays bounty on hit', () => {
    const fhe = new LocalFheCoprocessor();
    const trap = fhe.armEncryptedTrap('p1', 'Alice', 14, 1_250);

    // Rival cannot decrypt trapped tile
    expect(() => fhe.userDecrypt(trap.tileHandle, 'p2')).toThrow(/ACL_DENIED/);
    // Owner CAN decrypt their own trap tile
    expect(fhe.userDecrypt(trap.tileHandle, 'p1')).toBe(14);

    // Miss on tile 9 keeps trap armed & tile secret
    const missRes = fhe.probeTrapsAtTile('p2', 'Bob', 9);
    expect(missRes).toHaveLength(1);
    expect(missRes[0].hit).toBe(false);
    expect(missRes[0].bountyPaid).toBe(0);
    expect(missRes[0].tileRemainsSecret).toBe(true);

    // Hit on tile 14 disarms trap & pays 1,250 cDOD
    const hitRes = fhe.probeTrapsAtTile('p2', 'Bob', 14);
    expect(hitRes).toHaveLength(1);
    expect(hitRes[0].hit).toBe(true);
    expect(hitRes[0].bountyPaid).toBe(1_250);

    // Subsequent probes do not fire disarmed trap
    expect(fhe.probeTrapsAtTile('p3', 'Charlie', 14)).toHaveLength(0);
  });

  it('records KMS-verified encrypted dice, private mystery vault cards, and secret missions', () => {
    const fhe = new LocalFheCoprocessor();

    const dice = fhe.recordEncryptedDiceRoll('p1', 'Alice', 4, 4);
    expect(dice.total).toBe(8);
    expect(dice.isDoubles).toBe(true);
    expect(fhe.publicDecrypt(dice.d1Handle).value).toBe(4);

    const card = fhe.drawMysteryVaultCard('p1', 'Alice', 3);
    expect(() => fhe.userDecrypt(card.cardHandle, 'p2')).toThrow(/ACL_DENIED/);
    expect(fhe.decryptOwnVaultCard(card.holdId, 'p1').cardId).toBe(3);
    expect(fhe.revealAndClaimVaultCard(card.holdId, 'p1').cardId).toBe(3);

    const mission = fhe.assignSecretMission('p1', 'Alice', 2);
    expect(() => fhe.userDecrypt(mission.missionHandle, 'p2')).toThrow(/ACL_DENIED/);
    expect(fhe.decryptOwnMission('p1').missionId).toBe(2);
    expect(fhe.revealAndSettleMission('p1').missionId).toBe(2);

    const audit = JSON.parse(fhe.exportAuditJson());
    expect(audit.totalOperations).toBeGreaterThan(5);
    expect(MYSTERY_VAULT_CARDS).toHaveLength(8);
    expect(SECRET_MISSION_CATALOG).toHaveLength(4);
  });

  it('encodes valid Ethereum Sepolia calldata and exposes verified Zama infra addresses', () => {
    expect(ZAMA_SEPOLIA_INFRA.chainId).toBe(11155111);
    expect(isValidEthAddress(ZAMA_SEPOLIA_INFRA.contracts.acl)).toBe(true);
    expect(isValidEthAddress(ZAMA_SEPOLIA_INFRA.contracts.fhevmExecutor)).toBe(true);
    expect(isValidEthAddress(ZAMA_SEPOLIA_INFRA.contracts.kmsVerifier)).toBe(true);
    expect(encodeFaucetMintCalldata()).toBe('0x13eda8fc');
    expect(encodeConfidentialBalanceOfCalldata(ZAMA_SEPOLIA_INFRA.contracts.acl)).toHaveLength(74);
    expect(encodeSetOperatorCalldata(ZAMA_SEPOLIA_INFRA.contracts.kmsVerifier, 1900000000)).toHaveLength(138);
    expect(encodeStartSoloMatchCalldata(15_000).startsWith('0x91e22b01')).toBe(true);
    expect(encodeRollEncryptedDiceCalldata(1).startsWith('0x3fb5e188')).toBe(true);
    expect(encodeOpenMysteryBoxCalldata(1).startsWith('0x540428a1')).toBe(true);
    expect(encodeDrawMysteryCardCalldata(1).startsWith('0x3f0b34bf')).toBe(true);
  });

  it('evaluates provable Mystery Box odds (5%/15%/30%/50%) with strictly private owner-only results', () => {
    const fhe = new LocalFheCoprocessor();

    // Roll 2 -> Legendary (5%, +5,000 cDOD)
    const leg = fhe.openConfidentialMysteryBox('p1', 'Alice', 2);
    expect(() => fhe.userDecrypt(leg.payoutHandle, 'p2')).toThrow(/ACL_DENIED/);
    expect(() => fhe.publicDecrypt(leg.payoutHandle)).toThrow(/NOT_PUBLICLY_DECRYPTABLE/);
    const decLeg = fhe.decryptOwnMysteryBox(leg.boxId, 'p1');
    expect(decLeg.tier).toBe(3);
    expect(decLeg.payout).toBe(5_000);

    // Roll 15 -> Epic (15%, +2,500), Roll 35 -> Rare (30%, +1,200), Roll 80 -> Common (50%, +500)
    const epic = fhe.openConfidentialMysteryBox('p1', 'Alice', 15);
    expect(fhe.decryptOwnMysteryBox(epic.boxId, 'p1').payout).toBe(2_500);

    const rare = fhe.openConfidentialMysteryBox('p1', 'Alice', 35);
    expect(fhe.decryptOwnMysteryBox(rare.boxId, 'p1').payout).toBe(1_200);

    const common = fhe.openConfidentialMysteryBox('p1', 'Alice', 80);
    expect(fhe.decryptOwnMysteryBox(common.boxId, 'p1').payout).toBe(500);
  });
});
