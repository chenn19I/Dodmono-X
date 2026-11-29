import type { CardEffect, MonopolyCard, PropertyDef, PropertyGroupDef, PropertyKind } from './content/monopolyData.js';

export type {
  CardEffect,
  MonopolyCard,
  PropertyDef,
  PropertyGroupDef,
  PropertyKind,
} from './content/monopolyData.js';

export type PawnId = 'kucing' | 'kodok' | 'bebek' | 'panda' | 'dino' | 'jamur';

export type PlayerColorId = 'pink' | 'kuning' | 'mint' | 'biru' | 'oranye' | 'ungu';

export const PLAYER_COLORS: Record<PlayerColorId, { name: string; hex: string }> = {
  pink: { name: 'Pink Permen', hex: '#FF8FB1' },
  kuning: { name: 'Kuning Mentega', hex: '#FFD166' },
  mint: { name: 'Mint Segar', hex: '#6EE7B7' },
  biru: { name: 'Biru Langit', hex: '#7CC6FE' },
  oranye: { name: 'Oranye Jeruk', hex: '#FF9F5A' },
  ungu: { name: 'Ungu Anggur', hex: '#B69CFF' },
};

export interface PawnMetaInfo {
  name: string;
  shortName: string;
  title: string;
  accessory: string;
  tagline: string;
  perkTitle: string;
  perkDesc: string;
}

export const PAWN_META: Record<PawnId, PawnMetaInfo> = {
  kucing: {
    name: 'Mochi si Kucing',
    shortName: 'Mochi',
    title: 'Kolektor Gaji',
    accessory: 'Pita Merah Muda & Lonceng',
    tagline: 'Meong gesit selalu tepat waktu terima gaji',
    perkTitle: 'Kaki Gesit',
    perkDesc: '+Rp300 ekstra setiap kali melewati atau mendarat di START.',
  },
  kodok: {
    name: 'Koko si Kodok',
    shortName: 'Koko',
    title: 'Pelompat Teratai',
    accessory: 'Topi Daun & Kuncup Kuning',
    tagline: 'Lompat jauh di atas daun teratai',
    perkTitle: 'Lompatan Kodok',
    perkDesc: 'Lemparan total 6 atau kurang memberi +1 langkah ekstra.',
  },
  bebek: {
    name: 'Wekwek si Bebek',
    shortName: 'Wekwek',
    title: 'Jagoan Pesta',
    accessory: 'Syal Polka & Jambul Cerah',
    tagline: 'Kwek kwek ceria penuh semangat duel',
    perkTitle: 'Semangat Pesta',
    perkDesc: '+Rp500 bonus tiap menang tantangan Duel atau Semua Main.',
  },
  panda: {
    name: 'Boba si Panda',
    shortName: 'Boba',
    title: 'Ahli Fokus Bambu',
    accessory: 'Kacamata Bulat & Tunas Bambu',
    tagline: 'Kalem menyeruput teh sambil mikir cepat',
    perkTitle: 'Santai Fokus',
    perkDesc: '+1.5 detik waktu ekstra untuk tantangan di gilirannya.',
  },
  dino: {
    name: 'Roro si Dino',
    shortName: 'Roro',
    title: 'Bos Kantin',
    accessory: 'Mahkota Emas & Ekor Spikes',
    tagline: 'Gahar tapi imut maksimal, langganan VIP kantin',
    perkTitle: 'Diskon Toko',
    perkDesc: 'Beli item di Toko Doodle cukup Rp3.000 saja.',
  },
  jamur: {
    name: 'Toady si Jamur',
    shortName: 'Toady',
    title: 'Pembawa Hoki',
    accessory: 'Topi Bintang Polkadot',
    tagline: 'Kecil-kecil bersinar bikin penjara terpesona',
    perkTitle: 'Aura Hoki',
    perkDesc: '+Rp400 keberuntungan setiap kali bebas dari penjara.',
  },
};

export type AccessoryId = 'none' | 'crown' | 'glasses' | 'scarf' | 'headset' | 'flower' | 'backpack';

export interface AccessoryMetaInfo {
  id: AccessoryId;
  name: string;
  shortName: string;
  description: string;
}

