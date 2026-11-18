/**
 * DodMono — Monopoly Doodle Edition tile generator.
 *
 * Emits the fixed 100-tile looping Monopoly board: corner specials
 * (START / Penjara / Parkir Bebas / Pergi ke Penjara), 40 streets in 10 color
 * groups, 4 stations, 4 utilities, chance & chest card tiles, tax tiles,
 * 8 minigame arena tiles, and scenic "warung" flavor tiles.
 *
 * Everything is derived from the tables in content/monopolyData.ts so the
 * generator, engine, and renderer can never drift apart.
 */

import {
  CHALLENGE_TILES,
  CHANCE_TILES,
  CHEST_TILES,
  FREE_PARKING_TILE,
  GO_TO_JAIL_TILE,
  JAIL_TILE,
  PROPERTIES,
  START_TILE,
  TAX_TILES,
  getScenicName,
} from '../content/monopolyData.js';
import type {
  ChallengeArchetype,
  ChallengeMode,
  ChallengePenalty,
  ChallengeReward,
  Tile,
} from '../types.js';
import { SeededRng, hashSeed } from '../rng.js';
import { PLAYABLE_TILE_ARCHETYPES } from '../content/archetypes.js';
import { getZoneForTile } from '../engine/boardUtils.js';

export const DEFAULT_TILE_GENERATOR_SEED = 20261113;

/** Doodle-flavored titles per tile kind, varied by tile id for freshness. */
const KIND_TITLES: Record<string, string[]> = {
  start: ['Garis Start Ceria'],
  jail: ['Penjara Coretan', 'Bui Doodle', 'Sel Kertas Manis'],
  free_parking: ['Parkir Bebas Santai', "Warung Istirahat Rame"],
  goto_jail: ['Gerbang Ngutil!', 'Pos Polisi Doodle', 'Zona Tertangkap!'],
  chance: ['Kesempatan Kilat!', 'Kartu Kejutan Kesempatan', 'Rodah Kesempatan', 'Kesempatan Emas!'],
  chest: ['Kas Umum Doodle', 'Peti Kas Lucu', 'Peti Harta Karun', 'Kas Kampung'],
  tax: ['Pos Pajak', 'Bayar Pajak!', 'Kantor Pajak Mini'],
  scenic: ['Pojok Santai', 'Warung Legendaris', 'Sudut Bersantai'],
  challenge: ['Arena Tantangan!', 'Panggung Minigame', 'Arena Duel Doodle'],
  rail: ['Stasiun Doodle'],
  utility: ['Perusahaan Kota'],
  street: ['Properti Doodle'],
};

function pickTitle(kind: string, tileId: number): string {
  const pool = KIND_TITLES[kind] ?? ['Petak Doodle'];
  return pool[tileId % pool.length];
}

function zoneDifficulty(tileId: number): number {
  const zone = getZoneForTile(tileId);
  return zone === 'taman_permen' ? 1 : zone === 'hutan_ngantuk' ? 2 : zone === 'gunung_es' ? 3 : 4;
}

function buildChallengeTile(tileId: number, archetype: ChallengeArchetype): Tile {
  const difficulty = zoneDifficulty(tileId);
  const mode: ChallengeMode = archetype === 'quick_duel' ? 'duel' : 'solo';
  const rewardMoney = difficulty === 1 ? 300 : difficulty === 2 ? 500 : difficulty === 3 ? 800 : 1200;

  const reward: ChallengeReward = {
    money: rewardMoney,
    bonusType: difficulty >= 3 ? 'extra_dice' : 'none',
    bonusValue: 1,
  };
  const penalty: ChallengePenalty =
    difficulty >= 3
      ? { type: 'skip_turn', value: 1 }
      : { type: 'retreat', value: 300 + difficulty * 150 };

  const flavor =
    mode === 'duel'
      ? 'Tantang satu lawan di arena kertas! Yang paling jago bawa pulang hadiah!'
      : 'Tunjukkan skillmu di arena doodle ini dan bawa pulang hadiah uang!';

  return {
    id: tileId,
    kind: 'challenge',
    archetype,
    mode,
    difficulty,
    title: pickTitle('challenge', tileId),
    flavorText: flavor,
    params: {},
    reward,
    penalty,
  };
}

/**
 * Generates the fixed Monopoly board tiles.
 * The board layout parameter is accepted for API compatibility with the
 * previous generator (zones are still used for difficulty scaling).
 */
