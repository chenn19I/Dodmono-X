import type { MysteryVaultCardSpec } from './types.js';

export const SEPOLIA_CHAIN_ID = 11155111;
export const SEPOLIA_CHAIN_HEX = '0xaa36a7';
export const ZAMA_GATEWAY_CHAIN_ID = 10901;

/**
 * Verified Zama Protocol FHEVM Coprocessor infrastructure on Ethereum Sepolia (Chain ID 11155111).
 * Matches `@fhevm/solidity/config/ZamaConfig.sol` (`ZamaEthereumConfig`).
 */
export const ZAMA_SEPOLIA_INFRA = {
  chainId: SEPOLIA_CHAIN_ID,
  chainName: 'Ethereum Sepolia (Zama FHEVM)',
  gatewayChainId: ZAMA_GATEWAY_CHAIN_ID,
  explorerBaseUrl: 'https://sepolia.etherscan.io',
  relayerUrl: 'https://relayer.testnet.zama.org',
  rpcUrls: [
    'https://ethereum-sepolia-rpc.publicnode.com',
    'https://rpc.sepolia.org',
    'https://sepolia.drpc.org',
  ],
  contracts: {
    acl: '0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D',
    fhevmExecutor: '0x92C920834Ec8941d2C77D188936E1f7A6f49c127',
    kmsVerifier: '0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A',
    hcuLimit: '0xa10998783c8CF88D886Bc30307e631D6686F0A22',
    inputVerifier: '0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0',
  },
} as const;

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/** Mandatory Zama Developer Program disclaimer displayed in-app and in README.md. */
export const ZAMA_DISCLAIMER =
  'This project is not audited, endorsed or operated by Zama. Use at your own risk.';

/** Provable on-chain Mystery Box probability table matching DodMonoConfidentialArena.sol. */
export const MYSTERY_BOX_ODDS = [
  { tier: 3 as const, label: 'Legendary', probabilityPct: 5, cutoffMax: 4, prizeCdod: 5_000, color: '#FFD208' },
  { tier: 2 as const, label: 'Epic', probabilityPct: 15, cutoffMax: 19, prizeCdod: 2_500, color: '#A78BFA' },
  { tier: 1 as const, label: 'Rare', probabilityPct: 30, cutoffMax: 49, prizeCdod: 1_200, color: '#2DD4BF' },
  { tier: 0 as const, label: 'Common', probabilityPct: 50, cutoffMax: 99, prizeCdod: 500, color: '#94A3B8' },
] as const;

export const MYSTERY_VAULT_CARDS: readonly MysteryVaultCardSpec[] = [
  {
    id: 0,
    code: 'VAULT_SHIELD',
    nameEn: 'Cipher Rent Shield',
    nameId: 'Perisai Sewa Cipher',
    descEn: 'Secretly nullify your next rival rent charge on-chain.',
    descId: 'Batalkan diam-diam tagihan sewa lawan berikutnya secara on-chain.',
    effectKind: 'rent_immunity',
    value: 1,
  },
  {
    id: 1,
    code: 'RENT_AMBUSH',
    nameEn: 'Shadow Rent Ambush',
    nameId: 'Sergapan Sewa Bayangan',
    descEn: 'Spring on a rival landing on your property for +$1,500 confidential bonus.',
    descId: 'Aktifkan saat lawan mendarat di propertimu untuk bonus rahasia +$1.500.',
    effectKind: 'double_rent_ambush',
    value: 1500,
  },
  {
    id: 2,
    code: 'TAX_SHELTER',
    nameEn: 'Zero-Knowledge Tax Shelter',
    nameId: 'Perlindungan Pajak ZK',
    descEn: 'Rebate $1,200 into your encrypted cDOD vault balance.',
    descId: 'Kembalikan $1.200 langsung ke brankas terenkripsi cDOD milikmu.',
    effectKind: 'tax_shelter',
    value: 1200,
  },
  {
    id: 3,
    code: 'VICKREY_REBATE',
    nameEn: 'Vickrey Clearing Rebate',
    nameId: 'Diskon Lelang Vickrey',
    descEn: 'Receive $1,000 cDOD cashback after winning a sealed-bid auction.',
    descId: 'Terima cashback $1.000 cDOD setelah memenangkan lelang tertutup.',
    effectKind: 'auction_rebate',
    value: 1000,
  },
  {
    id: 4,
    code: 'SHADOW_CLOAK',
    nameEn: 'Trap Cloak Protocol',
    nameId: 'Protokol Jubah Jebakan',
    descEn: 'Gain +1 free Shadow Trap charge with $1,200 hidden bounty.',
    descId: 'Dapatkan +1 Jebakan Bayangan gratis dengan bounty tersembunyi $1.200.',
    effectKind: 'shadow_cloak',
    value: 1200,
  },
  {
    id: 5,
    code: 'CDOD_DIVIDEND',
    nameEn: 'ERC-7984 Vault Dividend',
    nameId: 'Dividen Brankas ERC-7984',
    descEn: 'Mint +$1,800 private cDOD yield directly to your encrypted vault.',
    descId: 'Cetak +$1.800 cDOD privat langsung ke saldo terenkripsimu.',
    effectKind: 'vault_dividend',
    value: 1800,
  },
  {
    id: 6,
    code: 'KMS_BAILOUT',
    nameEn: 'KMS Keymaster Parole',
    nameId: 'Pembebasan Keymaster KMS',
    descEn: 'Encrypted Get-Out-of-Jail pass kept hidden until played.',
    descId: 'Kartu Bebas Penjara terenkripsi yang tersembunyi sampai digunakan.',
    effectKind: 'bailout_key',
    value: 1,
  },
  {
    id: 7,
    code: 'LATTICE_BOOST',
    nameEn: 'Lattice Overclock',
    nameId: 'Overclock Lattice',
    descEn: 'Inject +$2,200 cDOD vault boost from the FHE Coprocessor Treasury.',
    descId: 'Suntikkan bonus brankas +$2.200 cDOD dari Treasury Coprocessor FHE.',
    effectKind: 'turbo_cipher',
    value: 2200,
  },
] as const;

export const SECRET_MISSION_CATALOG = [
  {
    id: 0,
    code: 'buy_3' as const,
    nameEn: 'Shadow Mogul',
    nameId: 'Taipan Bayangan',
    descEn: 'Secretly acquire 3 Monopoly properties on the board.',
    descId: 'Miliki 3 properti Monopoly secara diam-diam di papan.',
    rewardCdod: 3000,
  },
  {
    id: 1,
    code: 'win_3' as const,
    nameEn: 'Cipher Gladiator',
    nameId: 'Gladiator Cipher',
    descEn: 'Win 3 Challenge Arena encounters.',
    descId: 'Menangkan 3 tantangan di Challenge Arena.',
    rewardCdod: 3000,
  },
  {
    id: 2,
    code: 'streak_2' as const,
    nameEn: 'Zero-Leak Tactician',
    nameId: 'Ahli Taktik Zero-Leak',
    descEn: 'Build a 2-challenge win streak without leaking strategy.',
    descId: 'Raih 2 kemenangan tantangan beruntun.',
    rewardCdod: 3000,
  },
  {
    id: 3,
    code: 'use_2_items' as const,
    nameEn: 'Vault Alchemist',
    nameId: 'Alkemis Brankas',
    descEn: 'Deploy 2 tactical items or confidential vault actions.',
    descId: 'Gunakan 2 item taktis atau aksi brankas rahasia.',
    rewardCdod: 3000,
  },
] as const;
