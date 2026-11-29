/**
 * Minimal, typed Solidity ABI definitions and lightweight calldata encoders
 * for `ConfidentialDodToken` (ERC-7984) and `DodMonoConfidentialArena` on Sepolia FHEVM.
 */

export const CONFIDENTIAL_DOD_TOKEN_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function arena() view returns (address)',
  'function faucetMint() returns (bytes32)',
  'function confidentialBalanceOf(address account) view returns (bytes32)',
  'function isOperator(address holder, address spender) view returns (bool)',
  'function setOperator(address operator, uint48 until)',
  'function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)',
  'event FaucetMinted(address indexed player, uint64 amount)',
  'event ConfidentialTransfer(address indexed from, address indexed to, bytes32 amount)',
] as const;

export const DODMONO_ARENA_ABI = [
  'function dodToken() view returns (address)',
  'function nextMatchId() view returns (uint256)',
  'function nextAuctionId() view returns (uint256)',
  'function nextTrapId() view returns (uint256)',
  'function createMatch(uint8 maxPlayers, uint64 startingBankroll) returns (uint256)',
  'function startSoloMatch(uint64 startingBankroll) returns (uint256)',
  'function joinMatch(uint256 matchId)',
  'function startMatch(uint256 matchId)',
  'function rollEncryptedDice(uint256 matchId) returns (uint256)',
  'function settleDiceRoll(uint256 rollId, bytes abiEncodedCleartexts, bytes decryptionProof)',
  'function openSealedAuction(uint256 matchId, uint8 tileId, uint64 reservePrice, uint32 durationSeconds) returns (uint256)',
  'function submitSealedBid(uint256 auctionId, bytes32 encryptedBid, bytes inputProof)',
  'function finalizeSealedAuction(uint256 auctionId)',
  'function settleSealedAuction(uint256 auctionId, bytes abiEncodedCleartexts, bytes decryptionProof)',
  'function armEncryptedTrap(uint256 matchId, bytes32 encryptedTile, bytes32 encryptedBounty, bytes inputProof) returns (uint256)',
  'function probeEncryptedTrap(uint256 trapId, uint8 landedTile) returns (uint256)',
  'function settleTrapProbe(uint256 probeId, bytes abiEncodedCleartexts, bytes decryptionProof)',
  'function drawMysteryVaultCard(uint256 matchId) returns (uint256)',
  'function requestMysteryCardReveal(uint256 cardHoldId)',
  'function claimMysteryVaultCard(uint256 cardHoldId, bytes abiEncodedCleartexts, bytes decryptionProof)',
  'function requestMissionReveal(uint256 matchId)',
  'function settleMissionReveal(uint256 matchId, address player, bytes abiEncodedCleartexts, bytes decryptionProof)',
  'function openConfidentialMysteryBox(uint256 matchId) returns (uint256)',
  'function getSecretMissionHandle(uint256 matchId, address player) view returns (bytes32)',
  'function getEncryptedBidHandle(uint256 auctionId, address bidder) view returns (bytes32)',
  'function getTrapTileHandle(uint256 trapId) view returns (bytes32)',
  'function getMysteryCardHandle(uint256 cardHoldId) view returns (bytes32)',
  'function getMysteryBoxHandles(uint256 boxId) view returns (bytes32 tier, bytes32 payout)',
  'function propertyOwner(uint256 matchId, uint8 tileId) view returns (address)',
] as const;

/** Keccak256-verified 4-byte Solidity function selectors for zero-dependency EIP-1193 calls. */
export const SELECTORS = {
  // ConfidentialDodToken
  faucetMint: '0x13eda8fc',                   // faucetMint()
  confidentialBalanceOf: '0x344ff101',        // confidentialBalanceOf(address)
  setOperator: '0xd4febb96',                  // setOperator(address,uint48)
  isOperator: '0xb6363cf2',                   // isOperator(address,address)
  // DodMonoConfidentialArena
  createMatch: '0xe68ce0f4',                  // createMatch(uint8,uint64)
  startSoloMatch: '0x91e22b01',               // startSoloMatch(uint64)
  joinMatch: '0xfeb8c438',                    // joinMatch(uint256)
  startMatch: '0xbf725a84',                   // startMatch(uint256)
  rollEncryptedDice: '0x3fb5e188',            // rollEncryptedDice(uint256)
  openSealedAuction: '0x7d0f4536',            // openSealedAuction(uint256,uint8,uint64,uint32)
  finalizeSealedAuction: '0xa93f3c3c',        // finalizeSealedAuction(uint256)
  drawMysteryVaultCard: '0x3f0b34bf',         // drawMysteryVaultCard(uint256)
  openConfidentialMysteryBox: '0x540428a1',   // openConfidentialMysteryBox(uint256)
  nextMatchId: '0xc5adf7c9',                  // nextMatchId()
  nextBoxId: '0x5ebad500',                    // nextBoxId()
} as const;

export function padUint256(value: bigint | number): string {
  const bi = typeof value === 'bigint' ? value : BigInt(Math.max(0, Math.floor(value)));
  return bi.toString(16).padStart(64, '0');
}

export function padAddress(addr: string): string {
  const clean = addr.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(clean)) {
    throw new Error(`Invalid Ethereum address: ${addr}`);
  }
  return clean.padStart(64, '0');
}

export function isValidEthAddress(addr: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(addr.trim());
}

export function encodeFaucetMintCalldata(): string {
  return SELECTORS.faucetMint;
}

export function encodeConfidentialBalanceOfCalldata(account: string): string {
  return `${SELECTORS.confidentialBalanceOf}${padAddress(account)}`;
}

export function encodeSetOperatorCalldata(operator: string, untilUnixSec: number): string {
  return `${SELECTORS.setOperator}${padAddress(operator)}${padUint256(untilUnixSec)}`;
}

export function encodeIsOperatorCalldata(holder: string, spender: string): string {
  return `${SELECTORS.isOperator}${padAddress(holder)}${padAddress(spender)}`;
}

export function encodeStartSoloMatchCalldata(startingBankroll = 15_000): string {
  return `${SELECTORS.startSoloMatch}${padUint256(startingBankroll)}`;
}

export function encodeRollEncryptedDiceCalldata(matchId: number | bigint): string {
  return `${SELECTORS.rollEncryptedDice}${padUint256(matchId)}`;
}

export function encodeOpenMysteryBoxCalldata(matchId: number | bigint): string {
  return `${SELECTORS.openConfidentialMysteryBox}${padUint256(matchId)}`;
}

export function encodeDrawMysteryCardCalldata(matchId: number | bigint): string {
  return `${SELECTORS.drawMysteryVaultCard}${padUint256(matchId)}`;
}

export function encodeNextMatchIdCalldata(): string {
  return SELECTORS.nextMatchId;
}
