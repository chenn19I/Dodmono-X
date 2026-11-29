import {
  ACCESSORY_META,
  ARCHETYPE_REGISTRY,
  CARD_BY_ID,
  ITEM_META,
  MARKET_EVENT_META,
  PAWN_META,
  PLAYER_COLORS,
  SHOP_COST,
  getPropertyAt,
  type AccessoryId,
  type ChallengeArchetype,
  type EmoteId,
  type GameEvent,
  type GameModePreset,
  type GameState,
  type ItemType,
  type MatchMission,
  type MatchMissionKind,
  type MonopolyTileKind,
  type PawnId,
  type PlayerColorId,
  type ZoneId,
} from '@doodle-dash/shared';
import { EN_QUIZ_BANK } from './quizTranslationsEn.js';

export type AppLanguage = 'id' | 'en';

/** Localized metadata for the four game mode presets. */
export const GAME_MODE_META: Record<GameModePreset, { name: string; desc: string }> = {
  zama_vault: {
    name: 'Zama Cipher Vault',
    desc: 'Mode Rahasia FHEVM (+$3K cDOD, 100 giliran): saldo lawan terenkripsi ERC-7984, lelang Vickrey, jebakan bayangan & arena FHE!',
  },
  klasik: { name: 'Klasik', desc: 'Monopoly klasik 200 giliran: 8 grup warna, rumah/hotel, trade, penjara & lelang!' },
  kilat: { name: 'Kilat', desc: 'Mulai dengan +Rp5.000 & 1 item acak, batas 80 giliran — seru & ngebut!' },
  pesta_item: { name: 'Pesta Item', desc: 'Toko Doodle diskon Rp2.500, Pot Parkir awal Rp1.500 & 140 giliran!' },
};

export const COLORBLIND_SHAPES: Record<PlayerColorId, string> = {
  pink: '●',
  kuning: '▲',
  mint: '■',
  biru: '★',
  oranye: '◆',
  ungu: '✚',
};

export const COLORBLIND_CHALLENGE_CODES: Record<string, { code: string; pattern: string; en: string }> = {
  pink: { code: 'PK', pattern: 'diamond', en: 'Pink' },
  biru: { code: 'BR', pattern: 'triangle', en: 'Blue' },
  kuning: { code: 'KN', pattern: 'star', en: 'Yellow' },
  mint: { code: 'HJ', pattern: 'square', en: 'Mint Green' },
  hijau: { code: 'HJ', pattern: 'square', en: 'Green' },
  merah: { code: 'MR', pattern: 'circle', en: 'Red' },
  ungu: { code: 'UN', pattern: 'diamond', en: 'Purple' },
};

const PAWN_META_EN: Record<
  PawnId,
  { name: string; shortName: string; title: string; perkTitle: string; perkDesc: string }
> = {
  kucing: {
    name: 'Mochi the Cat',
    shortName: 'Mochi',
    title: 'Salary Collector',
    perkTitle: 'Nimble Paws',
    perkDesc: '+$300 extra every time you pass or land on START.',
  },
  kodok: {
    name: 'Koko the Frog',
    shortName: 'Koko',
    title: 'Lily Jumper',
    perkTitle: 'Frog Leap',
    perkDesc: 'Rolling total 6 or less grants +1 extra forward step.',
  },
  bebek: {
    name: 'Wekwek the Duck',
    shortName: 'Wekwek',
    title: 'Arena Champ',
    perkTitle: 'Party Spirit',
    perkDesc: '+$500 bonus on every Duel or All-Play mini-game win.',
  },
  panda: {
    name: 'Boba the Panda',
    shortName: 'Boba',
    title: 'Focus Master',
    perkTitle: 'Calm Focus',
    perkDesc: '+1.5s extra time during mini-game challenges on your turn.',
  },
  dino: {
    name: 'Roro the Dino',
    shortName: 'Roro',
    title: 'Shop VIP',
    perkTitle: 'Shop Discount',
    perkDesc: 'Buy tactical items at the Doodle Shop for $1,000 off!',
  },
  jamur: {
    name: 'Toady the Mushroom',
    shortName: 'Toady',
    title: 'Lucky Charm',
    perkTitle: 'Lucky Aura',
    perkDesc: '+$400 lucky bonus whenever you are released from Jail.',
  },
};

const ACCESSORY_META_EN: Record<AccessoryId, { name: string; shortName: string; description: string }> = {
  none: { id: 'none', name: 'Classic Look', shortName: 'Classic', description: 'Original character styling with no extra gear.' } as never,
  crown: { name: 'Mini Crown', shortName: 'Crown', description: 'Shiny golden mini-crown for future property tycoons.' },
  glasses: { name: 'Round Glasses', shortName: 'Glasses', description: 'Cozy smart specs for quiz & puzzle lovers.' },
  scarf: { name: 'Knit Scarf', shortName: 'Scarf', description: 'Warm striped knit scarf for confident deals.' },
  headset: { name: 'Pastel Headset', shortName: 'Headset', description: 'Cute gaming headset for rhythm & sound challenges.' },
  flower: { name: 'Flower Clip', shortName: 'Flower', description: 'Cheerful blooming flower clip perched on top.' },
  backpack: { name: 'Coin Backpack', shortName: 'Pack', description: 'Tiny adventure pack with a lucky coin charm.' },
};

const ITEM_META_EN: Record<ItemType, { name: string; description: string }> = {
  shield: { name: 'Rent Insurance', description: 'Automatically cancels 1 rival rent bill without paying!' },
  golden_dice: { name: 'Golden Dice', description: 'Roll 2 pairs of dice at once and pick your favorite total.' },
  brake: { name: 'Quick Brake', description: 'Cap your next dice faces between 1 and 3 for precision.' },
  surprise: { name: 'Mystery Box', description: 'Triggers a random playful boost or cash twist before rolling!' },
  magnet_star: { name: 'Cash Magnet', description: 'Pull $1,500 from the richest rival (or +$1,500 bonus)!' },
  swap_turbo: { name: 'Turbo Boots', description: 'Add +2 extra steps onto your next dice roll!' },
  star_multiplier: { name: 'Profit Coupon', description: 'Double mini-game cash rewards (2x) on your turn!' },
  rival_brake: { name: 'Rival Brake', description: 'Put a brake on the leading rival so their next roll is max 3 per die!' },
};

const COLOR_NAMES_EN: Record<PlayerColorId, string> = {
  pink: 'Candy Pink',
  kuning: 'Butter Yellow',
  mint: 'Fresh Mint',
  biru: 'Sky Blue',
  oranye: 'Tangerine',
  ungu: 'Grape Purple',
};

const MODE_META_EN: Record<GameModePreset, { name: string; shortLabel: string; description: string }> = {
  zama_vault: {
    name: 'Zama Cipher Vault (FHE)',
    shortLabel: 'Zama FHE',
    description: 'Confidential Mode (+$3K cDOD, 100 turns): masked ERC-7984 rival bankrolls, Sealed Vickrey auctions, Shadow Traps & FHE arenas!',
  },
  klasik: {
    name: 'Classic Tycoon',
    shortLabel: 'Classic',
    description: 'Full 40-tile 8-group Monopoly with houses, hotels, trading, jail & auctions.',
  },
  kilat: {
    name: 'Blitz Mode',
    shortLabel: 'Blitz',
    description: 'Start with +$5,000 bonus cash & 1 item, capped at 80 turns!',
  },
  pesta_item: {
    name: 'Item Party',
    shortLabel: 'Party',
    description: 'Discounted $2,500 Doodle Shop, $1,500 starting Parking Pot & 140 turns!',
  },
};

