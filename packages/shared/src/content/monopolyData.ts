/**
 * DodMono — Monopoly Doodle Edition
 * Data inti papan Monopoly: grup warna, properti, stasiun, perusahaan,
 * kartu Kesempatan/Kas Umum, dan konstanta ekonomi.
 * Semua nilai uang dalam Rupiah (doodle-scale).
 */

/** Classic Monopoly board: 40 spaces around an 11 x 11 perimeter. */
export const BOARD_SIZE = 40;

export const START_TILE = 1;
export const JAIL_TILE = 11;
export const FREE_PARKING_TILE = 21;
export const GO_TO_JAIL_TILE = 31;

export const START_MONEY = 15_000;
export const SALARY_AMOUNT = 2_000;
export const JAIL_FINE = 1_000;
export const JAIL_TURNS_TOTAL = 3;
export const TURN_LIMIT = 200;
export const AUCTION_MIN_STEP = 100;
export const UTILITY_RENT_MULTIPLIERS = [40, 100, 160, 220];

export interface PropertyGroupDef {
  id: string;
  name: string;
  hex: string;
  houseCost: number;
}

export const PROPERTY_GROUPS: Record<string, PropertyGroupDef> = {
  g1: { id: 'g1', name: 'Bali & Lombok', hex: '#B08968', houseCost: 500 },
  g2: { id: 'g2', name: 'Southeast Asia', hex: '#7CC6FE', houseCost: 500 },
  g3: { id: 'g3', name: 'Asia Pacific', hex: '#FF8FB1', houseCost: 1000 },
  g4: { id: 'g4', name: 'Middle East', hex: '#FF9F5A', houseCost: 1000 },
  g5: { id: 'g5', name: 'Southern Europe', hex: '#E63946', houseCost: 1000 },
  g6: { id: 'g6', name: 'Northern Europe', hex: '#FFD166', houseCost: 1500 },
  g7: { id: 'g7', name: 'Americas', hex: '#6EE7B7', houseCost: 1500 },
  g8: { id: 'g8', name: 'Global Elite', hex: '#3A86C8', houseCost: 2000 },
};

export type PropertyKind = 'street' | 'rail' | 'utility';

export interface PropertyDef {
  propertyId: string;
  tileId: number;
  kind: PropertyKind;
  name: string;
  country?: string;
  countryCode?: string;
  groupId?: string; // street only
  price: number;
  /** street: [base, 1 house, 2 houses, 3 houses, 4 houses, hotel] */
  rentTable?: number[];
  houseCost?: number;
}

const STREET_RENTS: Record<string, number[]> = {
  g1: [200, 1000, 3000, 9000, 16000, 25000],
  g2: [600, 3000, 9000, 27000, 40000, 55000],
  g3: [1000, 5000, 15000, 45000, 62500, 75000],
  g4: [1600, 8000, 22000, 60000, 80000, 100000],
  g5: [1800, 9000, 25000, 70000, 87500, 105000],
  g6: [2200, 11000, 33000, 80000, 97500, 115000],
  g7: [2600, 13000, 39000, 90000, 110000, 127500],
  g8: [3500, 17500, 50000, 110000, 130000, 150000],
};

const STREET_PRICES: Record<string, number> = {
  g1: 600,
  g2: 1000,
  g3: 1400,
  g4: 1600,
  g5: 2000,
  g6: 2400,
  g7: 2800,
  g8: 3200,
};

// Classic 40-space perimeter: 18 streets, 4 stations, 2 utilities,
// 3 Chance, 3 Community Chest, 2 taxes, 4 arena challenges, 4 corners.
const GROUP_TILES: Record<string, number[]> = {
  g1: [2, 4],
  g2: [8, 10],
  g3: [12, 14, 15],
  g4: [18, 19],
  g5: [22, 24],
  g6: [26, 28, 30],
  g7: [32, 33],
  g8: [38, 40],
};

const STREET_NAMES: Record<string, string[]> = {
  g1: ['Bali', 'Lombok'],
  g2: ['Bangkok', 'Hanoi'],
  g3: ['Jakarta', 'Manila', 'Kuala Lumpur'],
  g4: ['Dubai', 'Cairo'],
  g5: ['Rome', 'Paris'],
  g6: ['London', 'Berlin', 'Madrid'],
  g7: ['New York', 'Toronto'],
  g8: ['Tokyo', 'Singapore'],
};