export function generateTiles(_board: import('../types.js').BoardLayout, seed = DEFAULT_TILE_GENERATOR_SEED): Tile[] {
  void seed;
  const tiles: Tile[] = [];

  // Assign challenge archetypes deterministically: one seeded shuffle of the
  // playable deck dealt across the 8 arena tiles (all different per epoch).
  const challengeRng = new SeededRng(hashSeed(DEFAULT_TILE_GENERATOR_SEED, 'arena_deck'));
  const arenaDeck = challengeRng.shuffle([...PLAYABLE_TILE_ARCHETYPES]);

  const challengeArchetypeByTile = new Map<number, ChallengeArchetype>();
  CHALLENGE_TILES.forEach((tileId, idx) => {
    challengeArchetypeByTile.set(tileId, arenaDeck[idx % arenaDeck.length]);
  });

  const propertyByTile = new Map(PROPERTIES.map((p) => [p.tileId, p]));

  for (let tileId = 1; tileId <= 100; tileId++) {
    if (tileId === START_TILE) {
      tiles.push({
        id: tileId,
        kind: 'start',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: 'Garis Start Ceria',
        flavorText: 'Lewati atau mendarat di sini dan terima gaji Rp2.000!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    if (tileId === JAIL_TILE) {
      tiles.push({
        id: tileId,
        kind: 'jail',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: pickTitle('jail', tileId),
        flavorText: 'Sekadar mampir? Bersantailah. Tapi kalau tertangkap, inilah rumahmu baru!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    if (tileId === FREE_PARKING_TILE) {
      tiles.push({
        id: tileId,
        kind: 'free_parking',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: pickTitle('free_parking', tileId),
        flavorText: 'Mendarat di sini dan gundas seluruh isi kas denda!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    if (tileId === GO_TO_JAIL_TILE) {
      tiles.push({
        id: tileId,
        kind: 'goto_jail',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: pickTitle('goto_jail', tileId),
        flavorText: 'Awas! Langsung meluncur ke penjara tanpa mendapat gaji!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    const challengeArchetype = challengeArchetypeByTile.get(tileId);
    if (challengeArchetype) {
      tiles.push(buildChallengeTile(tileId, challengeArchetype));
      continue;
    }

    const prop = propertyByTile.get(tileId);
    if (prop) {
      tiles.push({
        id: tileId,
        kind: prop.kind,
        propertyId: prop.propertyId,
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: prop.name,
        flavorText:
          prop.kind === 'street'
            ? 'Properti doodle siap dibeli — kumpulkan satu grup warna untuk bangun rumah!'
            : prop.kind === 'rail'
              ? 'Stasiun strategis: sewanya naik seiring jumlah stasiunmu!'
              : 'Perusahaan kota: sewa mengikuti hasil lemparan dadu!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    if (CHANCE_TILES.includes(tileId)) {
      tiles.push({
        id: tileId,
        kind: 'chance',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: pickTitle('chance', tileId),
        flavorText: 'Tarik satu kartu Kesempatan — untung atau rugi, siapa yang tahu!',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    if (CHEST_TILES.includes(tileId)) {
      tiles.push({
        id: tileId,
        kind: 'chest',
        archetype: 'start',
        mode: 'solo',
        difficulty: 1,
        title: pickTitle('chest', tileId),
        flavorText: 'Peti Kas Umum terbuka! Bisa bonus, bisa juga tagihan mengejutkan.',
        params: {},
        reward: { money: 0, bonusType: 'none' },
        penalty: { type: 'none' },
      });
      continue;
    }

    // Everything else: scenic warung tiles (tax tiles are also caught by the
    // data table below so they keep their own kind).
    tiles.push({
      id: tileId,
      kind: 'scenic',
      archetype: 'start',
      mode: 'solo',
      difficulty: 1,
      title: getScenicName(tileId),
      flavorText: 'Pojok santai penuh cerita — kejadian kecil menanti!',
      params: {},
      reward: { money: 0, bonusType: 'none' },
      penalty: { type: 'none' },
    });
  }

  // Tax tiles override any generic assignment (defensive: keeps kinds exact).
  for (const tile of tiles) {
    if (TAX_TILES_SET.has(tile.id)) {
      tile.kind = 'tax';
      tile.title = pickTitle('tax', tile.id);
      tile.flavorText = 'Musim pajak doodle! Bayar ke kas denda parkir bebas.';
    }
  }

  return tiles;
}

const TAX_TILES_SET = new Set(Object.keys(TAX_TILES).map(Number));

/** Legacy no-op kept for API compatibility (Monopoly boards have no ladders). */
export function validateGeneratedTiles(tiles: Tile[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const ids = new Set<number>();
  for (const tile of tiles) {
    if (ids.has(tile.id)) errors.push(`Duplicate tile id ${tile.id}`);
    ids.add(tile.id);
  }
  for (let i = 1; i <= 100; i++) {
    if (!ids.has(i)) errors.push(`Missing tile ${i}`);
  }
  return { valid: errors.length === 0, errors };
}