export const ACCESSORY_META: Record<AccessoryId, AccessoryMetaInfo> = {
  none: {
    id: 'none',
    name: 'Gaya Asli',
    shortName: 'Asli',
    description: 'Tampil dengan ciri khas bawaan karakter tanpa tambahan.',
  },
  crown: {
    id: 'crown',
    name: 'Mahkota Mini',
    shortName: 'Mahkota',
    description: 'Mahkota keemasan mungil untuk calon juragan properti.',
  },
  glasses: {
    id: 'glasses',
    name: 'Kacamata Bulat',
    shortName: 'Kacamata',
    description: 'Kacamata santai penuh gaya buat pecinta tantangan kuis.',
  },
  scarf: {
    id: 'scarf',
    name: 'Syal Rajut',
    shortName: 'Syal',
    description: 'Syal rajut hangat bergaris yang bikin langkah makin nyaman.',
  },
  headset: {
    id: 'headset',
    name: 'Headset Pastel',
    shortName: 'Headset',
    description: 'Headset gaming imut untuk fokus mendengarkan musik & ritme.',
  },
  flower: {
    id: 'flower',
    name: 'Jepit Bunga',
    shortName: 'Bunga',
    description: 'Kelopak bunga mekar ceria di atas kepala karakter.',
  },
  backpack: {
    id: 'backpack',
    name: 'Ransel Duit',
    shortName: 'Ransel',
    description: 'Tas petualang mini dengan gantungan koin keberuntungan.',
  },
};

export type ZoneId = 'taman_permen' | 'hutan_ngantuk' | 'gunung_es' | 'kastil_awan';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  startTile: number;
  endTile: number;
  accentColor: string;
  secondaryColor: string;
  description: string;
}

/** Legacy ladder/snake definitions — kept as empty arrays for board compat. */
export interface LadderDef {
  id: string;
  from: number;
  to: number;
}

export interface SnakeDef {
  id: string;
  from: number;
  to: number;
}

export interface BoardLayout {
  size: number;
  gridWidth: number;
  gridHeight: number;
  zones: ZoneDef[];
  ladders: LadderDef[];
  snakes: SnakeDef[];
}

export type ChallengeArchetype =
  | 'start'
  | 'tap_timing'
  | 'quick_quiz'
  | 'memory_doodle'
  | 'spam_tap'
  | 'swipe_dodge'
  | 'shadow_match'
  | 'quick_math'
  | 'word_scramble'
  | 'trace_line'
  | 'lucky_wheel'
  | 'stroop_color'
  | 'quick_duel'
  | 'gift_trap'
  | 'bubble_pop'
  | 'rhythm_clap'
  | 'color_count'
  | 'balance_bar'
  | 'pair_flip'
  | 'number_order'
  | 'odd_one_out'
  | 'pattern_next'
  | 'math_compare'
  | 'target_sum'
  | 'arrow_blitz'
  | 'cipher_auction'
  | 'acl_keymaster'
  | 'boss_doodle';

export type ChallengeMode = 'solo' | 'duel' | 'all_play';

export type BonusType = 'advance' | 'extra_dice' | 'shield' | 'none';
export type PenaltyType = 'retreat' | 'skip_turn' | 'none';

export interface ChallengeReward {
  money: number;
  bonusType: BonusType;
  bonusValue?: number;
}

export interface ChallengePenalty {
  type: PenaltyType;
  value?: number;
}

/** Kind of monopoly tile: determines what happens when a pawn lands on it. */
export type MonopolyTileKind =
  | 'start'
  | 'street'
  | 'rail'
  | 'utility'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'goto_jail'
  | 'free_parking'
  | 'challenge'
  | 'scenic';

export interface Tile {
  id: number;
  kind: MonopolyTileKind;
  /** Property reference for street/rail/utility tiles (tile id based). */
  propertyId?: string;
  /** Challenge arena fields — present on 'challenge' tiles only. */
  archetype?: ChallengeArchetype;
  mode?: ChallengeMode;
  difficulty?: number; // 1..4
  title?: string;
  flavorText?: string;
  params?: Record<string, unknown>;
  reward?: ChallengeReward;
  penalty?: ChallengePenalty;
}

export type ItemType =
  | 'shield'
  | 'golden_dice'
  | 'brake'
  | 'surprise'
  | 'magnet_star'
  | 'swap_turbo'
  | 'star_multiplier'
  | 'rival_brake';