const STREET_COUNTRIES: Record<string, Array<{ country: string; code: string }>> = {
  g1: [
    { country: 'Indonesia', code: 'ID' },
    { country: 'Indonesia', code: 'ID' },
  ],
  g2: [
    { country: 'Thailand', code: 'TH' },
    { country: 'Vietnam', code: 'VN' },
  ],
  g3: [
    { country: 'Indonesia', code: 'ID' },
    { country: 'Philippines', code: 'PH' },
    { country: 'Malaysia', code: 'MY' },
  ],
  g4: [
    { country: 'UAE', code: 'AE' },
    { country: 'Egypt', code: 'EG' },
  ],
  g5: [
    { country: 'Italy', code: 'IT' },
    { country: 'France', code: 'FR' },
  ],
  g6: [
    { country: 'United Kingdom', code: 'GB' },
    { country: 'Germany', code: 'DE' },
    { country: 'Spain', code: 'ES' },
  ],
  g7: [
    { country: 'United States', code: 'US' },
    { country: 'Canada', code: 'CA' },
  ],
  g8: [
    { country: 'Japan', code: 'JP' },
    { country: 'Singapore', code: 'SG' },
  ],
};

const RAIL_TILES = [6, 16, 25, 35];
const UTILITY_TILES = [13, 29];
export { RAIL_TILES, UTILITY_TILES };
const RAIL_NAMES = ['Tokyo Station', 'Jakarta Station', 'Grand Central', "King's Cross"];
const RAIL_COUNTRIES: Array<{ country: string; code: string }> = [
  { country: 'Japan', code: 'JP' },
  { country: 'Indonesia', code: 'ID' },
  { country: 'United States', code: 'US' },
  { country: 'United Kingdom', code: 'GB' },
];
const RAIL_PRICE = 2000;
const RAIL_RENTS = [2500, 5000, 10000, 20000];

const UTILITY_NAMES = ['Electric Company', 'Water Works'];
const UTILITY_PRICE = 1500;

function buildProperties(): PropertyDef[] {
  const list: PropertyDef[] = [];
  for (const groupId of Object.keys(GROUP_TILES)) {
    const tiles = GROUP_TILES[groupId];
    const names = STREET_NAMES[groupId];
    const countries = STREET_COUNTRIES[groupId];
    tiles.forEach((tileId, idx) => {
      list.push({
        propertyId: `prop_${tileId}`,
        tileId,
        kind: 'street',
        name: names[idx],
        country: countries?.[idx]?.country,
        countryCode: countries?.[idx]?.code,
        groupId,
        price: STREET_PRICES[groupId],
        rentTable: STREET_RENTS[groupId],
        houseCost: PROPERTY_GROUPS[groupId].houseCost,
      });
    });
  }
  RAIL_TILES.forEach((tileId, idx) => {
    list.push({
      propertyId: `rail_${tileId}`,
      tileId,
      kind: 'rail',
      name: RAIL_NAMES[idx],
      country: RAIL_COUNTRIES[idx]?.country,
      countryCode: RAIL_COUNTRIES[idx]?.code,
      price: RAIL_PRICE,
      rentTable: RAIL_RENTS,
    });
  });
  UTILITY_TILES.forEach((tileId, idx) => {
    list.push({
      propertyId: `util_${tileId}`,
      tileId,
      kind: 'utility',
      name: UTILITY_NAMES[idx],
      country: idx === 0 ? 'Power Grid' : 'City Water',
      countryCode: idx === 0 ? 'EL' : 'WW',
      price: UTILITY_PRICE,
    });
  });
  return list.sort((a, b) => a.tileId - b.tileId);
}

export const PROPERTIES: readonly PropertyDef[] = buildProperties();

const PROPERTY_BY_TILE = new Map<number, PropertyDef>(PROPERTIES.map((p) => [p.tileId, p]));

export function getPropertyAt(tileId: number): PropertyDef | undefined {
  return PROPERTY_BY_TILE.get(tileId);
}

export function getPropertiesInGroup(groupId: string): PropertyDef[] {
  return PROPERTIES.filter((p) => p.groupId === groupId);
}

// ---------------------------------------------------------------------------
// Tax tiles
// ---------------------------------------------------------------------------

export const TAX_TILES: Record<number, number> = {
  5: 1000,
  39: 2000,
};

export function getTaxAt(tileId: number): number | undefined {
  return TAX_TILES[tileId];
}

