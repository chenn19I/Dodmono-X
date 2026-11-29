export type FheCipherType =
  | 'ebool'
  | 'euint8'
  | 'euint16'
  | 'euint32'
  | 'euint64'
  | 'eaddress';

export type FheExecutionMode = 'sepolia-fhevm' | 'local-coprocessor';

export type FheOpKind =
  | 'FHE.fromExternal'
  | 'FHE.randEuint8'
  | 'FHE.add'
  | 'FHE.sub'
  | 'FHE.rem'
  | 'FHE.gt'
  | 'FHE.ge'
  | 'FHE.le'
  | 'FHE.eq'
  | 'FHE.and'
  | 'FHE.or'
  | 'FHE.not'
  | 'FHE.select'
  | 'FHE.allowThis'
  | 'FHE.allow'
  | 'FHE.allowTransient'
  | 'FHE.makePubliclyDecryptable'
  | 'FHE.checkSignatures'
  | 'ERC7984.mint'
  | 'ERC7984.confidentialTransferFrom'
  | 'KMS.userDecrypt'
  | 'KMS.publicDecrypt';

export interface CiphertextHandleInfo {
  handle: string;
  cipherType: FheCipherType;
  label: string;
  owner: string;
  acl: string[];
  publiclyDecryptable: boolean;
  createdAt: number;
}

export interface FheOperationRecord {
  id: string;
  seq: number;
  timestamp: number;
  mode: FheExecutionMode;
  op: FheOpKind;
  contract: 'ConfidentialDodToken' | 'DodMonoConfidentialArena' | 'ZamaKMS';
  functionName: string;
  summary: string;
  ciphertextHandles: string[];
  aclPrincipals: string[];
  publiclyDecryptable: boolean;
  kmsVerified: boolean;
  txHash?: string;
  blockNumber?: number;
  latencyMs: number;
  details?: Record<string, string | number | boolean>;
}

export interface SealedBidReceipt {
  auctionId: number;
  tileId: number;
  tileName: string;
  bidderId: string;
  bidderName: string;
  bidHandle: string;
  inputProofHash: string;
  reservePrice: number;
  timestamp: number;
}

export interface SealedAuctionSettlement {
  auctionId: number;
  tileId: number;
  tileName: string;
  reservePrice: number;
  bidderCount: number;
  hasWinner: boolean;
  winnerId: string | null;
  winnerName: string | null;
  clearingPrice: number;
  winnerIndexHandle: string;
  clearingPriceHandle: string;
  kmsProofHash: string;
  losingBidsEncryptedForever: boolean;
  timestamp: number;
}

export interface EncryptedTrapState {
  trapId: number;
  ownerId: string;
  ownerName: string;
  tileHandle: string;
  bountyHandle: string;
  armed: boolean;
  probeCount: number;
  triggeredById?: string;
  triggeredByName?: string;
  revealedTile?: number;
  revealedBounty?: number;
  createdAt: number;
}

export interface TrapProbeResult {
  trapId: number;
  probedTile: number;
  probedById: string;
  probedByName: string;
  hit: boolean;
  hitHandle: string;
  kmsProofHash: string;
  bountyPaid: number;
  tileRemainsSecret: boolean;
}

export interface EncryptedDiceReceipt {
  rollId: number;
  playerId: string;
  playerName: string;
  d1Handle: string;
  d2Handle: string;
  d1: number;
  d2: number;
  total: number;
  isDoubles: boolean;
  kmsProofHash: string;
  timestamp: number;
}

export interface MysteryVaultCardSpec {
  id: number;
  code: string;
  nameEn: string;
  nameId: string;
  descEn: string;
  descId: string;
  effectKind:
    | 'rent_immunity'
    | 'double_rent_ambush'
    | 'tax_shelter'
    | 'auction_rebate'
    | 'shadow_cloak'
    | 'vault_dividend'
    | 'bailout_key'
    | 'turbo_cipher';
  value: number;
}

export interface EncryptedVaultCardHold {
  holdId: number;
  ownerId: string;
  cardHandle: string;
  aclOnlyOwner: true;
  decryptedCardId?: number;
  revealed: boolean;
  used: boolean;
  drawnAt: number;
}

export interface EncryptedMissionRecord {
  playerId: string;
  missionHandle: string;
  aclOnlyOwner: true;
  decryptedMissionId?: number;
  revealed: boolean;
  completed: boolean;
  kmsProofHash?: string;
}

export type MysteryBoxTierId = 0 | 1 | 2 | 3;

export interface ConfidentialMysteryBoxPull {
  boxId: number;
  ownerId: string;
  ownerName: string;
  tierHandle: string;
  payoutHandle: string;
  aclOnlyOwner: true;
  decryptedTier?: MysteryBoxTierId;
  decryptedPayout?: number;
  openedAt: number;
}

export interface ConfidentialBalanceView {
  playerId: string;
  playerName: string;
  tokenSymbol: 'cDOD';
  balanceHandle: string;
  decryptedBalance: number | null;
  solvencyTier: 'Vault Whale' | 'Liquid' | 'Tight' | 'Encrypted';
  lastDecryptedAt?: number;
}

export interface SepoliaInfraStatus {
  reachable: boolean;
  chainId: number;
  blockNumber: number | null;
  rpcUrl: string;
  aclDeployed: boolean;
  executorDeployed: boolean;
  kmsVerifierDeployed: boolean;
  arenaDeployed: boolean;
  tokenDeployed: boolean;
  checkedAt: number;
  error?: string;
}

export interface SepoliaWalletState {
  connected: boolean;
  address: string | null;
  chainId: number | null;
  isSepolia: boolean;
  providerName: string | null;
  arenaAddress: string;
  tokenAddress: string;
  relayerUrl: string;
}