export const ITEM_META: Record<ItemType, { name: string; description: string; icon: string }> = {
  shield: {
    name: 'Asuransi Sewa',
    description: 'Batalkan 1 pembayaran sewa berikutnya secara otomatis!',
    icon: 'shield',
  },
  golden_dice: {
    name: 'Dadu Emas',
    description: 'Lempar 2 pasang dadu, pilih pasangan terbaikmu!',
    icon: 'golden_dice',
  },
  brake: {
    name: 'Rem Mendadak',
    description: 'Batasi tiap dadu berikutnya maksimal angka 3.',
    icon: 'brake',
  },
  surprise: {
    name: 'Kotak Kejutan',
    description: 'Efek acak lucu sebelum melangkah!',
    icon: 'surprise',
  },
  magnet_star: {
    name: 'Magnet Rupiah',
    description: 'Tarik Rp1.500 dari pemain terkaya (atau +Rp1.500 bonus)!',
    icon: 'magnet_star',
  },
  swap_turbo: {
    name: 'Sepatu Turbo',
    description: 'Tambahkan +2 langkah ekstra pada lemparan dadu berikutnya!',
    icon: 'swap_turbo',
  },
  star_multiplier: {
    name: 'Kupon Untung',
    description: 'Hadiah uang tantangan giliran ini menjadi 2x lipat!',
    icon: 'star_multiplier',
  },
  rival_brake: {
    name: 'Jebakan Rem',
    description: 'Pasang Rem ke lawan terdepan agar tiap dadunya maksimal 3!',
    icon: 'rival_brake',
  },
};

export const SHOP_COST = 4000;
export const PESTA_SHOP_COST = 2500;
export const ZAMA_VAULT_SHOP_COST = 3000;

/** Returns the Toko Doodle cost for the given character pawn and mode preset. */
export function getPlayerShopCost(pawn: PawnId, rulePreset: GameModePreset = 'klasik'): number {
  const base =
    rulePreset === 'pesta_item'
      ? PESTA_SHOP_COST
      : rulePreset === 'zama_vault'
        ? ZAMA_VAULT_SHOP_COST
        : SHOP_COST;
  return pawn === 'dino' ? Math.max(500, base - 1000) : base;
}

/** Returns the cost to directly pick a specific tactical item from Toko Doodle. */
export function getItemDirectCost(pawn: PawnId, rulePreset: GameModePreset = 'klasik'): number {
  return getPlayerShopCost(pawn, rulePreset) + 500;
}

export type MarketEventId =
  | 'normal'
  | 'festival'
  | 'builder_boom'
  | 'tax_holiday'
  | 'rush_hour'
  | 'fhe_epoch_boom'
  | 'vickrey_surge'
  | 'zk_tax_shield'
  | 'kms_relay_rush';

export interface MarketEventState {
  id: MarketEventId;
  turnsRemaining: number;
}

export const MARKET_EVENT_META: Record<
  MarketEventId,
  {
    nameId: string;
    nameEn: string;
    descId: string;
    descEn: string;
    color: string;
  }
> = {
  normal: {
    nameId: 'Hari Biasa',
    nameEn: 'Normal Market',
    descId: 'Harga bangunan, pajak, dan sewa berjalan normal.',
    descEn: 'Property rents, taxes, and build costs are standard.',
    color: '#FFF9E8',
  },
  festival: {
    nameId: 'Festival Kota!',
    nameEn: 'City Festival!',
    descId: 'Gaji Start +50% & sewa jalan +25% selama 4 giliran!',
    descEn: 'Start salary +50% & street rents +25% for 4 turns!',
    color: '#FFE066',
  },
  builder_boom: {
    nameId: 'Diskon Tukang!',
    nameEn: 'Builder Boom!',
    descId: 'Biaya bangun rumah & hotel diskon 30%!',
    descEn: 'House & hotel construction cost 30% off!',
    color: '#7CE8B4',
  },
  tax_holiday: {
    nameId: 'Bebas Pajak!',
    nameEn: 'Tax Holiday!',
    descId: 'Tagihan petak pajak kota didiskon 50%!',
    descEn: 'City tax tiles are 50% off!',
    color: '#7CC6FE',
  },
  rush_hour: {
    nameId: 'Jam Sibuk Kota!',
    nameEn: 'Transit Rush Hour!',
    descId: 'Sewa Stasiun Kereta & Utilitas naik 1.5x lipat!',
    descEn: 'Station & Utility rents surged by 1.5x!',
    color: '#FF9F5A',
  },
  fhe_epoch_boom: {
    nameId: 'Boom Epoch FHE!',
    nameEn: 'FHE Epoch Boom!',
    descId: 'Gaji Genesis cDOD +50% & sewa distrik terenkripsi +25%!',
    descEn: 'Genesis cDOD salary +50% & confidential street rents +25%!',
    color: '#FFD208',
  },
  vickrey_surge: {
    nameId: 'Optimasi Vickrey!',
    nameEn: 'Vickrey Vault Boom!',
    descId: 'Biaya upgrade properti brankas didiskon 30%!',
    descEn: 'Confidential property build costs are 30% off!',
    color: '#34D399',
  },
  zk_tax_shield: {
    nameId: 'Perisai Pajak ZK!',
    nameEn: 'Zero-Knowledge Tax Shield!',
    descId: 'Tagihan petak pajak didiskon 50% oleh FHE Coprocessor!',
    descEn: 'Tax tiles are 50% off via FHE Coprocessor rebate!',
    color: '#38BDF8',
  },
  kms_relay_rush: {
    nameId: 'Lonjakan Relayer KMS!',
    nameEn: 'KMS Relayer Rush!',
    descId: 'Sewa Stasiun Relayer & Utilitas Coprocessor naik 1.5x!',
    descEn: 'Relayer Station & Coprocessor Utility rents surged 1.5x!',
    color: '#F59E0B',
  },
};