// ---------------------------------------------------------------------------
// Scenic / warung tiles — small flavor money events
// ---------------------------------------------------------------------------

const SCENIC_NAMES = [
  'Warung Kopi',
  'Kafe Buku',
  'Bengkel Doodle',
  'Kedai Es',
  'Toko Roti',
  'Pojok Bengong',
  'Taman Santai',
  'Warung Bu Yanti',
  'Lapangan Upacara',
  'Kebun Raya',
  'Pasar Ikan',
  'Pabrik Permen',
  'Studio Sketsa',
  'Pos Polisi',
  'Laundry Hoki',
  'Pendopo Kota',
  'Rumah Bunga',
];

// The classic 40-space board has no scenic filler tiles; every space is meaningful.
export const SCENIC_TILES: number[] = [];

const SCENIC_BY_TILE = new Map<number, string>(SCENIC_TILES.map((t, i) => [t, SCENIC_NAMES[i % SCENIC_NAMES.length]]));

export function getScenicName(tileId: number): string {
  return SCENIC_BY_TILE.get(tileId) ?? 'Pojok Santai';
}

// ---------------------------------------------------------------------------
// Challenge arena tiles (minigame tiles)
// ---------------------------------------------------------------------------

export const CHALLENGE_TILES: number[] = [7, 17, 27, 37];

// ---------------------------------------------------------------------------
// Chance / Chest tile positions
// ---------------------------------------------------------------------------

export const CHANCE_TILES: number[] = [9, 23, 36];
export const CHEST_TILES: number[] = [3, 20, 34];

// ---------------------------------------------------------------------------
// Chance / Chest card decks
// ---------------------------------------------------------------------------

export type CardEffect =
  | { kind: 'money'; amount: number } // + receive from bank / - pay to bank
  | { kind: 'move'; steps: number } // move forward (positive) or backward (negative)
  | { kind: 'moveTo'; tileId: number }
  | { kind: 'moveNearestRail' }
  | { kind: 'moveNearestUtility' }
  | { kind: 'gotoJail' }
  | { kind: 'jailFree' }
  | { kind: 'repairs'; perHouse: number; perHotel: number }
  | { kind: 'collectFromEach'; amount: number }
  | { kind: 'payEach'; amount: number }
  | { kind: 'grantItem' }
  | { kind: 'toParkingPot'; amount: number }; // pay into free parking pot

export interface MonopolyCard {
  id: string;
  deck: 'chance' | 'chest';
  text: string;
  textId: string;
  effects: CardEffect[];
}