const ZONE_NAMES_EN: Record<ZoneId, string> = {
  taman_permen: 'Southeast Asia',
  hutan_ngantuk: 'Asia & Middle East',
  gunung_es: 'European Capitals',
  kastil_awan: 'Global Elite',
};

const ARCHETYPE_EN: Record<ChallengeArchetype, { name: string; instruction: string }> = {
  start: { name: 'Start', instruction: 'Get ready to roll!' },
  tap_timing: { name: 'Tap Timing', instruction: 'Hit the button when the needle enters the green target zone!' },
  quick_quiz: { name: 'Quick Quiz', instruction: 'Pick the correct answer before time runs out!' },
  memory_doodle: { name: 'Memory Doodle', instruction: 'Watch the doodle sequence carefully, then repeat it!' },
  spam_tap: { name: 'Speed Tap', instruction: 'Tap fast (or press Space) until you reach the target!' },
  swipe_dodge: { name: 'Swipe & Dodge', instruction: 'Move left or right to dodge falling ink rocks!' },
  shadow_match: { name: 'Shadow Match', instruction: 'Match the black silhouette to its colorful doodle!' },
  quick_math: { name: 'Quick Math', instruction: 'Solve the playful math problem fast!' },
  word_scramble: { name: 'Word Scramble', instruction: 'Unscramble the tiles to spell the matching word!' },
  trace_line: { name: 'Trace the Line', instruction: 'Trace smoothly along the dashed guide to the star!' },
  lucky_wheel: { name: 'Lucky Wheel', instruction: 'Spin the fortune wheel and see what fate gives you!' },
  stroop_color: { name: 'Ink Color (Stroop)', instruction: 'Pick the INK COLOR of the word, not what the word reads!' },
  quick_duel: { name: 'Quick Reflex Duel', instruction: 'Wait for the signal flash, then react faster than your rival!' },
  gift_trap: { name: 'Gift or Trap Box', instruction: 'Tap the mystery box to reveal a surprise or prank!' },
  bubble_pop: { name: 'Bubble Pop', instruction: 'Pop target star bubbles and avoid dark ink bombs!' },
  rhythm_clap: { name: 'Rhythm Beat', instruction: 'Tap the drum right as each note hits the beat zone!' },
  color_count: { name: 'Color Count', instruction: 'Count how many stickers match the target shape & color!' },
  balance_bar: { name: 'Balance Bar', instruction: 'Steer left & right to keep the pen inside the green zone!' },
  pair_flip: { name: 'Memory Pairs', instruction: 'Flip and match every hidden doodle pair before time runs out!' },
  number_order: { name: 'Number Order', instruction: 'Tap the number stickers in exact ascending or descending order!' },
  odd_one_out: { name: 'Spot the Odd One', instruction: 'Find and tap the 1 unique sticker that stands out from the rest!' },
  pattern_next: { name: 'Complete the Pattern', instruction: 'Pick the sticker that comes next in the sequence!' },
  math_compare: { name: 'Compare Expressions', instruction: 'Tap the math card with the LARGEST or SMALLEST total!' },
  target_sum: { name: 'Target Sum', instruction: 'Tap 2 number cards whose total equals the target!' },
  arrow_blitz: { name: 'Arrow Blitz', instruction: 'Repeat the arrow sequence in order (taps or Arrow/WASD)!' },
  cipher_auction: { name: 'Cipher Vault Auction', instruction: 'Seal an encrypted Vickrey bid to outbid the hidden rival without exceeding your cDOD vault!' },
  acl_keymaster: { name: 'ACL Keymaster Audit', instruction: 'Pick the exact Zama FHEVM rule that prevents ciphertext leaks and enforces fairness!' },
  boss_doodle: { name: 'Boss Doodle Finale', instruction: 'Clear all 3 stages at Tile 40 to claim victory!' },
};

const SHADOW_EN: Record<string, string> = {
  cat: 'Mochi the Cat',
  duck: 'Wekwek the Duck',
  lollipop: 'Sweet Lollipop',
  cloud: 'Fluffy Cloud',
  mushroom: 'Polka Mushroom',
  crown: 'Royal Crown',
  star: 'Doodle Star',
  icecream: 'Scoop Cone',
  tree: 'Sleepy Tree',
  rocket: 'Paper Rocket',
  fish: 'Puffy Fish',
  banana: 'Slippery Banana',
};

const MEMORY_EN: Record<string, string> = {
  star: 'Star',
  candy: 'Candy',
  cat: 'Mochi',
  cloud: 'Cloud',
  mushroom: 'Mushroom',
  crown: 'Crown',
};

const STROOP_EN: Record<string, string> = {
  merah: 'RED',
  biru: 'BLUE',
  hijau: 'GREEN',
  kuning: 'YELLOW',
  ungu: 'PURPLE',
};

const WHEEL_EN: Record<string, string> = {
  jackpot: '+Rp1,000 & Advance 2!',
  item: 'Random Item!',
  shield: 'Rent Insurance!',
  stars: 'Bonus +Rp750',
  zonk: 'Silly Blank (Rp0)',
  slip: 'Slipped (-1 Tile)',
};

const GIFT_EN: Record<string, { title: string; flavorText: string }> = {
  trampolin_karet: { title: 'Bouncy Trampoline!', flavorText: 'Boing! You stepped on a hand-drawn trampoline and bounced ahead!' },
  traktiran_permen: { title: 'Cotton Candy Shower', flavorText: 'Yum! Sweet clouds dropped Rp750 & a surprise item!' },
  kulit_pisang: { title: 'Slippery Banana Peel!', flavorText: 'Whoops! Slipped on a doodle banana peel and slid back 1 tile.' },
  bantal_ngantuk: { title: 'Cozy Guard Pillow', flavorText: 'Earned a magic blanket that turns into Rent Insurance!' },
  angin_puyuh: { title: 'Giant Paper Fan', flavorText: 'Whoosh! A gust of paper wind blew your pawn back 2 tiles!' },
  kue_bintang: { title: 'Warm Layer Cake', flavorText: 'Fresh out of the sketchbook oven! +Rp750 and advance 1 tile.' },
  tinta_tumpah: { title: 'Spilled Ink Puddle', flavorText: 'Sticky shoes! At least you got a +Rp250 consolation bonus.' },
  roket_origami: { title: 'Paper Plane Boost', flavorText: 'Zoom! An origami jet carried you 3 tiles forward + Rp500!' },
  kantin_voucher: { title: 'Lucky Piggy Bank', flavorText: 'Sweet! Found a coin piggy bank packed with +Rp1,000 cash!' },
  teh_boba_hangat: { title: 'Fresh Boba Milk Tea', flavorText: 'Refreshing boost! Earned a Random Item & +Rp250!' },
};

const SHAPE_EN: Record<string, string> = {
  bintang: 'Stars',
  hati: 'Hearts',
  awan: 'Clouds',
  kancing: 'Circles',
};

const COLOR_COUNT_EN: Record<string, string> = {
  pink: 'Pink',
  biru: 'Blue',
  kuning: 'Yellow',
  mint: 'Mint Green',
};

export function getPawnMeta(pawnId: PawnId, lang: AppLanguage) {
  const base = PAWN_META[pawnId];
  if (lang === 'id') return base;
  return { ...base, ...PAWN_META_EN[pawnId] };
}

export function getAccessoryMeta(accId: AccessoryId, lang: AppLanguage) {
  const base = ACCESSORY_META[accId];
  if (lang === 'id') return base;
  const en = ACCESSORY_META_EN[accId];
  return { ...base, name: en.name, shortName: en.shortName, description: en.description };
}