/** Returns extra challenge time budget (ms) granted by the character perk. */
export function getChallengeBonusDurationMs(pawn: PawnId): number {
  return pawn === 'panda' ? 1500 : 0;
}

export type BotDifficulty = 'santai' | 'pintar' | 'juara';

export type GameModePreset = 'klasik' | 'kilat' | 'pesta_item' | 'zama_vault';

export type EmoteId = 'jempol' | 'ketawa' | 'kaget' | 'nangis' | 'api' | 'mahkota';

export interface PlayerStats {
  rolls: number;
  challengesWon: number;
  challengesTotal: number;
  itemsUsed: number;
  propertiesBought: number;
  rentCollected: number;
  rentPaid: number;
  jailTrips: number;
}

export interface Player {
  id: string;
  name: string;
  pawn: PawnId;
  color: PlayerColorId;
  accessory?: AccessoryId;
  position: number; // 1..40 (looping board)
  money: number;
  items: ItemType[]; // max 2
  shields: number;   // active insurance charges (cancels 1 rent payment)
  skipTurns: number;
  jailTurns: number; // > 0 means currently jailed (counts down per failed attempt)
  jailFreeCards: number;
  bankrupt: boolean;
  consecutiveDoubles: number;
  consecutivePenalties: number;
  challengeStreak: number;
  extraRollsPending: number;
  activeGoldenDice: boolean;
  activeBrake: boolean;
  activeTurbo: boolean;
  activeDoubleMoney?: boolean;
  mission?: MatchMission;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  connected: boolean;
  ready: boolean;
  disconnectedAt?: number;
  stats: PlayerStats;
}

export type GamePhase =
  | 'LOBBY'
  | 'STARTING'
  | 'TURN_BEGIN'
  | 'TRADE_OFFER'
  | 'ROLL'
  | 'MOVE'
  | 'TILE_CHECK'
  | 'BUY_DECISION'
  | 'AUCTION'
  | 'CHALLENGE'
  | 'APPLY_RESULT'
  | 'EXTRA_ROLL'
  | 'TURN_END'
  | 'GAME_OVER';

export interface ChallengeInputLog {
  startedAt: number;
  completedAt: number;
  reactionMs?: number;
  tapTimestamps?: number[];
  answerIndex?: number;
  answerText?: string;
  sequenceIndices?: number[];
  pathAccuracy?: number;
  hitsTaken?: number;
  needlePos?: number;
  duelOpponentId?: string;
  bossStagesPassed?: number;
  extra?: Record<string, unknown>;
}

export interface ChallengeSubmission {
  playerId: string;
  claimedSuccess: boolean;
  score: number;
  inputLog: ChallengeInputLog;
}

export interface ActiveChallenge {
  tileId: number;
  archetype: ChallengeArchetype;
  mode: ChallengeMode;
  difficulty: number;
  title: string;
  flavorText: string;
  seed: number;
  params: Record<string, unknown>;
  reward: ChallengeReward;
  penalty: ChallengePenalty;
  ownerPlayerId: string;
  opponentId?: string; // for duel
  awaitingDuelPick?: boolean;
  participantIds: string[];
  submissions: Record<string, ChallengeSubmission>;
  deadlineAt: number;
  durationMs: number;
}

