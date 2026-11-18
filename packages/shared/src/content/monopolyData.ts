/**
 * DodMono — Monopoly Doodle Edition
 * Data inti papan Monopoly: grup warna, properti, stasiun, perusahaan,
 * kartu Kesempatan/Kas Umum, dan konstanta ekonomi.
 * Semua nilai uang dalam Rupiah (doodle-scale).
 */

export const START_TILE = 1;
export const JAIL_TILE = 26;
export const FREE_PARKING_TILE = 51;
export const GO_TO_JAIL_TILE = 76;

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
  g1: { id: 'g1', name: 'Gang Melati', hex: '#B08968', houseCost: 500 },
  g2: { id: 'g2', name: 'Pasar Teratai', hex: '#7CC6FE', houseCost: 500 },
  g3: { id: 'g3', name: 'Perum Sakura', hex: '#FF8FB1', houseCost: 1000 },
  g4: { id: 'g4', name: 'Kampung Jeruk', hex: '#FF9F5A', houseCost: 1000 },
  g5: { id: 'g5', name: 'Warung Rasa', hex: '#E63946', houseCost: 1000 },
  g6: { id: 'g6', name: 'Blok Pisang', hex: '#FFD166', houseCost: 1500 },
  g7: { id: 'g7', name: 'Hutan Cemara', hex: '#6EE7B7', houseCost: 1500 },
  g8: { id: 'g8', name: 'Pantai Karang', hex: '#3A86C8', houseCost: 2000 },
  g9: { id: 'g9', name: 'Bukit Lavender', hex: '#B69CFF', houseCost: 2000 },
  g10: { id: 'g10', name: 'Istana Mentari', hex: '#F4C430', houseCost: 2000 },
};

export type PropertyKind = 'street' | 'rail' | 'utility';

export interface PropertyDef {
  propertyId: string;
  tileId: number;
  kind: PropertyKind;
  name: string;
  groupId?: string; // street only
  price: number;
  /** street: [base, 1 rumah, 2 rumah, 3 rumah, 4 rumah, hotel] */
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
  g9: [4000, 20000, 55000, 120000, 150000, 180000],
  g10: [5000, 25000, 70000, 150000, 190000, 220000],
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
  g9: 3600,
  g10: 4000,
};

const GROUP_TILES: Record<string, number[]> = {
  g1: [2, 4, 6, 8],
  g2: [12, 14, 16, 19],
  g3: [27, 28, 30, 31],
  g4: [34, 35, 38, 39],
  g5: [52, 53, 55, 56],
  g6: [58, 59, 62, 63],
  g7: [66, 67, 68, 70],
  g8: [77, 78, 80, 82],
  g9: [84, 85, 87, 88],
  g10: [91, 93, 96, 98],
};

const STREET_NAMES: Record<string, string[]> = {
  g1: ['Gang Melati', 'Gang Mawar', 'Gang Anggrek', 'Gang Flamboyan'],
  g2: ['Pasar Teratai', 'Pasar Kupu-Kupu', 'Pasar Pinus', 'Pasar Melon'],
  g3: ['Perum Sakura', 'Perum Tulip', 'Perum Krisan', 'Perum Daisy'],
  g4: ['Jalan Jeruk', 'Jalan Pepaya', 'Jalan Mangga', 'Jalan Salak'],
  g5: ['Warung Rasa', 'Warung Sambal', 'Warung Nasi', 'Warung Es Teh'],
  g6: ['Blok Pisang', 'Blok Nanas', 'Blok Durian', 'Blok Rambutan'],
  g7: ['Hutan Cemara', 'Hutan Bambu', 'Hutan Pakis', 'Hutan Meranti'],
  g8: ['Pantai Karang', 'Pantai Lagoon', 'Pantai Ombak', 'Pantai Senja'],
  g9: ['Bukit Lavender', 'Bukit Anggur', 'Bukit Melati', 'Bukit Timur'],
  g10: ['Kastil Awan', 'Menara Pelangi', 'Istana Kaca', 'Istana Mentari'],
};