export function getItemMeta(itemId: ItemType, lang: AppLanguage) {
  const base = ITEM_META[itemId];
  if (lang === 'id') return base;
  return { ...base, ...ITEM_META_EN[itemId] };
}

export function getColorName(colorId: PlayerColorId, lang: AppLanguage): string {
  return lang === 'id' ? PLAYER_COLORS[colorId].name : COLOR_NAMES_EN[colorId];
}

export function getModeMeta(preset: GameModePreset, lang: AppLanguage): {
  name: string;
  shortLabel: string;
  description: string;
} {
  const base = GAME_MODE_META[preset];
  if (lang === 'id') {
    const shortLabel =
      preset === 'zama_vault'
        ? 'Zama FHE'
        : preset === 'klasik'
          ? 'Klasik'
          : preset === 'kilat'
            ? 'Kilat'
            : 'Pesta';
    return { name: base.name, shortLabel, description: base.desc };
  }
  return MODE_META_EN[preset];
}

/** Formats classic Monopoly currency, e.g. 15000 -> "$15,000". */
export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

export function getLocalizedCardText(cardId: string, fallbackText: string, lang: AppLanguage): string {
  const card = CARD_BY_ID.get(cardId);
  if (!card) return fallbackText;
  return lang === 'en' ? card.text : card.textId || card.text;
}

export function getArchetypeMeta(arch: ChallengeArchetype, lang: AppLanguage) {
  if (lang === 'id') {
    return {
      name: ARCHETYPE_REGISTRY[arch].displayName,
      instruction: ARCHETYPE_REGISTRY[arch].instruction,
    };
  }
  return ARCHETYPE_EN[arch];
}

export function getTileKindLabel(kind: MonopolyTileKind, lang: AppLanguage): string {
  switch (kind) {
    case 'start':
      return lang === 'en' ? 'START' : 'START';
    case 'street':
      return lang === 'en' ? 'Property' : 'Properti';
    case 'rail':
      return lang === 'en' ? 'Station' : 'Stasiun';
    case 'utility':
      return lang === 'en' ? 'Utility' : 'Perusahaan';
    case 'chance':
      return lang === 'en' ? 'Chance' : 'Kesempatan';
    case 'chest':
      return lang === 'en' ? 'Community Chest' : 'Peti Kas';
    case 'tax':
      return lang === 'en' ? 'Tax' : 'Pajak';
    case 'jail':
      return lang === 'en' ? 'Jail (visiting)' : 'Penjara (menengok)';
    case 'goto_jail':
      return lang === 'en' ? 'Go to Jail' : 'Pergi ke Penjara';
    case 'free_parking':
      return lang === 'en' ? 'Free Parking' : 'Parkir Bebas';
    case 'challenge':
      return lang === 'en' ? 'Challenge Arena' : 'Arena Tantangan';
    case 'scenic':
      return lang === 'en' ? 'Scenic Spot' : 'Tempat Santai';
  }
}

export function getMissionLabel(kind: MatchMissionKind, lang: AppLanguage): string {
  switch (kind) {
    case 'buy_3':
      return lang === 'en' ? 'Buy 3 properties' : 'Beli 3 properti';
    case 'win_3':
      return lang === 'en' ? 'Win 3 challenges' : 'Menang 3 tantangan';
    case 'streak_2':
      return lang === 'en' ? '2x challenge streak' : 'Kombo 2x menang';
    case 'use_2_items':
      return lang === 'en' ? 'Use 2 items' : 'Pakai 2 item';
  }
}

export function formatMissionText(mission: MatchMission, lang: AppLanguage): string {
  const title = getMissionLabel(mission.kind, lang);
  const prog = `${Math.min(mission.progress, mission.target)}/${mission.target}`;
  return mission.completed
    ? `${title} (${lang === 'en' ? 'Done!' : 'Tuntas!'})`
    : `${title} (${prog})`;
}

export function getZoneName(zoneId: ZoneId, lang: AppLanguage): string {
  if (lang === 'en') return ZONE_NAMES_EN[zoneId];
  switch (zoneId) {
    case 'taman_permen':
      return 'Taman Permen';
    case 'hutan_ngantuk':
      return 'Hutan Ngantuk';
    case 'gunung_es':
      return 'Gunung Es';
    case 'kastil_awan':
      return 'Kastil Awan';
  }
}

export function getLocalizedQuiz(
  questionId: number,
  fallbackQuestion: string,
  fallbackOptions: string[],
  lang: AppLanguage,
): { question: string; options: string[] } {
  if (lang === 'en') {
    const en = EN_QUIZ_BANK[questionId];
    if (en) return { question: en.question, options: en.options };
  }
  return { question: fallbackQuestion, options: fallbackOptions };
}

export function getLocalizedShadowLabel(id: string, fallback: string, lang: AppLanguage): string {
  return lang === 'en' ? (SHADOW_EN[id] ?? fallback) : fallback;
}

export function getLocalizedMemoryLabel(id: string, fallback: string, lang: AppLanguage): string {
  return lang === 'en' ? (MEMORY_EN[id] ?? fallback) : fallback;
}

export function getLocalizedStroopLabel(colorIdOrLabel: string, fallback: string, lang: AppLanguage): string {
  if (lang === 'id') return fallback;
  const key = colorIdOrLabel.toLowerCase();
  if (STROOP_EN[key]) return STROOP_EN[key];
  return STROOP_EN[fallback.toLowerCase()] ?? fallback;
}

export function getLocalizedWheelLabel(id: string, fallback: string, lang: AppLanguage): string {
  return lang === 'en' ? (WHEEL_EN[id] ?? fallback) : fallback;
}

export function getLocalizedGiftVariant(
  id: string | undefined,
  fallbackTitle: string,
  fallbackFlavor: string,
  lang: AppLanguage,
): { title: string; flavorText: string } {
  if (lang === 'en' && id && GIFT_EN[id]) return GIFT_EN[id];
  return { title: fallbackTitle, flavorText: fallbackFlavor };
}

export function getLocalizedColorCountQuestion(
  params: Record<string, unknown>,
  lang: AppLanguage,
): string {
  const fallback = String(params.questionText ?? 'Count matching stickers!');
  if (lang === 'id') return fallback;
  const shape = params.targetShape as { id?: string; label?: string } | undefined;
  const color = params.targetColor as { id?: string; label?: string } | undefined;
  if (!shape?.id || !color?.id) return 'How many matching stickers are there?';
  const sEn = SHAPE_EN[shape.id] ?? shape.label ?? 'Stickers';
  const cEn = COLOR_COUNT_EN[color.id] ?? color.label ?? color.id;
  return `How many ${cEn} ${sEn} are there?`;
}

export function getLocalizedBubbleColorLabel(
  colorObj: { id?: string; label: string },
  lang: AppLanguage,
): string {
  if (lang === 'id') return colorObj.label;
  return (colorObj.id ? COLOR_COUNT_EN[colorObj.id] : undefined) ?? colorObj.label;
}

export function getBotDiffLabel(diff: string, lang: AppLanguage): string {
  if (lang === 'id') {
    return diff === 'juara' ? 'Juara' : diff === 'santai' ? 'Santai' : 'Pintar';
  }
  return diff === 'juara' ? 'Champ' : diff === 'santai' ? 'Chill' : 'Smart';
}