export interface PendingRoll {
  playerId: string;
  /** Pair sums. Normally length 1; length 2 when golden dice (two pairs). */
  diceValues: number[];
  /** Raw pairs: [[d1, d2], [d1, d2]?] */
  dicePairs: number[][];
  chosenValue?: number;
  usedBrake: boolean;
  usedGoldenDice: boolean;
  usedTurbo?: boolean;
}

export interface OwnedPropertyState {
  ownerId: string;
  houses: number; // 0..4 houses, 5 = hotel
  mortgaged: boolean;
}

export interface ActiveAuction {
  tileId: number;
  currentBid: number;
  currentLeaderId: string | null;
  minStep: number;
  passedIds: string[];
  nextActorId: string;
}

export interface PendingTradeOffer {
  id: string;
  proposerId: string;
  targetId: string;
  offerCash: number;
  offerTiles: number[];
  offerJailCards: number;
  requestCash: number;
  requestTiles: number[];
  requestJailCards: number;
  createdAt: number;
  expiresAt: number;
}

export interface MatchMission {
  kind: MatchMissionKind;
  progress: number;
  target: number;
  completed: boolean;
}

export type MatchMissionKind = 'buy_3' | 'win_3' | 'streak_2' | 'use_2_items';

export interface PodiumEntry {
  rank: number;
  playerId: string;
  name: string;
  pawn: PawnId;
  color: PlayerColorId;
  accessory?: AccessoryId;
  position: number;
  money: number;
  netWorth: number;
  isWinner: boolean;
}

export interface GameState {
  stateVersion: number;
  matchSeed: number;
  rulePreset: GameModePreset;
  eventSeq: number;
  turnNumber: number;
  turnLimit: number;
  phase: GamePhase;
  board: BoardLayout;
  players: Player[];
  turnOrder: string[];
  currentTurnIndex: number;
  pendingRoll: PendingRoll | null;
  activeChallenge: ActiveChallenge | null;
  activeAuction: ActiveAuction | null;
  pendingTrade: PendingTradeOffer | null;
  /** Ownership map keyed by tileId. */
  properties: Record<number, OwnedPropertyState>;
  parkingPot: number;
  marketEvent?: MarketEventState;
  /** Shuffled deck card ids, cycled with deckPos. */
  decks: { chance: string[]; chest: string[] };
  deckPos: { chance: number; chest: number };
  turnDeadlineAt: number | null;
  winnerId: string | null;
  podium: PodiumEntry[];
}

export interface ChallengeParticipantOutcome {
  playerId: string;
  success: boolean;
  score: number;
  rank: number;
  reason?: string;
}

export type MoneyChangeReason =
  | 'salary'
  | 'rent'
  | 'tax'
  | 'card'
  | 'scenic'
  | 'shop'
  | 'item'
  | 'challenge'
  | 'auction'
  | 'purchase'
  | 'jail'
  | 'build'
  | 'mortgage'
  | 'trade'
  | 'mission'
  | 'parking'
  | 'duel'
  | 'allplay'
  | 'liquidation';