const RAIL_TILES = [15, 37, 61, 97];
const UTILITY_TILES = [10, 32, 79, 89];
export { RAIL_TILES, UTILITY_TILES };
const RAIL_NAMES = ['Stasiun Utara', 'Stasiun Selatan', 'Stasiun Timur', 'Stasiun Barat'];
const RAIL_PRICE = 2000;
const RAIL_RENTS = [2500, 5000, 10000, 20000];

const UTILITY_NAMES = ['Perusahaan Air', 'Perusahaan Listrik', 'Kabel Internet', 'Pom Gas Kota'];
const UTILITY_PRICE = 1500;

function buildProperties(): PropertyDef[] {
  const list: PropertyDef[] = [];
  for (const groupId of Object.keys(GROUP_TILES)) {
    const tiles = GROUP_TILES[groupId];
    const names = STREET_NAMES[groupId];
    tiles.forEach((tileId, idx) => {
      list.push({
        propertyId: `prop_${tileId}`,
        tileId,
        kind: 'street',
        name: names[idx],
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
  21: 1000,
  41: 1500,
  65: 2000,
  92: 2000,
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

export const SCENIC_TILES: number[] = [
  11, 22, 23, 24, 25, 43, 44, 46, 47, 48, 49, 50, 72, 73, 74, 75, 100,
];

const SCENIC_BY_TILE = new Map<number, string>(SCENIC_TILES.map((t, i) => [t, SCENIC_NAMES[i % SCENIC_NAMES.length]]));

export function getScenicName(tileId: number): string {
  return SCENIC_BY_TILE.get(tileId) ?? 'Pojok Santai';
}

// ---------------------------------------------------------------------------
// Challenge arena tiles (minigame tiles)
// ---------------------------------------------------------------------------

export const CHALLENGE_TILES: number[] = [7, 18, 36, 45, 60, 71, 86, 94];

// ---------------------------------------------------------------------------
// Chance / Chest tile positions
// ---------------------------------------------------------------------------

export const CHANCE_TILES: number[] = [3, 17, 33, 42, 57, 69, 83, 95, 99];
export const CHEST_TILES: number[] = [9, 13, 20, 29, 40, 54, 64, 81, 90];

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
  effects: CardEffect[];
}

export const MONOPOLY_CARDS: readonly MonopolyCard[] = [
  // --- Kas Umum (chest - 16 kartu) ---
  { id: 'chest_1', deck: 'chest', text: 'Utang kas jadul dibayar balik! +Rp1.000', effects: [{ kind: 'money', amount: 1000 }] },
  { id: 'chest_2', deck: 'chest', text: 'Menang undian warung kopi! +Rp500', effects: [{ kind: 'money', amount: 500 }] },
  { id: 'chest_3', deck: 'chest', text: 'Bayar iuran kebersihan kota doodle. -Rp900', effects: [{ kind: 'toParkingPot', amount: 900 }] },
  { id: 'chest_4', deck: 'chest', text: 'Ulang tahunmu! Tiap pemain kasih kado Rp300', effects: [{ kind: 'collectFromEach', amount: 300 }] },
  { id: 'chest_5', deck: 'chest', text: 'Pulang liburan, dompet lama ketemu +Rp800', effects: [{ kind: 'money', amount: 800 }] },
  { id: 'chest_6', deck: 'chest', text: 'Biaya klinik gigi doodle. -Rp1.200', effects: [{ kind: 'money', amount: -1200 }] },
  { id: 'chest_7', deck: 'chest', text: 'Hadiah tabungan berjangka cair! +Rp2.000', effects: [{ kind: 'money', amount: 2000 }] },
  { id: 'chest_8', deck: 'chest', text: 'Kamu dapat Kartu Bebas Penjara!', effects: [{ kind: 'jailFree' }] },
  { id: 'chest_9', deck: 'chest', text: 'Servis sepeda & ganti rem. -Rp600', effects: [{ kind: 'toParkingPot', amount: 600 }] },
  { id: 'chest_10', deck: 'chest', text: 'Juara lomba sketsa kota! +Rp750', effects: [{ kind: 'money', amount: 750 }] },
  { id: 'chest_11', deck: 'chest', text: 'Pengembalian pajak tahunan! +Rp1.500', effects: [{ kind: 'money', amount: 1500 }] },
  { id: 'chest_12', deck: 'chest', text: 'Subsidi koperasi kreatif! +Rp1.000 & 1 Item Acak!', effects: [{ kind: 'money', amount: 1000 }, { kind: 'grantItem' }] },
  { id: 'chest_13', deck: 'chest', text: 'Asuransi bangunan: Rp250/rumah, Rp850/hotel.', effects: [{ kind: 'repairs', perHouse: 250, perHotel: 850 }] },
  { id: 'chest_14', deck: 'chest', text: 'Pulihkan energi! Dapatkan 1 Item Acak.', effects: [{ kind: 'grantItem' }] },
  { id: 'chest_15', deck: 'chest', text: 'Salah isi formulir bank! Bayar denda Rp500 ke Parkir Bebas.', effects: [{ kind: 'toParkingPot', amount: 500 }] },
  { id: 'chest_16', deck: 'chest', text: 'Jual lukisan langka ke kolektor! +Rp2.500', effects: [{ kind: 'money', amount: 2500 }] },
  // --- Kesempatan (chance - 16 kartu) ---
  { id: 'chance_1', deck: 'chance', text: 'Maju terus menuju START & terima gaji!', effects: [{ kind: 'moveTo', tileId: START_TILE }] },
  { id: 'chance_2', deck: 'chance', text: 'Naik kereta cepat! Menuju stasiun terdekat (Sewa 2x jika dimiliki).', effects: [{ kind: 'moveNearestRail' }] },
  { id: 'chance_3', deck: 'chance', text: 'Kena tilang kertas! Langsung masuk Penjara!', effects: [{ kind: 'gotoJail' }] },
  { id: 'chance_4', deck: 'chance', text: 'Kamu dapat Kartu Bebas Penjara!', effects: [{ kind: 'jailFree' }] },
  { id: 'chance_5', deck: 'chance', text: 'Kehujanan deras, mundur 3 langkah.', effects: [{ kind: 'move', steps: -3 }] },
  { id: 'chance_6', deck: 'chance', text: 'Naik ojek doodle, maju 3 langkah!', effects: [{ kind: 'move', steps: 3 }] },
  { id: 'chance_7', deck: 'chance', text: 'Renovasi umum! Rp300 per rumah, Rp1.000 per hotel.', effects: [{ kind: 'repairs', perHouse: 300, perHotel: 1000 }] },
  { id: 'chance_8', deck: 'chance', text: 'Denda parkir liar. -Rp450 masuk ke Parkir Bebas', effects: [{ kind: 'toParkingPot', amount: 450 }] },
  { id: 'chance_9', deck: 'chance', text: 'Terbang ekspres ke Bukit Lavender!', effects: [{ kind: 'moveTo', tileId: 84 }] },
  { id: 'chance_10', deck: 'chance', text: 'Dividen saham properti cair! +Rp1.200', effects: [{ kind: 'money', amount: 1200 }] },
  { id: 'chance_11', deck: 'chance', text: 'Pajak barang mewah masuk ke Parkir Bebas. -Rp1.000', effects: [{ kind: 'toParkingPot', amount: 1000 }] },
  { id: 'chance_12', deck: 'chance', text: 'Santai dulu, menuju Parkir Bebas & ambil celengan pot!', effects: [{ kind: 'moveTo', tileId: FREE_PARKING_TILE }] },
  { id: 'chance_13', deck: 'chance', text: 'Cek tagihan utilitas terdekat! Menuju Perusahaan terdekat.', effects: [{ kind: 'moveNearestUtility' }] },
  { id: 'chance_14', deck: 'chance', text: 'Terpilih jadi Ketua RT! Traktir tiap pemain Rp250.', effects: [{ kind: 'payEach', amount: 250 }] },
  { id: 'chance_15', deck: 'chance', text: 'Jalan pintas VIP menuju Istana Mentari!', effects: [{ kind: 'moveTo', tileId: 98 }] },
  { id: 'chance_16', deck: 'chance', text: 'Kurir mengantar paket kejutan! +1 Item Acak!', effects: [{ kind: 'grantItem' }] },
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
  return `${sign}Rp${abs.toLocaleString('id-ID')}`;
}

/** Compact money for HUD pills, e.g. 15000 -> "15rb". */
export function formatMoneyShort(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1)}jt`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs % 1_000 === 0 ? 0 : 1)}rb`;
  return `${sign}${abs}`;
}