export const MONOPOLY_CARDS: readonly MonopolyCard[] = [
  // --- Community Chest (16 cards) ---
  {
    id: 'chest_1',
    deck: 'chest',
    text: 'Bank error in your favor! Collect $1,000.',
    textId: 'Kesalahan bank menguntungkanmu! Terima $1.000.',
    effects: [{ kind: 'money', amount: 1000 }],
  },
  {
    id: 'chest_2',
    deck: 'chest',
    text: 'You won second prize in a city raffle! Collect $500.',
    textId: 'Menang undian kedai kopi kota! Terima $500.',
    effects: [{ kind: 'money', amount: 500 }],
  },
  {
    id: 'chest_3',
    deck: 'chest',
    text: 'City sanitation & park fee. Pay $900 to Free Parking.',
    textId: 'Bayar iuran kebersihan kota. -$900 ke Parkir Bebas.',
    effects: [{ kind: 'toParkingPot', amount: 900 }],
  },
  {
    id: 'chest_4',
    deck: 'chest',
    text: 'It is your birthday! Collect $300 from every player.',
    textId: 'Selamat ulang tahun! Tiap pemain memberimu $300.',
    effects: [{ kind: 'collectFromEach', amount: 300 }],
  },
  {
    id: 'chest_5',
    deck: 'chest',
    text: 'Travel voucher refund arrived! Collect $800.',
    textId: 'Refund liburan cair! Terima +$800.',
    effects: [{ kind: 'money', amount: 800 }],
  },
  {
    id: 'chest_6',
    deck: 'chest',
    text: 'Hospital & dental clinic bill. Pay $1,200.',
    textId: 'Biaya klinik & rumah sakit. Bayar -$1.200.',
    effects: [{ kind: 'money', amount: -1200 }],
  },
  {
    id: 'chest_7',
    deck: 'chest',
    text: 'Holiday savings fund matures! Collect $2,000.',
    textId: 'Tabungan berjangka jatuh tempo! Terima +$2.000.',
    effects: [{ kind: 'money', amount: 2000 }],
  },
  {
    id: 'chest_8',
    deck: 'chest',
    text: 'Get Out of Jail Free! Keep this card until needed.',
    textId: 'Kamu mendapat Kartu Bebas Penjara! Simpan untuk dipakai nanti.',
    effects: [{ kind: 'jailFree' }],
  },
  {
    id: 'chest_9',
    deck: 'chest',
    text: 'City transit maintenance fee. Pay $600 to Free Parking.',
    textId: 'Biaya perawatan kendaraan kota. -$600 ke Parkir Bebas.',
    effects: [{ kind: 'toParkingPot', amount: 600 }],
  },
  {
    id: 'chest_10',
    deck: 'chest',
    text: 'Won first place in the world architecture contest! Collect $750.',
    textId: 'Juara lomba arsitektur kota! Terima +$750.',
    effects: [{ kind: 'money', amount: 750 }],
  },
  {
    id: 'chest_11',
    deck: 'chest',
    text: 'Annual income tax refund! Collect $1,500.',
    textId: 'Pengembalian pajak tahunan! Terima +$1.500.',
    effects: [{ kind: 'money', amount: 1500 }],
  },
  {
    id: 'chest_12',
    deck: 'chest',
    text: 'Creative business grant! Collect $1,000 & 1 random Item!',
    textId: 'Subsidi usaha kreatif! Terima +$1.000 & 1 Item Acak!',
    effects: [{ kind: 'money', amount: 1000 }, { kind: 'grantItem' }],
  },
  {
    id: 'chest_13',
    deck: 'chest',
    text: 'Street repairs assessment: $250 per house, $850 per hotel.',
    textId: 'Asuransi bangunan: $250 per rumah, $850 per hotel.',
    effects: [{ kind: 'repairs', perHouse: 250, perHotel: 850 }],
  },
  {
    id: 'chest_14',
    deck: 'chest',
    text: 'Supply drop! Receive 1 random tactical Item.',
    textId: 'Kiriman paket suplai! Dapatkan 1 Item Acak.',
    effects: [{ kind: 'grantItem' }],
  },
  {
    id: 'chest_15',
    deck: 'chest',
    text: 'Bank paperwork late fee! Pay $500 into Free Parking.',
    textId: 'Denda administrasi bank! Bayar $500 ke Parkir Bebas.',
    effects: [{ kind: 'toParkingPot', amount: 500 }],
  },
  {
    id: 'chest_16',
    deck: 'chest',
    text: 'Sold rare gallery artwork to a collector! Collect $2,500.',
    textId: 'Jual karya seni langka ke kolektor! Terima +$2.500.',
    effects: [{ kind: 'money', amount: 2500 }],
  },
  // --- Chance (16 cards) ---
  {
    id: 'chance_1',
    deck: 'chance',
    text: 'Advance to START and collect $2,000 salary!',
    textId: 'Maju langsung menuju START & terima gaji $2.000!',
    effects: [{ kind: 'moveTo', tileId: START_TILE }],
  },
  {
    id: 'chance_2',
    deck: 'chance',
    text: 'Take the Express Train! Advance to the nearest Station (2x rent if owned).',
    textId: 'Naik kereta cepat! Menuju Stasiun terdekat (Sewa 2x jika dimiliki).',
    effects: [{ kind: 'moveNearestRail' }],
  },
  {
    id: 'chance_3',
    deck: 'chance',
    text: 'Go directly to Jail! Do not pass START, do not collect salary.',
    textId: 'Kena tilang! Langsung masuk Penjara tanpa melewati START!',
    effects: [{ kind: 'gotoJail' }],
  },
  {
    id: 'chance_4',
    deck: 'chance',
    text: 'Get Out of Jail Free! Keep this card until needed.',
    textId: 'Kamu mendapat Kartu Bebas Penjara!',
    effects: [{ kind: 'jailFree' }],
  },
  {
    id: 'chance_5',
    deck: 'chance',
    text: 'Detour ahead! Go back 3 spaces.',
    textId: 'Jalan sedang ditutup, mundur 3 langkah.',
    effects: [{ kind: 'move', steps: -3 }],
  },
  {
    id: 'chance_6',
    deck: 'chance',
    text: 'Caught a city express shuttle! Advance 3 spaces.',
    textId: 'Naik shuttle ekspres, maju 3 langkah!',
    effects: [{ kind: 'move', steps: 3 }],
  },
  {
    id: 'chance_7',
    deck: 'chance',
    text: 'Make general repairs on all properties: $300/house, $1,000/hotel.',
    textId: 'Renovasi umum properti: $300 per rumah, $1.000 per hotel.',
    effects: [{ kind: 'repairs', perHouse: 300, perHotel: 1000 }],
  },
  {
    id: 'chance_8',
    deck: 'chance',
    text: 'Speeding fine! Pay $450 into the Free Parking pot.',
    textId: 'Denda parkir & tilang! -$450 masuk ke Parkir Bebas.',
    effects: [{ kind: 'toParkingPot', amount: 450 }],
  },
  {
    id: 'chance_9',
    deck: 'chance',
    text: 'Express flight to New York (USA)! Collect salary if you pass START.',
    textId: 'Terbang ekspres menuju New York! Terima gaji jika melewati START.',
    effects: [{ kind: 'moveTo', tileId: 32 }],
  },
  {
    id: 'chance_10',
    deck: 'chance',
    text: 'Property stock dividend paid out! Collect $1,200.',
    textId: 'Dividen saham properti cair! Terima +$1.200.',
    effects: [{ kind: 'money', amount: 1200 }],
  },
  {
    id: 'chance_11',
    deck: 'chance',
    text: 'Luxury customs duty! Pay $1,000 into Free Parking.',
    textId: 'Bea cukai barang mewah! -$1.000 masuk ke Parkir Bebas.',
    effects: [{ kind: 'toParkingPot', amount: 1000 }],
  },
  {
    id: 'chance_12',
    deck: 'chance',
    text: 'Take a break at Free Parking and claim the pot!',
    textId: 'Santai menuju Parkir Bebas & ambil seluruh pot parkir!',
    effects: [{ kind: 'moveTo', tileId: FREE_PARKING_TILE }],
  },
  {
    id: 'chance_13',
    deck: 'chance',
    text: 'Advance to the nearest Utility (Electric Company or Water Works).',
    textId: 'Menuju Perusahaan Utilitas terdekat (Listrik atau Air).',
    effects: [{ kind: 'moveNearestUtility' }],
  },
  {
    id: 'chance_14',
    deck: 'chance',
    text: 'Elected Chairman of the Board! Pay each player $250.',
    textId: 'Terpilih jadi Ketua Dewan Kota! Bayar tiap pemain $250.',
    effects: [{ kind: 'payEach', amount: 250 }],
  },
  {
    id: 'chance_15',
    deck: 'chance',
    text: 'VIP ticket straight to Singapore!',
    textId: 'Tiket VIP langsung menuju Singapore!',
    effects: [{ kind: 'moveTo', tileId: 40 }],
  },
  {
    id: 'chance_16',
    deck: 'chance',
    text: 'Express courier delivered a mystery parcel! +1 random Item!',
    textId: 'Kurir mengantar paket kejutan! +1 Item Acak!',
    effects: [{ kind: 'grantItem' }],
  },
];