export function getEmoteLabel(emoteId: EmoteId, lang: AppLanguage): string {
  if (lang === 'id') {
    const map: Record<EmoteId, string> = {
      jempol: 'Mantap!',
      ketawa: 'Wkwk!',
      kaget: 'Waduh!',
      nangis: 'Huwaa!',
      api: 'Gass!',
      mahkota: 'Juara!',
    };
    return map[emoteId];
  }
  const mapEn: Record<EmoteId, string> = {
    jempol: 'Nice!',
    ketawa: 'Haha!',
    kaget: 'Whoa!',
    nangis: 'Oh no!',
    api: 'Let’s go!',
    mahkota: 'Crown!',
  };
  return mapEn[emoteId];
}

export function formatEventFeedText(
  ev: GameEvent,
  state: GameState,
  lang: AppLanguage,
): { text: string; toast?: string } | null {
  const playerOf = (id: string) => state.players.find((p) => p.id === id);
  const nameOf = (id: string) => playerOf(id)?.name ?? (lang === 'en' ? 'Player' : 'Pemain');

  if (ev.type === 'DiceRolled') {
    const vals = ev.diceValues.join(' & ');
    const tag = ev.usedTurbo
      ? lang === 'en'
        ? ' (+2 Turbo)'
        : ' (+2 Turbo)'
      : ev.usedBrake
        ? lang === 'en'
          ? ' (Brake)'
          : ' (Rem)'
        : '';
    const p = playerOf(ev.playerId);
    const hopNote =
      p?.pawn === 'kodok' && ev.diceValues.length === 1 && ev.diceValues[0] === 1
        ? lang === 'en'
          ? ' (+1 Frog Leap)'
          : ' (+1 Kodok)'
        : '';
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} rolled ${vals}${tag}${hopNote}`
          : `${nameOf(ev.playerId)} lempar ${vals}${tag}${hopNote}`,
    };
  }

  if (ev.type === 'MoneyChanged') {
    const absStr = formatMoney(Math.abs(ev.delta));
    if (ev.reason === 'salary') {
      return {
        text:
          lang === 'en'
            ? `${nameOf(ev.playerId)} collected salary +${absStr}`
            : `${nameOf(ev.playerId)} terima gaji +${absStr}`,
      };
    }
    if (ev.reason === 'rent') return null; // covered by the RentPaid branch
    if (ev.reason === 'purchase' || ev.reason === 'build' || ev.reason === 'liquidation' || ev.reason === 'trade') {
      return null; // covered by dedicated events
    }
    if (ev.reason === 'tax' || ev.reason === 'jail') {
      return {
        text:
          lang === 'en'
            ? `${nameOf(ev.playerId)} paid ${absStr} to Parking Pot`
            : `${nameOf(ev.playerId)} setor ${absStr} ke Pot Parkir`,
      };
    }
    const signed = `${ev.delta >= 0 ? '+' : '-'}${absStr}`;
    return { text: `${nameOf(ev.playerId)} ${signed}` };
  }

  if (ev.type === 'PropertyBought') {
    const prop = getPropertyAt(ev.tileId);
    const label = prop ? prop.name : (lang === 'en' ? `tile #${ev.tileId}` : `petak #${ev.tileId}`);
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} bought ${label} for ${formatMoney(ev.price)} (${ev.via === 'auction' ? 'auction' : 'direct'})`
        : `${nameOf(ev.playerId)} beli ${label} seharga ${formatMoney(ev.price)} (${ev.via === 'auction' ? 'lelang' : 'langsung'})`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'RentPaid') {
    const prop = getPropertyAt(ev.tileId);
    const label = prop ? prop.name : (lang === 'en' ? `tile #${ev.tileId}` : `petak #${ev.tileId}`);
    if (ev.blockedByInsurance) {
      const msg =
        lang === 'en'
          ? `Rent Insurance saved ${nameOf(ev.fromId)} on ${label}!`
          : `Asuransi Sewa selamatkan ${nameOf(ev.fromId)} di ${label}!`;
      return { text: msg, toast: msg };
    }
    const msg =
      lang === 'en'
        ? `${nameOf(ev.fromId)} paid ${nameOf(ev.toId)} ${formatMoney(ev.amount)} rent (${label})`
        : `${nameOf(ev.fromId)} bayar sewa ${formatMoney(ev.amount)} ke ${nameOf(ev.toId)} (${label})`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'HouseBuilt') {
    const prop = getPropertyAt(ev.tileId);
    const label = prop ? prop.name : `#${ev.tileId}`;
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} built ${ev.houses >= 5 ? 'a Grand HOTEL' : `Level ${ev.houses} Building`} on ${label}!`
        : `${nameOf(ev.playerId)} bangun ${ev.houses >= 5 ? 'HOTEL Megah' : `Bangunan Lv.${ev.houses}`} di ${label}!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'HouseSold') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} sold a house on tile ${ev.tileId}`
          : `${nameOf(ev.playerId)} jual rumah di pt.${ev.tileId}`,
    };
  }

  if (ev.type === 'PropertyMortgaged') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} mortgaged tile ${ev.tileId} (+${formatMoney(ev.value)})`
          : `${nameOf(ev.playerId)} jamin pt.${ev.tileId} (+${formatMoney(ev.value)})`,
    };
  }

  if (ev.type === 'PropertyUnmortgaged') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} redeemed tile ${ev.tileId} (-${formatMoney(ev.cost)})`
          : `${nameOf(ev.playerId)} tebus pt.${ev.tileId} (-${formatMoney(ev.cost)})`,
    };
  }

  if (ev.type === 'CardDrawn') {
    const deckName = ev.deck === 'chance'
      ? lang === 'en'
        ? 'Chance'
        : 'Kesempatan'
      : lang === 'en'
        ? 'Community Chest'
        : 'Peti Kas';
    const cardBody = getLocalizedCardText(ev.cardId, ev.text, lang);
    // CardDrawn already displays the dedicated Chance/Community Chest showcase card — don't duplicate as a toast!
    return { text: `${deckName}: ${cardBody}` };
  }

  if (ev.type === 'WentToJail') {
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} was sent straight to Jail!`
        : `${nameOf(ev.playerId)} langsung masuk Penjara!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'ReleasedFromJail') {
    const how =
      ev.method === 'doubles'
        ? lang === 'en'
          ? 'rolled doubles'
          : 'lempar dadu kembar'
        : ev.method === 'fine'
          ? lang === 'en'
            ? 'paid $1,000 bail'
            : 'bayar jaminan $1.000'
          : lang === 'en'
            ? 'used Get Out of Jail card'
            : 'pakai Kartu Bebas';
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} is free from Jail (${how})!`
        : `${nameOf(ev.playerId)} bebas dari Penjara (${how})!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'AuctionStarted') {
    return {
      text:
        lang === 'en'
          ? `Auction started for tile ${ev.tileId} (from ${formatMoney(ev.startingBid)})`
          : `Lelang dimulai untuk pt.${ev.tileId} (mulai ${formatMoney(ev.startingBid)})`,
    };
  }

  if (ev.type === 'AuctionBid') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} bid ${formatMoney(ev.amount)} on tile ${ev.tileId}`
          : `${nameOf(ev.playerId)} tawar ${formatMoney(ev.amount)} (pt.${ev.tileId})`,
    };
  }

  if (ev.type === 'AuctionPassed') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} passed the auction`
          : `${nameOf(ev.playerId)} mundur dari lelang`,
    };
  }

  if (ev.type === 'AuctionWon') {
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} won the auction for tile ${ev.tileId} at ${formatMoney(ev.amount)}!`
        : `${nameOf(ev.playerId)} menang lelang pt.${ev.tileId} seharga ${formatMoney(ev.amount)}!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'PlayerBankrupt') {
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} went BANKRUPT!`
        : `${nameOf(ev.playerId)} BANGKRUT!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'ParkingPotCollected') {
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} grabbed Parking Pot +${formatMoney(ev.amount)}!`
        : `${nameOf(ev.playerId)} ambil Pot Parkir +${formatMoney(ev.amount)}!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'GroupMonopolyCompleted') {
    const msg =
      lang === 'en'
        ? `👑 ${nameOf(ev.playerId)} completed the ${ev.groupName} Monopoly!`
        : `👑 ${nameOf(ev.playerId)} kuasai penuh Monopoli ${ev.groupName}!`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'MarketEventChanged') {
    const meta = MARKET_EVENT_META[ev.eventId];
    if (ev.eventId === 'normal') {
      return {
        text: lang === 'en' ? 'Market returned to normal' : 'Pasar kota kembali normal',
      };
    }
    const name = lang === 'en' ? meta.nameEn : meta.nameId;
    const desc = lang === 'en' ? meta.descEn : meta.descId;
    const msg = `📰 ${name} — ${desc}`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'ExtraRollGranted') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} rolled doubles — extra roll!`
          : `${nameOf(ev.playerId)} dapat dadu kembar — lempar lagi!`,
    };
  }

  if (ev.type === 'ItemUsed') {
    return { text: lang === 'en' ? localizeText(ev.effectDescription, lang) : ev.effectDescription };
  }

  if (ev.type === 'ItemGained') {
    const shopTag = ev.source === 'shop' ? ` (-${ev.moneyCost ?? SHOP_COST})` : '';
    const itemName = getItemMeta(ev.item, lang).name;
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} got ${itemName}${shopTag}`
          : `${nameOf(ev.playerId)} dapat ${itemName}${shopTag}`,
    };
  }

  if (ev.type === 'ChallengeResolved') {
    const ownerName = nameOf(ev.ownerPlayerId);
    const ownerOut = ev.outcomes.find((o) => o.playerId === ev.ownerPlayerId);
    const archName = getArchetypeMeta(ev.archetype, lang).name;
    const isWin = Boolean(ownerOut?.success);
    if (isWin) {
      const moneyAwarded = ev.moneyDelta[ev.ownerPlayerId] ?? 0;
      const moneyTag = moneyAwarded > 0 ? ` (+${moneyAwarded})` : '';
      const bonusTag = ev.bonusApplied
        ? ` • ${lang === 'en' ? localizeText(ev.bonusApplied, lang) : ev.bonusApplied}`
        : '';
      const msg =
        lang === 'en'
          ? `✅ ${ownerName} succeeded at ${archName}!${moneyTag}${bonusTag}`
          : `✅ ${ownerName} BERHASIL menyelesaikan tantangan ${archName}!${moneyTag}${bonusTag}`;
      return { text: msg, toast: msg };
    }
    const penTag = ev.penaltyApplied
      ? ` (${lang === 'en' ? localizeText(ev.penaltyApplied, lang) : ev.penaltyApplied})`
      : '';
    const msg =
      lang === 'en'
        ? `❌ ${ownerName} failed ${archName}!${penTag}`
        : `❌ ${ownerName} GAGAL menyelesaikan tantangan ${archName}!${penTag}`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'TurnSkipped') {
    return {
      text:
        lang === 'en'
          ? `${nameOf(ev.playerId)} skipped 1 turn`
          : `${nameOf(ev.playerId)} lewat 1 giliran`,
    };
  }

  if (ev.type === 'MissionCompleted') {
    const rewardPart = ev.grantedItem
      ? `+${ev.moneyDelta} + ${getItemMeta(ev.grantedItem, lang).name}`
      : ev.shieldsDelta
        ? `+${ev.moneyDelta} + ${ev.shieldsDelta} ${lang === 'en' ? 'Shield' : 'Perisai'}`
        : `+${ev.moneyDelta}`;
    const msg =
      lang === 'en'
        ? `${nameOf(ev.playerId)} cleared Match Mission (${rewardPart})`
        : `Misi ${nameOf(ev.playerId)} tuntas (${rewardPart})`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'TradeProposed') {
    const msg =
      lang === 'en'
        ? `${nameOf(ev.trade.proposerId)} proposed a trade to ${nameOf(ev.trade.targetId)}`
        : `${nameOf(ev.trade.proposerId)} tawarkan trade ke ${nameOf(ev.trade.targetId)}`;
    return { text: msg, toast: msg };
  }

  if (ev.type === 'TradeResolved') {
    const msg = ev.accepted
      ? lang === 'en'
        ? `Trade accepted between ${nameOf(ev.proposerId)} & ${nameOf(ev.targetId)}!`
        : `Deal! Trade antara ${nameOf(ev.proposerId)} & ${nameOf(ev.targetId)} sukses!`
      : lang === 'en'
        ? `Trade declined between ${nameOf(ev.proposerId)} & ${nameOf(ev.targetId)}`
        : `Trade ditolak antara ${nameOf(ev.proposerId)} & ${nameOf(ev.targetId)}`;
    return { text: msg, toast: ev.accepted ? msg : undefined };
  }

  if (ev.type === 'GameWon') {
    return {
      text: lang === 'en' ? `${nameOf(ev.winnerId)} WINS!` : `${nameOf(ev.winnerId)} MENANG!`,
    };
  }

  return null;
}

export function localizeText(msg: string, lang: AppLanguage): string {
  if (lang === 'id' || !msg) return msg;
  const direct: Record<string, string> = {
    'Username tidak boleh kosong.': 'Username cannot be empty.',
    'Username harus mengandung huruf atau angka.': 'Username must contain letters or numbers.',
    'Username terlalu panjang (maksimal 18 karakter).': 'Username is too long (max 18 characters).',
    'Nama tidak boleh mengandung kata kasar, porno, SARA, atau penghinaan.':
      'Name cannot contain profanity, NSFW terms, hate speech, or insults.',
    'Username tidak diizinkan.': 'Username is not allowed.',
    'Masukkan kode room 4 huruf ya!': 'Enter a 4-letter room code!',
    'Minimal 2 pemain untuk memulai (boleh tambah bot!).': 'Need at least 2 players to start (you can add bots!).',
    'Tunggu semua pemain menekan tombol Siap!': 'Wait for all players to press Ready!',
    'Room sudah penuh (maksimal 6 pemain).': 'Room is full (max 6 players).',
    'Link undangan disalin ke clipboard!': 'Invite link copied to clipboard!',
    'Gagal menyalin link undangan.': 'Failed to copy invite link.',
    'Asuransi Sewa aktif! Siap menahan 1 tagihan sewa berikutnya.': 'Rent Insurance active! Ready to waive 1 rent bill.',
    'Dadu Emas siap! Lempar 2 pasang dadu pada giliran ini.': 'Golden Dice ready! Roll 2 pairs and pick one this turn.',
    'Rem Mendadak aktif! Tiap dadu maksimal angka 3 pada lemparan ini.': 'Quick Brake active! Each die capped at 3.',
    'Sepatu Turbo aktif! +2 langkah ekstra pada lemparan berikutnya!': 'Turbo Boots active! +2 extra steps on your next roll!',
    'Kupon Untung aktif! Hadiah uang tantangan giliran ini 2x lipat!': 'Profit Coupon active! Challenge cash rewards doubled this turn!',
    'Tidak ada lawan aktif, Jebakan Rem memberi +Rp500 bonus!': 'No active rivals, Rival Brake granted +Rp500 bonus!',
    'Magnet Rupiah menemukan +Rp1.500 berkilau!': 'Rupiah Magnet found +Rp1,500 bonus!',
    'Kartu Kasihan aktif! Tidak kena penalti.': 'Mercy Card active! Penalty skipped.',
    'Lewat 1 giliran': 'Skip 1 turn',
    'Tunggu sebentar sebelum kirim stiker lagi!': 'Wait a moment before sending another sticker!',
    'Tas itemmu sudah penuh (maksimal 2 item)!': 'Your item bag is full (max 2 items)!',
    'Server online belum terhubung.': 'Online server not connected.',
    'Host menutup room.': 'Host closed the room.',
    'Kode room harus tepat 4 huruf.': 'Room code must be exactly 4 letters.',
    'Butuh minimal 2 pemain atau bot untuk memulai.': 'Need at least 2 players or bots to start.',
    'Gagal terhubung ke server.': 'Failed to connect to the server.',
    'Hanya host yang bisa menambah bot.': 'Only the host can add bots.',
    'Hanya host yang bisa menghapus bot.': 'Only the host can remove bots.',
    'Hanya host yang bisa mengubah aturan.': 'Only the host can change rules.',
    'Hanya host yang bisa memulai game.': 'Only the host can start the game.',
    'Hanya host yang bisa mulai ulang.': 'Only the host can start a rematch.',
  };
  if (direct[msg]) return direct[msg];
  return msg
    .replace(/^Room "?(\S+?)"? tidak ditemukan atau host sedang offline\.$/, 'Room "$1" was not found or the host is offline.')
    .replace(/^Room "?(\S+?)"? tidak ditemukan\.$/, 'Room "$1" was not found.')
    .replace(/^(.+) belum menekan Siap\.$/, '$1 has not pressed Ready yet.')
    .replace(/^BERHASIL! (.+) dapat (\+?Rp[\d.,]+)(?: \((.+)\))?!$/, 'SUCCESS! $1 earned $2!')
    .replace(/^YAAH\.\.\. (.+) gagal tantangan\.(?: \((.+)\))?$/, 'OOPS... $1 missed the challenge.')
    .replace(/^Roda berhenti di: (.+)$/, 'Wheel landed on: $1')
    .replace(/^Magnet Rupiah menyedot (Rp[\d.,]+) dari (.+)!$/, 'Rupiah Magnet pulled $1 from $2!')
    .replace(/^Jebakan Rem dipasang ke (.+)! Dadu berikutnya maksimal 3!$/, 'Rival Brake placed on $1! Next roll capped at 3!')
    .replace(/^Kotak Kejutan memberi (.+)!$/, 'Mystery Box gave $1!')
    .replace(/^Pemain (\d+): /, 'Player $1: ');
}

export type UiKey =
  | 'langLabel'
  | 'tagline'
  | 'careerLabel'
  | 'playOnline'
  | 'playLocal'
  | 'playBot'
  | 'howToPlay'
  | 'settings'
  | 'rejoinRoom'
  | 'dismiss'
  | 'back'
  | 'save'
  | 'close'
  | 'understood'
  | 'yourName'
  | 'studio3dBtn'
  | 'accessories'
  | 'modeRules'
  | 'createRoom'
  | 'roomCodePlaceholder'
  | 'join'
  | 'joinSpectator'
  | 'relayNote'
  | 'serverConnectedNote'
  | 'localHotSeat'
  | 'playersCount'
  | 'styleBtn'
  | 'startGame'
  | 'vsBotTitle'
  | 'botCount'
  | 'botDiff'
  | 'lobbyTitle'
  | 'spectators'
  | 'copyInvite'
  | 'hostAddBot'
  | 'startMatch'
  | 'readyDone'
  | 'pressReady'
  | 'spectatorWait'
  | 'leaveRoom'
  | 'connectingRoom'
  | 'cancel'
  | 'readyTag'
  | 'notReadyTag'
  | 'hostWaitShort'
  | 'chooseCharacterTitle'
  | 'studioTitle'
  | 'studioPlayerTitle'
  | 'studioSubtitle'
  | 'dragHint3d'
  | 'pickCharStep'
  | 'pickAccStep'
  | 'charNamePlaceholder'
  | 'turnYou'
  | 'turnBot'
  | 'turnOther'
  | 'spectatorMode'
  | 'animating'
  | 'chooseDice'
  | 'rollDice'
  | 'rollAgain'
  | 'waitingTurn'
  | 'bagLabel'
  | 'empty'
  | 'shopCost'
  | 'needStars'
  | 'bagFull'
  | 'buyTooltip'
  | 'propertiesBtn'
  | 'tradeBtn'
  | 'parkingPotLabel'
  | 'netWorthLabel'
  | 'hideLog'
  | 'logCount'
  | 'speed2x'
  | 'skip'
  | 'sticker'
  | 'emote'
  | 'settingsTitle'
  | 'muteLabel'
  | 'musicLabel'
  | 'volumeLabel'
  | 'colorblindLabel'
  | 'largeTextLabel'
  | 'reducedMotionLabel'
  | 'languageSettingLabel'
  | 'howtoTitle'
  | 'howtoTurnTitle'
  | 'howtoTurnDesc'
  | 'howtoTileTitle'
  | 'howtoTileDesc'
  | 'howtoSnakeTitle'
  | 'howtoSnakeDesc'
  | 'howtoShopTitle'
  | 'howtoShopDesc'
  | 'howtoSpecialTitle'
  | 'howtoSpecialDesc'
  | 'howtoItemTitle'
  | 'winnerBanner'
  | 'podiumTitle'
  | 'tileShort'
  | 'challengesWon'
  | 'propertiesBought'
  | 'rentCollected'
  | 'rentPaid'
  | 'jailTrips'
  | 'playAgain'
  | 'mainMenu'
  | 'tileLabel'
  | 'reward'
  | 'penalty'
  | 'ladderTileBanner'
  | 'snakeTileBanner'
  | 'pickDuelRival'
  | 'duelVsTitle'
  | 'opponentReady'
  | 'youWinChallenge'
  | 'youMissChallenge'
  | 'watchingChallenge'
  | 'duelPickWait'
  | 'spectatingChallenge'
  | 'spectatingDuel'
  | 'missionLabel'
  | 'botPlaying'
  | 'supportBtn'
  | 'supportTitle'
  | 'supportDesc'
  | 'supportNote'
  | 'shopTitle'
  | 'shopMysteryDesc'
  | 'shopPickHint'
  | 'marketNewsLabel'
  | 'buildableHint';

const ID_STRINGS: Record<UiKey, string> = {
  langLabel: 'ID',
  tagline: 'Monopoli Sketchbook 3D Crayon dengan Properti, Lelang, Trade & Mini-Game!',
  careerLabel: 'Karier:',
  playOnline: 'Main Online',
  playLocal: 'Main Lokal (1 Layar)',
  playBot: 'Lawan Bot',
  howToPlay: 'Cara Main',
  settings: 'Pengaturan',
  rejoinRoom: 'Lanjut Room',
  dismiss: 'Tutup',
  back: 'Kembali',
  save: 'Simpan',
  close: 'Tutup',
  understood: 'Siap Mengerti!',
  yourName: 'Nama Kamu',
  studio3dBtn: 'Studio 3D',
  accessories: 'Aksesoris:',
  modeRules: 'Mode Aturan:',
  createRoom: 'Buat Room Baru',
  roomCodePlaceholder: 'KODE (4 HURUF)',
  join: 'Gabung',
  joinSpectator: 'Masuk Penonton',
  relayNote: 'Online Realtime Aktif! Bagikan kode 4 huruf agar teman bisa gabung dari HP atau laptop mana saja.',
  serverConnectedNote: 'Terhubung ke server multiplayer realtime.',
  localHotSeat: 'Main Lokal (Hot-Seat)',
  playersCount: 'Pemain',
  styleBtn: 'Gaya',
  startGame: 'Mulai Main!',
  vsBotTitle: 'Lawan Bot',
  botCount: 'Jumlah Lawan Bot:',
  botDiff: 'Tingkat Kepintaran Bot:',
  lobbyTitle: 'Lobby Room',
  spectators: 'Penonton:',
  copyInvite: 'Salin',
  hostAddBot: '+ Bot',
  startMatch: 'Mulai!',
  readyDone: 'Sudah Siap',
  pressReady: 'Tekan Siap!',
  spectatorWait: 'Kamu masuk sebagai penonton. Menunggu host memulai...',
  leaveRoom: 'Keluar Room',
  connectingRoom: 'Menghubungkan ke room...',
  cancel: 'Batal',
  readyTag: 'Siap!',
  notReadyTag: 'Belum',
  hostWaitShort: 'Menunggu pemain lain...',
  chooseCharacterTitle: 'Studio Karakter & Aksesoris',
  studioTitle: 'Studio Karakter & Aksesoris',
  studioPlayerTitle: 'Studio Pemain',
  studioSubtitle: 'Pilih karakter favorit, warna pastel, dan aksesoris lucunya',
  dragHint3d: 'Geser kiri / kanan untuk memutar model 3D',
  pickCharStep: '1. Pilih Karakter Unik',
  pickAccStep: '2. Pasang Aksesoris',
  charNamePlaceholder: 'Nama Karakter',
  turnYou: 'GILIRANMU!',
  turnBot: 'Giliran Bot...',
  turnOther: 'Giliran',
  spectatorMode: 'Mode Penonton: duduk santai menikmati pertandingan!',
  animating: 'Pion sedang beraksi...',
  chooseDice: 'Pilih salah satu dadu emas:',
  rollDice: 'LEMPAR DADU',
  rollAgain: 'LEMPAR LAGI!',
  waitingTurn: 'Menunggu Giliran',
  bagLabel: 'TAS:',
  empty: 'Kosong',
  shopCost: 'Toko',
  needStars: 'Uang kurang',
  bagFull: 'Tas Penuh!',
  buyTooltip: 'Beli 1 item taktis acak di Toko Doodle!',
  propertiesBtn: 'Properti',
  tradeBtn: 'Trade',
  parkingPotLabel: 'Pot Parkir',
  netWorthLabel: 'Kekayaan',
  hideLog: 'Sembunyikan Log',
  logCount: 'Log',
  speed2x: '2x Cepat',
  skip: 'Lewati',
  sticker: 'Stiker',
  emote: 'Stiker!',
  settingsTitle: 'Pengaturan',
  muteLabel: 'Bisu (Mute)',
  musicLabel: 'Musik Latar Tabletop',
  volumeLabel: 'Volume',
  colorblindLabel: 'Mode Ramah Buta Warna',
  largeTextLabel: 'Teks Besar',
  reducedMotionLabel: 'Kurangi Gerakan (Reduced Motion)',
  languageSettingLabel: 'Bahasa / Language',
  howtoTitle: 'Cara Main DodMono',
  howtoTurnTitle: '1. Dadu Kembar, Gaji START & Penjara',
  howtoTurnDesc: 'Lempar 2 dadu tiap giliran. Dapat angka kembar = bonus lempar lagi (3x kembar = masuk Penjara!). Lewati/mendarat di START terima gaji Rp2.000.',
  howtoTileTitle: '2. Beli Properti, Lelang & Bangun Rumah',
  howtoTileDesc: 'Mendarat di properti bebas bisa langsung beli atau dilelang ke semua pemain! Kumpulkan 1 grup warna lengkap untuk membangun 4 Rumah lalu 1 Hotel!',
  howtoSnakeTitle: '3. Hipotek, Negosiasi Trade & Bangkrut',
  howtoSnakeDesc: 'Butuh dana cepat? Jaminkan properti atau tawarkan Trade (uang, properti, Kartu Bebas Penjara) ke pemain lain di awal giliran! Pemain yang tak sanggup bayar hutang dinyatakan Bangkrut.',
  howtoShopTitle: '4. Toko Doodle & Asuransi Sewa',
  howtoShopDesc: 'Beli item taktis di Toko Doodle sebelum lempar dadu (Roro si Dino diskon Rp1.000!). Item Asuransi Sewa otomatis menggratiskan 1 tagihan sewa mahal.',
  howtoSpecialTitle: '5. Kartu Kesempatan, Peti Kas, Parkir Bebas & Mini-Game',
  howtoSpecialDesc: 'Petak Pajak & Denda mengisi Pot Parkir Bebas di petak 21. Petak Arena menantangmu mini-game cepat berhadiah uang tunai & kupon kombo!',
  howtoItemTitle: 'Koleksi Item Taktis:',
  winnerBanner: 'Taipan Papan Crayon!',
  podiumTitle: 'Podium Taipan & Penghargaan',
  tileShort: 'Pt.',
  challengesWon: 'Menang arena',
  propertiesBought: 'Properti dibeli',
  rentCollected: 'Sewa ditagih',
  rentPaid: 'Sewa dibayar',
  jailTrips: 'Masuk penjara',
  playAgain: 'Main Lagi!',
  mainMenu: 'Menu Utama',
  tileLabel: 'PETAK',
  reward: 'Hadiah:',
  penalty: 'Penalti:',
  ladderTileBanner: 'Properti Spesial ({from}): Menangkan tantangan untuk hadiah uang & bonus!',
  snakeTileBanner: 'Arena Tantangan ({from}): Menangkan mini-game agar bebas denda!',
  pickDuelRival: 'Pilih Lawan Duel!',
  duelVsTitle: 'DUEL!',
  opponentReady: 'Lawan siap bertanding',
  youWinChallenge: 'BERHASIL!',
  youMissChallenge: 'YAAH... COBA LAGI!',
  watchingChallenge: 'Menonton teman menyelesaikan tantangan...',
  duelPickWait: '{name} sedang memilih lawan duel 1v1...',
  spectatingChallenge: '{name} sedang bermain {challenge} (Kt.{tile})',
  spectatingDuel: 'Duel 1v1: {a} vs {b} (Kt.{tile})',
  missionLabel: 'Misi',
  botPlaying: 'Bot sedang memainkan tantangan secara otomatis...',
  supportBtn: 'Zama FHE',
  supportTitle: 'DodMono X — Zama FHEVM Confidential Gaming',
  supportDesc: 'Dibangun khusus untuk Zama Developer Program Mainnet Season 5 dengan ERC-7984 cDOD, Lelang Tertutup Vickrey, Dadu FHE.randEuint8 & Jebakan Bayangan euint8.',
  supportNote: 'Buka FHE Lab atau hubungkan dompet Ethereum Sepolia untuk memverifikasi kontrak pintar secara langsung.',
  shopTitle: 'Toko Item Doodle',
  shopMysteryDesc: 'Kotak Gacha Misteri (1 item taktis acak)',
  shopPickHint: 'Atau pilih item spesifik langsung:',
  marketNewsLabel: 'Berita Ekonomi Kota',
  buildableHint: '+Rumah!',
};

const EN_STRINGS: Record<UiKey, string> = {
  langLabel: 'EN',
  tagline: '3D Pastel Crayon Monopoly with Properties, Auctions, Trading & Mini-Games!',
  careerLabel: 'Career:',
  playOnline: 'Play Online',
  playLocal: 'Local Pass & Play',
  playBot: 'Vs Bots',
  howToPlay: 'How To Play',
  settings: 'Settings',
  rejoinRoom: 'Rejoin Room',
  dismiss: 'Dismiss',
  back: 'Back',
  save: 'Save',
  close: 'Close',
  understood: 'Got It!',
  yourName: 'Your Name',
  studio3dBtn: '3D Studio',
  accessories: 'Accessory:',
  modeRules: 'Rule Preset:',
  createRoom: 'Create Room',
  roomCodePlaceholder: 'CODE (4 CHARS)',
  join: 'Join',
  joinSpectator: 'Watch as Spectator',
  relayNote: 'Live Online Multiplayer Ready! Share the 4-letter room code so friends can join from any phone or computer.',
  serverConnectedNote: 'Connected to realtime multiplayer server.',
  localHotSeat: 'Local Game (Hot-Seat)',
  playersCount: 'Players',
  styleBtn: 'Style',
  startGame: 'Start Game!',
  vsBotTitle: 'Play Vs Bots',
  botCount: 'Number of Bots:',
  botDiff: 'Bot Difficulty:',
  lobbyTitle: 'Room Lobby',
  spectators: 'Spectators:',
  copyInvite: 'Copy Link',
  hostAddBot: '+ Bot',
  startMatch: 'Start Match!',
  readyDone: 'Ready!',
  pressReady: 'Ready Up!',
  spectatorWait: 'You joined as a spectator. Waiting for the host to start...',
  leaveRoom: 'Leave Room',
  connectingRoom: 'Connecting to room...',
  cancel: 'Cancel',
  readyTag: 'Ready!',
  notReadyTag: 'Not Ready',
  hostWaitShort: 'Waiting for other players...',
  chooseCharacterTitle: 'Character & Gear Studio',
  studioTitle: 'Character & Gear Studio',
  studioPlayerTitle: 'Player Studio',
  studioSubtitle: 'Pick your favorite doodle buddy, pastel coat, and cute gear',
  dragHint3d: 'Drag left / right to rotate 3D model',
  pickCharStep: '1. Choose Character',
  pickAccStep: '2. Equip Accessory',
  charNamePlaceholder: 'Character Name',
  turnYou: 'YOUR TURN!',
  turnBot: 'Bot Thinking...',
  turnOther: 'Turn:',
  spectatorMode: 'Spectator Mode: sit back and enjoy the race!',
  animating: 'Pawns are moving...',
  chooseDice: 'Choose one Golden Die:',
  rollDice: 'ROLL DICE',
  rollAgain: 'ROLL AGAIN!',
  waitingTurn: 'Waiting for Turn',
  bagLabel: 'BAG:',
  empty: 'Empty',
  shopCost: 'Shop',
  needStars: 'Need cash',
  bagFull: 'Bag Full!',
  buyTooltip: 'Buy 1 random tactical item at the Doodle Shop!',
  propertiesBtn: 'Properties',
  tradeBtn: 'Trade',
  parkingPotLabel: 'Parking Pot',
  netWorthLabel: 'Net Worth',
  hideLog: 'Hide Log',
  logCount: 'Log',
  speed2x: '2x Speed',
  skip: 'Skip',
  sticker: 'Sticker',
  emote: 'Emotes!',
  settingsTitle: 'Settings',
  muteLabel: 'Mute Sound',
  musicLabel: 'Tabletop Background Music',
  volumeLabel: 'Volume',
  colorblindLabel: 'Colorblind-Friendly Mode',
  largeTextLabel: 'Large Text',
  reducedMotionLabel: 'Reduced Motion',
  languageSettingLabel: 'Language / Bahasa',
  howtoTitle: 'How to Play DodMono',
  howtoTurnTitle: '1. Doubles, START Salary & Jail',
  howtoTurnDesc: 'Roll 2 dice each turn. Doubles earn an extra roll (3 consecutive doubles sends you to Jail!). Passing or landing on START pays $2,000.',
  howtoTileTitle: '2. Buy Properties, Auctions & Evolving 3D Buildings',
  howtoTileDesc: 'Buy unowned world properties on arrival or send them to live Auction! Complete a full color group (2–3 cities) to upgrade from Cottage → Duplex → Townhouse → Tower → Grand Hotel!',
  howtoSnakeTitle: '3. Mortgage, Player Trades & Bankruptcy',
  howtoSnakeDesc: 'Short on cash? Mortgage unbuilt properties or propose a Trade (cash, deeds, Jail-Free cards) at the start of your turn! Players who cannot cover debts go Bankrupt.',
  howtoShopTitle: '4. Doodle Shop & Rent Insurance',
  howtoShopDesc: 'Grab tactical items at the Doodle Shop before rolling (Roro the Dino pays $1,000 less!). Rent Insurance automatically waives your next rival rent bill.',
  howtoSpecialTitle: '5. Chance, Chest, Free Parking & Mini-Game Arenas',
  howtoSpecialDesc: 'Taxes & fines fill the Free Parking Pot at tile 21. Challenge Arenas launch quick mini-games for cash & streak bonuses!',
  howtoItemTitle: 'Tactical Items:',
  winnerBanner: 'Board Tycoon Champion!',
  podiumTitle: 'Tycoon Podium & Awards',
  tileShort: 'Tile',
  challengesWon: 'Arenas won',
  propertiesBought: 'Properties bought',
  rentCollected: 'Rent collected',
  rentPaid: 'Rent paid',
  jailTrips: 'Jail visits',
  playAgain: 'Play Again!',
  mainMenu: 'Main Menu',
  tileLabel: 'TILE',
  reward: 'Reward:',
  penalty: 'Penalty:',
  ladderTileBanner: 'Special Tile ({from}): Win the mini-game for cash & bonuses!',
  snakeTileBanner: 'Challenge Arena ({from}): Win the mini-game to dodge fines!',
  pickDuelRival: 'Pick Your Duel Rival!',
  duelVsTitle: 'DUEL!',
  opponentReady: 'Rival ready',
  youWinChallenge: 'SUCCESS!',
  youMissChallenge: 'MISSED!',
  watchingChallenge: 'Watching friend play the challenge...',
  duelPickWait: '{name} is picking a 1v1 duel rival...',
  spectatingChallenge: '{name} is playing {challenge} (Tile {tile})',
  spectatingDuel: '1v1 Duel: {a} vs {b} (Tile {tile})',
  missionLabel: 'Mission',
  botPlaying: 'Bot is playing this challenge automatically...',
  supportBtn: 'Zama FHE',
  supportTitle: 'DodMono X — Zama FHEVM Confidential Gaming',
  supportDesc: 'Built natively for Zama Developer Program Mainnet Season 5 with ERC-7984 cDOD banknotes, Zero-Leak Sealed-Bid Vickrey Auctions, FHE.randEuint8 dice & encrypted Shadow Traps.',
  supportNote: 'Open FHE Lab or connect an Ethereum Sepolia wallet to inspect encrypted ciphertext handles and live smart contracts.',
  shopTitle: 'Doodle Tactical Shop',
  shopMysteryDesc: 'Mystery Box Spin (1 random tactical item)',
  shopPickHint: 'Or hand-pick an exact tactical item:',
  marketNewsLabel: 'City Market News',
  buildableHint: '+Build!',
};

export function tr(lang: AppLanguage, key: UiKey, vars?: Record<string, string | number>): string {
  const dict = lang === 'en' ? EN_STRINGS : ID_STRINGS;
  let str = dict[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}