export type GameEvent =
  | {
      type: 'GameStarted';
      seq: number;
      matchSeed: number;
      turnOrder: string[];
      firstPlayerId: string;
    }
  | {
      type: 'TurnStarted';
      seq: number;
      playerId: string;
      turnNumber: number;
    }
  | {
      type: 'TurnSkipped';
      seq: number;
      playerId: string;
      reason: string;
    }
  | {
      type: 'DiceRolled';
      seq: number;
      playerId: string;
      diceValues: number[];
      dicePairs: number[][];
      needsChoice: boolean;
      usedGoldenDice: boolean;
      usedBrake: boolean;
      usedTurbo?: boolean;
    }
  | {
      type: 'DiceChosen';
      seq: number;
      playerId: string;
      value: number;
      pair: number[];
    }
  | {
      type: 'PawnMoved';
      seq: number;
      playerId: string;
      from: number;
      to: number;
      path: number[];
      bounced: boolean;
      passedStart: boolean;
      reason: 'dice' | 'bonus_advance' | 'penalty_retreat' | 'surprise' | 'card';
    }
  | {
      type: 'MoneyChanged';
      seq: number;
      playerId: string;
      delta: number;
      balance: number;
      reason: MoneyChangeReason;
      targetPlayerId?: string;
    }
  | {
      type: 'PropertyOffer';
      seq: number;
      playerId: string;
      tileId: number;
      price: number;
    }
  | {
      type: 'PropertyBought';
      seq: number;
      playerId: string;
      tileId: number;
      price: number;
      via: 'direct' | 'auction';
    }
  | {
      type: 'RentPaid';
      seq: number;
      fromId: string;
      toId: string;
      tileId: number;
      amount: number;
      blockedByInsurance: boolean;
    }
  | {
      type: 'HouseBuilt';
      seq: number;
      playerId: string;
      tileId: number;
      houses: number;
    }
  | {
      type: 'HouseSold';
      seq: number;
      playerId: string;
      tileId: number;
      houses: number;
    }
  | {
      type: 'PropertyMortgaged';
      seq: number;
      playerId: string;
      tileId: number;
      value: number;
    }
  | {
      type: 'PropertyUnmortgaged';
      seq: number;
      playerId: string;
      tileId: number;
      cost: number;
    }
  | {
      type: 'CardDrawn';
      seq: number;
      playerId: string;
      deck: 'chance' | 'chest';
      cardId: string;
      text: string;
    }
  | {
      type: 'WentToJail';
      seq: number;
      playerId: string;
      reason: 'tile' | 'doubles' | 'card';
    }
  | {
      type: 'ReleasedFromJail';
      seq: number;
      playerId: string;
      method: 'doubles' | 'fine' | 'card';
    }
  | {
      type: 'AuctionStarted';
      seq: number;
      tileId: number;
      participantIds: string[];
      startingBid: number;
    }
  | {
      type: 'AuctionBid';
      seq: number;
      playerId: string;
      tileId: number;
      amount: number;
    }
  | {
      type: 'AuctionPassed';
      seq: number;
      playerId: string;
      tileId: number;
    }
  | {
      type: 'AuctionWon';
      seq: number;
      playerId: string;
      tileId: number;
      amount: number;
    }
  | {
      type: 'TradeProposed';
      seq: number;
      trade: PendingTradeOffer;
    }
  | {
      type: 'TradeResolved';
      seq: number;
      tradeId: string;
      proposerId: string;
      targetId: string;
      accepted: boolean;
      offerCash: number;
      offerTiles: number[];
      offerJailCards: number;
      requestCash: number;
      requestTiles: number[];
      requestJailCards: number;
    }
  | {
      type: 'PlayerBankrupt';
      seq: number;
      playerId: string;
      creditorId?: string;
    }
  | {
      type: 'ParkingPotCollected';
      seq: number;
      playerId: string;
      amount: number;
    }
  | {
      type: 'ChallengeStarted';
      seq: number;
      challenge: ActiveChallenge;
    }
  | {
      type: 'ChallengeResolved';
      seq: number;
      tileId: number;
      archetype: ChallengeArchetype;
      ownerPlayerId: string;
      outcomes: ChallengeParticipantOutcome[];
      moneyDelta: Record<string, number>;
      shieldsDelta?: Record<string, number>;
      bonusApplied?: string;
      penaltyApplied?: string;
      antiFrustrationSaved: boolean;
      serverSummaryText: string;
    }
  | {
      type: 'ItemGained';
      seq: number;
      playerId: string;
      item: ItemType;
      source: 'challenge' | 'trailing_bonus' | 'wheel' | 'gift' | 'starter' | 'shop' | 'board_event' | 'mission';
      moneyCost?: number;
    }
  | {
      type: 'ItemUsed';
      seq: number;
      playerId: string;
      item: ItemType;
      effectDescription: string;
      targetPlayerId?: string;
      moneyDelta?: number;
      shieldsDelta?: number;
    }
  | {
      type: 'MissionCompleted';
      seq: number;
      playerId: string;
      kind: MatchMissionKind;
      moneyDelta: number;
      grantedItem?: ItemType;
      shieldsDelta?: number;
    }
  | {
      type: 'ExtraRollGranted';
      seq: number;
      playerId: string;
      reason: 'rolled_doubles' | 'challenge_bonus';
    }
  | {
      type: 'TurnChanged';
      seq: number;
      previousPlayerId: string;
      nextPlayerId: string;
      turnNumber: number;
    }
  | {
      type: 'GroupMonopolyCompleted';
      seq: number;
      playerId: string;
      groupId: string;
      groupName: string;
    }
  | {
      type: 'MarketEventChanged';
      seq: number;
      eventId: MarketEventId;
      turnsRemaining: number;
    }
  | {
      type: 'GameWon';
      seq: number;
      winnerId: string;
      reason: 'bankrupt_others' | 'turn_limit';
      podium: PodiumEntry[];
    };

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

/** Re-export card type helpers for convenience. */
export type { MonopolyCard as MonopolyCardDef };