export const CHEST_CARDS = MONOPOLY_CARDS.filter((c) => c.deck === 'chest');
export const CHANCE_CARDS = MONOPOLY_CARDS.filter((c) => c.deck === 'chance');

export const CARD_BY_ID = new Map(MONOPOLY_CARDS.map((c) => [c.id, c]));

// ---------------------------------------------------------------------------
// Formatting helper
// ---------------------------------------------------------------------------

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

/** Compact money for board deeds & HUD pills, e.g. 15000 -> "$15K", 600 -> "$600". */
export function formatMoneyShort(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(abs % 1_000 === 0 ? 0 : 1)}K`;
  return `${sign}$${abs}`;
}

// ---------------------------------------------------------------------------
// Zama FHEVM Cipher Vault thematic board overlays (40-tile 1:1 mapping)
// ---------------------------------------------------------------------------

export const ZAMA_VAULT_GROUP_NAMES: Record<string, string> = {
  g1: 'Lattice Genesis',
  g2: 'Cipher Edge',
  g3: 'ACL Citadel',
  g4: 'Relayer Row',
  g5: 'KMS Enclave',
  g6: 'Coprocessor Core',
  g7: 'ERC-7984 Treasury',
  g8: 'Cipher Mainnet Heights',
};

export interface ZamaTileLabel {
  name: string;
  subtitle: string;
  badge: string;
}

export const ZAMA_VAULT_TILE_LABELS: Record<number, ZamaTileLabel> = {
  1: { name: 'GENESIS', subtitle: '+$2K cDOD', badge: 'FHE' },
  2: { name: 'Cipher Alley', subtitle: 'TFHE-RS', badge: 'L1' },
  3: { name: 'Mystery Vault', subtitle: 'euint8', badge: 'VAULT' },
  4: { name: 'Lattice Lane', subtitle: 'LWE RING', badge: 'L2' },
  5: { name: 'HCU Fee', subtitle: 'COPROCESSOR', badge: 'HCU' },
  6: { name: 'Sepolia Relayer', subtitle: 'RPC NODE', badge: 'R1' },
  7: { name: 'Cipher Auction', subtitle: 'VICKREY', badge: 'FHE' },
  8: { name: 'Nonce Terrace', subtitle: 'ZK-POK', badge: 'E1' },
  9: { name: 'ACL Keymaster', subtitle: 'AUDIT LAB', badge: 'ACL' },
  10: { name: 'Ciphertext Strip', subtitle: 'HANDLE', badge: 'E2' },
  11: { name: 'KEY LOCK', subtitle: 'AUDIT / VISIT', badge: 'LOCK' },
  12: { name: 'AllowThis Court', subtitle: 'ACL GATE', badge: 'A1' },
  13: { name: 'Coprocessor Grid', subtitle: 'FHEVM EXEC', badge: 'CPU' },
  14: { name: 'Transient Plaza', subtitle: 'EPHEMERAL', badge: 'A2' },
  15: { name: 'Zero-Leak Quay', subtitle: 'SELECT()', badge: 'A3' },
  16: { name: 'Gateway 10901', subtitle: 'GATEWAY BRIDGE', badge: 'R2' },
  17: { name: 'Mystery Vault', subtitle: 'euint8', badge: 'VAULT' },
  18: { name: 'Relayer Square', subtitle: 'EIP-712', badge: 'K1' },
  19: { name: 'Decrypt Arcade', subtitle: 'USER KEY', badge: 'K2' },
  20: { name: 'FHE Arena', subtitle: 'CHALLENGE', badge: 'ARENA' },
  21: { name: 'VAULT POT', subtitle: 'TAX REBATE', badge: 'POT' },
  22: { name: 'KMS Quorum', subtitle: 'THRESHOLD', badge: 'M1' },
  23: { name: 'Cipher Chance', subtitle: 'RAND8', badge: 'RAND' },
  24: { name: 'Proof Boulevard', subtitle: 'CHECKSIG', badge: 'M2' },
  25: { name: 'Sepolia Node', subtitle: 'CHAIN 11155111', badge: 'R3' },
  26: { name: 'Bootstrap Ave', subtitle: 'TFHE CORE', badge: 'C1' },
  27: { name: 'FHE Arena', subtitle: 'CHALLENGE', badge: 'ARENA' },
  28: { name: 'Blind Select Row', subtitle: 'NO ORACLE', badge: 'C2' },
  29: { name: 'KMS Oracle Plant', subtitle: 'SIGNER NET', badge: 'KMS' },
  30: { name: 'Encrypted Loop', subtitle: 'COPROC', badge: 'C3' },
  31: { name: 'ACL VIOLATION', subtitle: 'TO KEY LOCK', badge: 'DENY' },
  32: { name: 'cDOD Mint Spire', subtitle: 'ERC-7984', badge: 'T1' },
  33: { name: 'cUSDT Reserve', subtitle: 'SEASON 5', badge: 'T2' },
  34: { name: 'Mystery Vault', subtitle: 'euint8', badge: 'VAULT' },
  35: { name: 'FHEVM Express', subtitle: 'L1 RELAY', badge: 'R4' },
  36: { name: 'Cipher Chance', subtitle: 'RAND8', badge: 'RAND' },
  37: { name: 'FHE Arena', subtitle: 'CHALLENGE', badge: 'ARENA' },
  38: { name: 'Cipher Citadel', subtitle: 'PROTOCOL', badge: 'Z1' },
  39: { name: 'Vault Audit Tax', subtitle: 'TREASURY', badge: 'TAX' },
  40: { name: 'Mainnet Heights', subtitle: 'FHEVM S5', badge: 'Z2' },
};

export function getZamaTileLabel(tileId: number): ZamaTileLabel | undefined {
  return ZAMA_VAULT_TILE_LABELS[tileId];
}
