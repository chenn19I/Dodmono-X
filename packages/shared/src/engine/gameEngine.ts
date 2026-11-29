import {
  AUCTION_MIN_STEP,
  CHALLENGE_TILES,
  CARD_BY_ID,
  CHANCE_CARDS,
  CHEST_CARDS,
  JAIL_FINE,
  JAIL_TILE,
  JAIL_TURNS_TOTAL,
  MONOPOLY_CARDS,
  PROPERTIES,
  PROPERTY_GROUPS,
  RAIL_TILES,
  SALARY_AMOUNT,
  START_MONEY,
  START_TILE,
  TURN_LIMIT,
  UTILITY_TILES,
  getPropertyAt,
  getPropertiesInGroup,
  getScenicName,
  getTaxAt,
  type CardEffect,
  type MonopolyCard,
  type PropertyDef,
} from '../content/monopolyData.js';
import {
  getChallengeBonusDurationMs,
  getItemDirectCost,
  getPlayerShopCost,
  type AccessoryId,
  type ActiveAuction,
  type ActiveChallenge,
  type BoardLayout,
  type BotDifficulty,
  type ChallengeArchetype,
  type ChallengeParticipantOutcome,
  type ChallengeSubmission,
  type GameEvent,
  type GameModePreset,
  type GamePhase,
  type GameState,
  type ItemType,
  type MarketEventId,
  type MatchMission,
  type MatchMissionKind,
  type MoneyChangeReason,
  type OwnedPropertyState,
  type PawnId,
  type PendingTradeOffer,
  type Player,
  type PlayerColorId,
  type PodiumEntry,
  type StepResult,
  type Tile,
} from '../types.js';
import { deriveRng, SeededRng, hashSeed } from '../rng.js';
import { sanitizeUsernameOrFallback, sanitizeUsernameRaw } from '../moderation/usernameFilter.js';
import {
  ARCHETYPE_REGISTRY,
  PLAYABLE_TILE_ARCHETYPES,
  deriveChallengeRuntimeSeed,
} from '../content/archetypes.js';
import { TILES } from '../data/boardData.js';
import { GIFT_TRAP_VARIANTS } from '../content/wordBank.js';
import {
  computeEffectiveDiceSteps,
  computeMove,
  computeNetWorth,
  computeRent,
  getEffectiveHouseCost,
  getEffectiveSalaryAmount,
  getEffectiveTaxAmount,
  ownsFullGroup,
} from './boardUtils.js';
import {
  buildChallengeRuntimeParams,
  simulateBotChallengeSubmission,
  validateChallengeSubmission,
} from './challengeValidator.js';

export interface CreatePlayerInput {
  id: string;
  name: string;
  pawn: PawnId;
  color: PlayerColorId;
  accessory?: AccessoryId;
  isBot?: boolean;
  botDifficulty?: BotDifficulty;
}

export interface CreateGameOptions {
  matchSeed: number;
  board: BoardLayout;
  players: CreatePlayerInput[];
  rulePreset?: GameModePreset;
}

const ALL_ITEMS: ItemType[] = [
  'shield',
  'golden_dice',
  'brake',
  'surprise',
  'magnet_star',
  'swap_turbo',
  'star_multiplier',
  'rival_brake',
];

const MISSION_TEMPLATES: Array<{ kind: MatchMissionKind; target: number }> = [
  { kind: 'buy_3', target: 3 },
  { kind: 'win_3', target: 3 },
  { kind: 'streak_2', target: 2 },
  { kind: 'use_2_items', target: 2 },
];

function createPlayerMission(matchSeed: number, playerIndex: number): MatchMission {
  const rng = deriveRng(matchSeed >>> 0, playerIndex + 1, 'player_mission');
  const picked = rng.pick(MISSION_TEMPLATES);
  return {
    kind: picked.kind,
    progress: 0,
    target: picked.target,
    completed: false,
  };
}

function updatePlayerMission(
  state: GameState,
  player: Player,
  kind: MatchMissionKind,
  events: GameEvent[],
  absoluteProgress?: number,
): void {
  if (!player.mission || player.mission.completed || player.mission.kind !== kind) {
    return;
  }
  const nextProgress =
    absoluteProgress !== undefined
      ? Math.max(player.mission.progress, absoluteProgress)
      : player.mission.progress + 1;
  player.mission.progress = Math.min(player.mission.target, nextProgress);
  if (player.mission.progress < player.mission.target) {
    return;
  }

  player.mission.completed = true;
  const moneyDelta = 3000;
  player.money += moneyDelta;
  emitMoney(state, player, moneyDelta, 'mission', events);

  const granted = tryGrantItem(state, player, 'mission', events, 1);
  let shieldsDelta: number | undefined;
  if (!granted) {
    player.shields += 1;
    shieldsDelta = 1;
  }

  events.push({
    type: 'MissionCompleted',
    seq: nextSeq(state),
    playerId: player.id,
    kind,
    moneyDelta,
    grantedItem: granted ?? undefined,
    shieldsDelta,
  });
}

function emitMoney(
  state: GameState,
  player: Player,
  delta: number,
  reason: MoneyChangeReason,
  events: GameEvent[],
): void {
  events.push({
    type: 'MoneyChanged',
    seq: nextSeq(state),
    playerId: player.id,
    delta,
    balance: player.money,
    reason,
  });
}

function cloneState(state: GameState): GameState {
  const properties: Record<number, OwnedPropertyState> = {};
  for (const [k, v] of Object.entries(state.properties)) {
    properties[Number(k)] = { ...v };
  }
  return {
    ...state,
    board: state.board,
    players: state.players.map((p) => ({
      ...p,
      items: [...p.items],
      mission: p.mission ? { ...p.mission } : undefined,
      stats: { ...p.stats },
    })),
    turnOrder: [...state.turnOrder],
    properties,
    marketEvent: state.marketEvent ? { ...state.marketEvent } : { id: 'normal', turnsRemaining: 0 },
    decks: { chance: [...state.decks.chance], chest: [...state.decks.chest] },
    deckPos: { ...state.deckPos },
    pendingRoll: state.pendingRoll
      ? {
          ...state.pendingRoll,
          diceValues: [...state.pendingRoll.diceValues],
          dicePairs: state.pendingRoll.dicePairs.map((p) => [...p]),
        }
      : null,
    activeChallenge: state.activeChallenge
      ? {
          ...state.activeChallenge,
          participantIds: [...state.activeChallenge.participantIds],
          submissions: { ...state.activeChallenge.submissions },
        }
      : null,
    activeAuction: state.activeAuction
      ? {
          ...state.activeAuction,
          passedIds: [...state.activeAuction.passedIds],
        }
      : null,
    pendingTrade: state.pendingTrade
      ? {
          ...state.pendingTrade,
          offerTiles: [...state.pendingTrade.offerTiles],
          requestTiles: [...state.pendingTrade.requestTiles],
        }
      : null,
    podium: state.podium.map((entry) => ({ ...entry })),
  };
}

function nextSeq(state: GameState): number {
  state.eventSeq += 1;
  return state.eventSeq;
}

/** Reads the current phase without triggering TS narrowing false-positives
 *  (engine helpers mutate `state.phase` in-place, which the analyzer can't see). */
function inPhase(state: GameState, ...phases: GamePhase[]): boolean {
  return (phases as GamePhase[]).includes(state.phase);
}

/** Ends the turn unless the game is already over â€” bankruptcy during charge
 *  chains must never be clobbered back to TURN_END. */
function endTurn(state: GameState): void {
  if (state.phase === 'GAME_OVER') return;
  state.phase = 'TURN_END';
}

function getActivePlayer(state: GameState): Player {
  const activeId = state.turnOrder[state.currentTurnIndex];
  const player = state.players.find((p) => p.id === activeId);
  if (!player) {
    throw new Error(`Active player ${activeId} not found`);
  }
  return player;
}

function getPlayerById(state: GameState, playerId: string): Player {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error(`Player ${playerId} not found`);
  }
  return player;
}

export function createInitialGameState(options: CreateGameOptions): GameState {
  const rulePreset: GameModePreset = options.rulePreset ?? 'klasik';
  const players: Player[] = options.players.map((p, idx) => {
    const starterItems: ItemType[] = [];
    if (rulePreset === 'kilat' || rulePreset === 'pesta_item' || rulePreset === 'zama_vault') {
      const itemRng = deriveRng(options.matchSeed >>> 0, idx + 1, 'starter_item');
      starterItems.push(itemRng.pick(ALL_ITEMS));
    }

    return {
      id: p.id,
      name: p.isBot
        ? sanitizeUsernameRaw(p.name) || `Bot ${idx + 1}`
        : sanitizeUsernameOrFallback(p.name, `Pemain ${idx + 1}`),
      pawn: p.pawn,
      color: p.color,
      accessory: p.accessory ?? 'none',
      position: START_TILE,
      money:
        rulePreset === 'kilat'
          ? START_MONEY + 5000
          : rulePreset === 'zama_vault'
            ? START_MONEY + 3000
            : START_MONEY,
      items: starterItems,
      shields: 0,
      skipTurns: 0,
      jailTurns: 0,
      jailFreeCards: 0,
      bankrupt: false,
      consecutiveDoubles: 0,
      consecutivePenalties: 0,
      challengeStreak: 0,
      extraRollsPending: 0,
      activeGoldenDice: false,
      activeBrake: false,
      activeTurbo: false,
      activeDoubleMoney: false,
      mission: createPlayerMission(options.matchSeed, idx),
      isBot: Boolean(p.isBot),
      botDifficulty: p.botDifficulty ?? 'pintar',
      connected: true,
      ready: true,
      stats: {
        rolls: 0,
        challengesWon: 0,
        challengesTotal: 0,
        itemsUsed: 0,
        propertiesBought: 0,
        rentCollected: 0,
        rentPaid: 0,
        jailTrips: 0,
      },
    };
  });

  // Shuffle card decks deterministically
  const deckRng = new SeededRng(hashSeed(options.matchSeed >>> 0, 'monopoly_decks'));
  const decks = {
    chance: deckRng.shuffle(CHANCE_CARDS.map((c) => c.id)),
    chest: deckRng.shuffle(CHEST_CARDS.map((c) => c.id)),
  };

  const turnLimit =
    rulePreset === 'kilat'
      ? 80
      : rulePreset === 'zama_vault'
        ? 100
        : rulePreset === 'pesta_item'
          ? 140
          : TURN_LIMIT;

  return {
    stateVersion: 1,
    matchSeed: options.matchSeed >>> 0,
    rulePreset,
    eventSeq: 0,
    turnNumber: 0,
    turnLimit,
    phase: 'LOBBY',
    board: options.board,
    players,
    turnOrder: players.map((p) => p.id),
    currentTurnIndex: 0,
    pendingRoll: null,
    activeChallenge: null,
    activeAuction: null,
    pendingTrade: null,
    properties: {},
    parkingPot: rulePreset === 'pesta_item' ? 1500 : 0,
    marketEvent: { id: 'normal', turnsRemaining: 0 },
    decks,
    deckPos: { chance: 0, chest: 0 },
    turnDeadlineAt: null,
    winnerId: null,
    podium: [],
  };
}

export function startGame(inputState: GameState, turnDeadlineAt: number | null = null): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'LOBBY' && state.phase !== 'STARTING') {
    throw new Error(`Cannot start game from phase ${state.phase}`);
  }
  if (state.players.length < 2 || state.players.length > 6) {
    throw new Error('Game requires 2 to 6 players');
  }

  const events: GameEvent[] = [];
  state.phase = 'TURN_BEGIN';
  state.turnNumber = 1;
  state.currentTurnIndex = 0;
  state.turnDeadlineAt = turnDeadlineAt;
  state.stateVersion += 1;

  const firstPlayerId = state.turnOrder[0];
  events.push({
    type: 'GameStarted',
    seq: nextSeq(state),
    matchSeed: state.matchSeed,
    turnOrder: [...state.turnOrder],
    firstPlayerId,
  });
  events.push({
    type: 'TurnStarted',
    seq: nextSeq(state),
    playerId: firstPlayerId,
    turnNumber: 1,
  });

  return { state, events };
}

// ---------------------------------------------------------------------------
// Money & bankruptcy helpers
// ---------------------------------------------------------------------------

function findFirstSellableHouseTile(state: GameState, player: Player): number | null {
  const owned = Object.entries(state.properties)
    .map(([k, ps]) => ({ tileId: Number(k), ps }))
    .filter(({ ps }) => ps.ownerId === player.id && ps.houses > 0)
    .sort((a, b) => a.tileId - b.tileId);
  return owned.length > 0 ? owned[0].tileId : null;
}

function findFirstMortgageableTile(state: GameState, player: Player): number | null {
  const owned = Object.entries(state.properties)
    .map(([k, ps]) => ({ tileId: Number(k), ps }))
    .filter(({ ps }) => ps.ownerId === player.id && !ps.mortgaged)
    .sort((a, b) => {
      const pa = getPropertyAt(a.tileId);
      const pb = getPropertyAt(b.tileId);
      return (pa?.price ?? 0) - (pb?.price ?? 0) || a.tileId - b.tileId;
    });
  return owned.length > 0 ? owned[0].tileId : null;
}

/**
 * Charges money from a player. Auto-liquidates (sells houses at half price,
 * then mortgages properties) when short on cash. Bankrupts the player when
 * debts cannot be covered, transferring what was actually paid to the creditor.
 * Returns the amount actually paid to the creditor (0 for bank debts).
 */
function chargePlayer(
  state: GameState,
  player: Player,
  amount: number,
  reason: MoneyChangeReason,
  events: GameEvent[],
  creditorId?: string,
): number {
  if (amount <= 0 || player.bankrupt) return 0;

  // 1. Use cash first
  let debt = amount;
  const cashUsed = Math.min(player.money, debt);
  player.money -= cashUsed;
  debt -= cashUsed;
  emitMoney(state, player, -cashUsed, reason, events);

  // 2. Auto-liquidate: sell houses first, then mortgage cheapest properties.
  while (debt > 0) {
    const houseTile = findFirstSellableHouseTile(state, player);
    if (houseTile !== null) {
      const prop = getPropertyAt(houseTile)!;
      const ps = state.properties[houseTile];
      ps.houses -= 1;
      const refund = Math.floor((prop.houseCost ?? 0) / 2);
      player.money += refund;
      events.push({
        type: 'HouseSold',
        seq: nextSeq(state),
        playerId: player.id,
        tileId: houseTile,
        houses: ps.houses,
      });
      emitMoney(state, player, refund, 'liquidation', events);
      const transfer = Math.min(player.money, debt);
      player.money -= transfer;
      debt -= transfer;
      continue;
    }
    const mortgageTile = findFirstMortgageableTile(state, player);
    if (mortgageTile !== null) {
      const prop = getPropertyAt(mortgageTile)!;
      const ps = state.properties[mortgageTile];
      ps.mortgaged = true;
      const value = Math.floor(prop.price / 2);
      player.money += value;
      events.push({
        type: 'PropertyMortgaged',
        seq: nextSeq(state),
        playerId: player.id,
        tileId: mortgageTile,
        value,
      });
      emitMoney(state, player, value, 'liquidation', events);
      const transfer = Math.min(player.money, debt);
      player.money -= transfer;
      debt -= transfer;
      continue;
    }
    break;
  }

  // 3. Pay whatever was raised to the creditor
  const paid = amount - debt;
  if (creditorId && paid > 0) {
    const creditor = state.players.find((p) => p.id === creditorId);
    if (creditor && !creditor.bankrupt) {
      creditor.money += paid;
      emitMoney(state, creditor, paid, reason, events);
    }
  }

  // 4. Remaining unpaid debt â†’ bankruptcy
  if (debt > 0) {
    for (const [k, ps] of Object.entries(state.properties)) {
      if (ps.ownerId === player.id) {
        delete state.properties[Number(k)];
      }
    }
    player.bankrupt = true;
    player.jailTurns = 0;
    player.money = 0;
    events.push({
      type: 'PlayerBankrupt',
      seq: nextSeq(state),
      playerId: player.id,
      creditorId,
    });
  }

  checkBankruptcyEnd(state, events);
  return paid;
}

function checkBankruptcyEnd(state: GameState, events: GameEvent[]): void {
  if (state.phase === 'GAME_OVER' || state.winnerId) return;
  const survivors = state.players.filter((p) => !p.bankrupt);
  if (survivors.length <= 1) {
    const winner = survivors[0] ?? null;
    state.winnerId = winner?.id ?? null;
    state.podium = computePodium(state);
    state.phase = 'GAME_OVER';
    state.activeChallenge = null;
    state.activeAuction = null;
    state.pendingRoll = null;
    state.stateVersion += 1;
    events.push({
      type: 'GameWon',
      seq: nextSeq(state),
      winnerId: state.winnerId ?? '',
      reason: 'bankrupt_others',
      podium: state.podium,
    });
  }
}

function sendToJail(state: GameState, player: Player, reason: 'tile' | 'doubles' | 'card', events: GameEvent[]): void {
  player.position = JAIL_TILE;
  player.jailTurns = JAIL_TURNS_TOTAL;
  player.consecutiveDoubles = 0;
  player.extraRollsPending = 0;
  player.stats.jailTrips += 1;
  events.push({
    type: 'WentToJail',
    seq: nextSeq(state),
    playerId: player.id,
    reason,
  });
}

function grantSalary(state: GameState, player: Player, events: GameEvent[]): void {
  let amount = getEffectiveSalaryAmount(state, SALARY_AMOUNT);
  if (player.pawn === 'kucing') amount += 300;
  player.money += amount;
  emitMoney(state, player, amount, 'salary', events);
}

// ---------------------------------------------------------------------------
// Item usage
// ---------------------------------------------------------------------------

export function applyItem(
  inputState: GameState,
  playerId: string,
  itemIndex: number,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error(`Items can only be used in TURN_BEGIN (current: ${state.phase})`);
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Only active player can use an item');
  }
  if (active.bankrupt) {
    throw new Error('Pemain sudah bangkrut');
  }
  const item = active.items[itemIndex];
  if (!item) {
    throw new Error(`No item at index ${itemIndex}`);
  }

  const events: GameEvent[] = [];
  active.items.splice(itemIndex, 1);
  active.stats.itemsUsed += 1;

  if (item === 'shield') {
    active.shields += 1;
    events.push({
      type: 'ItemUsed',
      seq: nextSeq(state),
      playerId,
      item,
      effectDescription: 'Rent Insurance active! Your next rent charge is completely blocked!',
      shieldsDelta: 1,
    });
  } else if (item === 'golden_dice') {
    active.activeGoldenDice = true;
    events.push({
      type: 'ItemUsed',
      seq: nextSeq(state),
      playerId,
      item,
      effectDescription: 'Golden Dice ready! Roll 2 pairs next turn and choose the best one!',
    });
  } else if (item === 'brake') {
    active.activeBrake = true;
    events.push({
      type: 'ItemUsed',
      seq: nextSeq(state),
      playerId,
      item,
      effectDescription: 'Careful Brake active! Each die caps at 3 for precision landings.',
    });
  } else if (item === 'surprise') {
    const rng = deriveRng(state.matchSeed, state.eventSeq + 1, 'surprise');
    const roll = rng.nextInt(0, 3);
    if (roll === 0) {
      if (active.jailTurns > 0) {
        // Jailed players must stay inside Jail cell — grant a care package bonus instead.
        active.money += 2000;
        emitMoney(state, active, 2000, 'item', events);
        events.push({
          type: 'ItemUsed',
          seq: nextSeq(state),
          playerId,
          item,
          moneyDelta: 2000,
          effectDescription: 'Jail Care Package! Received +$2,000 bonus cash!',
        });
      } else {
        const from = active.position;
        const move = computeMove(from, 2, state.board.size);
        active.position = move.to;
        events.push({
          type: 'ItemUsed',
          seq: nextSeq(state),
          playerId,
          item,
          effectDescription: 'Mini Rocket! Your pawn zooms +2 spaces forward!',
        });
        if (move.path.length > 0) {
          events.push({
            type: 'PawnMoved',
            seq: nextSeq(state),
            playerId,
            from,
            to: move.to,
            path: move.path,
            bounced: false,
            passedStart: move.passedStart,
            reason: 'surprise',
          });
          if (move.passedStart) grantSalary(state, active, events);
        }
      }
    } else if (roll === 1) {
      active.money += 3000;
      emitMoney(state, active, 3000, 'item', events);
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        moneyDelta: 3000,
        effectDescription: 'Cash Rain! Collected +$3,000 bonus!',
      });
    } else if (roll === 2) {
      const rivals = state.players.filter(
        (p) => p.id !== playerId && !p.bankrupt && p.position !== START_TILE && p.jailTurns === 0,
      );
      if (rivals.length > 0) {
        rivals.sort((a, b) => b.position - a.position);
        const target = rivals[0];
        const from = target.position;
        const move = computeMove(from, -1, state.board.size);
        target.position = move.to;
        events.push({
          type: 'ItemUsed',
          seq: nextSeq(state),
          playerId,
          item,
          effectDescription: `Gust of Wind! ${target.name} got blown back 1 space!`,
          targetPlayerId: target.id,
        });
        events.push({
          type: 'PawnMoved',
          seq: nextSeq(state),
          playerId: target.id,
          from,
          to: move.to,
          path: [move.to],
          bounced: false,
          passedStart: false,
          reason: 'surprise',
        });
      } else {
        active.money += 2000;
        emitMoney(state, active, 2000, 'item', events);
        events.push({
          type: 'ItemUsed',
          seq: nextSeq(state),
          playerId,
          item,
          moneyDelta: 2000,
          effectDescription: 'Gust missed all rivals — collected +$2,000 bonus instead!',
        });
      }
    } else {
      active.shields += 1;
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        effectDescription: 'Lucky Surprise! Gained a backup Rent Insurance shield!',
        shieldsDelta: 1,
      });
    }
  } else if (item === 'magnet_star') {
    const rivalsWithMoney = state.players.filter((p) => p.id !== playerId && !p.bankrupt && p.money > 0);
    if (rivalsWithMoney.length > 0) {
      rivalsWithMoney.sort((a, b) => b.money - a.money || b.position - a.position);
      const target = rivalsWithMoney[0];
      chargePlayer(state, target, 1500, 'item', events, active.id);
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        targetPlayerId: target.id,
        moneyDelta: 1500,
        effectDescription: `Cash Magnet pulled $1,500 from ${target.name}!`,
      });
    } else {
      active.money += 1500;
      emitMoney(state, active, 1500, 'item', events);
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        moneyDelta: 1500,
        effectDescription: 'Cash Magnet found +$1,500 shiny coins!',
      });
    }
  } else if (item === 'swap_turbo') {
    active.activeTurbo = true;
    events.push({
      type: 'ItemUsed',
      seq: nextSeq(state),
      playerId,
      item,
      effectDescription: 'Turbo Shoes active! +2 extra spaces on your next dice roll!',
    });
  } else if (item === 'star_multiplier') {
    active.activeDoubleMoney = true;
    events.push({
      type: 'ItemUsed',
      seq: nextSeq(state),
      playerId,
      item,
      effectDescription: 'Double Voucher active! Challenge cash rewards are 2x this turn!',
    });
  } else if (item === 'rival_brake') {
    const rivals = state.players
      .filter((p) => p.id !== playerId && !p.bankrupt)
      .sort((a, b) => b.position - a.position || b.money - a.money);
    const target = rivals[0];
    if (target) {
      target.activeBrake = true;
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        targetPlayerId: target.id,
        effectDescription: `Brake Trap placed on ${target.name}! Their next dice cap at 3!`,
      });
    } else {
      active.money += 1500;
      emitMoney(state, active, 1500, 'item', events);
      events.push({
        type: 'ItemUsed',
        seq: nextSeq(state),
        playerId,
        item,
        moneyDelta: 1500,
        effectDescription: 'No rivals left on board — Brake Trap converted to +$1,500 bonus!',
      });
    }
  }

  updatePlayerMission(state, active, 'use_2_items', events);

  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Dice rolling (2 dice, doubles, jail logic)
// ---------------------------------------------------------------------------

function rollPair(rng: SeededRng, maxFace: number): [number, number] {
  const d1 = rng.nextInt(1, maxFace);
  const d2 = rng.nextInt(1, maxFace);
  return [d1, d2];
}

function resolveForcedPair(
  forcedDice: number | [number, number],
  maxFace: number,
): [number, number] {
  if (Array.isArray(forcedDice)) {
    return [
      Math.max(1, Math.min(6, Math.round(forcedDice[0]))),
      Math.max(1, Math.min(6, Math.round(forcedDice[1]))),
    ];
  }
  const total = Math.max(1, Math.min(12, Math.round(forcedDice)));
  if (total === 1) return [1, 0];
  if (total === 2) return [1, 1];
  if (total === 12) return [6, 6];
  const cap = Math.min(6, Math.max(1, maxFace));
  // Split total into two non-equal die faces so debug jumps never trigger accidental doubles
  const d1 = Math.max(1, Math.min(cap, Math.floor((total - 1) / 2)));
  const d2 = total - d1;
  if (d2 >= 1 && d2 <= 6) {
    return [d1, d2];
  }
  const hi = Math.min(6, total - 1);
  return [hi, Math.max(1, total - hi)];
}

export function rollDice(
  inputState: GameState,
  playerId: string,
  forcedDice?: number | [number, number],
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error(`Cannot roll dice in phase ${state.phase}`);
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Only active player can roll dice');
  }
  if (active.bankrupt) {
    throw new Error('Pemain sudah bangkrut');
  }

  const events: GameEvent[] = [];
  const rng = deriveRng(state.matchSeed, state.eventSeq + 1, 'roll');
  const maxFace = active.activeBrake ? 3 : 6;
  const usedBrake = active.activeBrake;
  const usedGoldenDice = active.activeGoldenDice;
  const usedTurbo = active.activeTurbo;

  let dicePairs: number[][] = [];
  if (usedGoldenDice) {
    const p1 = forcedDice !== undefined ? resolveForcedPair(forcedDice, maxFace) : rollPair(rng, maxFace);
    const p2 = rollPair(rng, maxFace);
    dicePairs = [p1, p2];
  } else {
    const p = forcedDice !== undefined ? resolveForcedPair(forcedDice, maxFace) : rollPair(rng, maxFace);
    dicePairs = [p];
  }

  active.activeBrake = false;
  active.activeGoldenDice = false;
  active.activeTurbo = false;
  active.stats.rolls += 1;

  const diceValues = dicePairs.map((p) => p[0] + p[1]);

  state.pendingRoll = {
    playerId,
    diceValues,
    dicePairs,
    chosenValue: usedGoldenDice ? undefined : diceValues[0],
    usedBrake,
    usedGoldenDice,
    usedTurbo,
  };

  events.push({
    type: 'DiceRolled',
    seq: nextSeq(state),
    playerId,
    diceValues,
    dicePairs,
    needsChoice: usedGoldenDice,
    usedGoldenDice,
    usedBrake,
    usedTurbo,
  });

  if (usedGoldenDice) {
    state.phase = 'ROLL';
  } else {
    state.phase = 'MOVE';
    finalizeRollAndMove(state, active, dicePairs[0], events, usedTurbo);
  }

  state.stateVersion += 1;
  return { state, events };
}

export function chooseDice(
  inputState: GameState,
  playerId: string,
  choiceIndex: 0 | 1,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'ROLL' || !state.pendingRoll) {
    throw new Error(`No golden dice choice pending in phase ${state.phase}`);
  }
  if (state.pendingRoll.playerId !== playerId) {
    throw new Error('Only active player can choose dice');
  }
  const pair = state.pendingRoll.dicePairs[choiceIndex];
  if (!pair) {
    throw new Error(`Invalid dice choice index: ${choiceIndex}`);
  }

  const events: GameEvent[] = [];
  const active = getActivePlayer(state);
  const value = pair[0] + pair[1];
  state.pendingRoll.chosenValue = value;

  events.push({
    type: 'DiceChosen',
    seq: nextSeq(state),
    playerId,
    value,
    pair: [...pair],
  });

  state.phase = 'MOVE';
  finalizeRollAndMove(state, active, pair, events, Boolean(state.pendingRoll.usedTurbo));
  state.stateVersion += 1;
  return { state, events };
}

/**
 * Applies doubles/jail rules and moves the pawn.
 * Doubles: extra roll; 3 consecutive doubles: jail (no move).
 * Jail: doubles release without bonus; 3 failed attempts force fine + move.
 */
function finalizeRollAndMove(
  state: GameState,
  player: Player,
  pair: number[],
  events: GameEvent[],
  usedTurbo: boolean,
): void {
  const total = pair[0] + pair[1];
  const isDoubles = pair[0] === pair[1];
  const inJail = player.jailTurns > 0;

  if (inJail) {
    if (isDoubles) {
      player.jailTurns = 0;
      player.consecutiveDoubles = 0;
      events.push({
        type: 'ReleasedFromJail',
        seq: nextSeq(state),
        playerId: player.id,
        method: 'doubles',
      });
      if (player.pawn === 'jamur') {
        player.money += 400;
        emitMoney(state, player, 400, 'jail', events);
      }
      movePawnByDice(state, player, total, events, usedTurbo);
      return;
    }
    player.jailTurns -= 1;
    if (player.jailTurns <= 0) {
      // Third failed attempt: pay fine then move
      player.jailTurns = 0;
      const paid = chargePlayer(state, player, JAIL_FINE, 'jail', events);
      state.parkingPot += paid;
      if (!player.bankrupt) {
        events.push({
          type: 'ReleasedFromJail',
          seq: nextSeq(state),
          playerId: player.id,
          method: 'fine',
        });
        if (player.pawn === 'jamur') {
          player.money += 400;
          emitMoney(state, player, 400, 'jail', events);
        }
        movePawnByDice(state, player, total, events, usedTurbo);
      } else {
        state.pendingRoll = null;
        endTurn(state);
      }
      return;
    }
    // Still stuck in jail: turn ends without moving
    state.pendingRoll = null;
    endTurn(state);
    return;
  }

  if (isDoubles) {
    player.consecutiveDoubles += 1;
    if (player.consecutiveDoubles >= 3) {
      // Speeding: go directly to jail, do not move
      sendToJail(state, player, 'doubles', events);
      state.pendingRoll = null;
      endTurn(state);
      return;
    }
    player.extraRollsPending += 1;
    events.push({
      type: 'ExtraRollGranted',
      seq: nextSeq(state),
      playerId: player.id,
      reason: 'rolled_doubles',
    });
  } else {
    player.consecutiveDoubles = 0;
  }

  movePawnByDice(state, player, total, events, usedTurbo);
}

function movePawnByDice(
  state: GameState,
  player: Player,
  diceTotal: number,
  events: GameEvent[],
  usedTurbo = false,
): void {
  const effectiveSteps = computeEffectiveDiceSteps(diceTotal, usedTurbo, player.pawn);
  const move = computeMove(player.position, effectiveSteps, state.board.size);
  player.position = move.to;

  events.push({
    type: 'PawnMoved',
    seq: nextSeq(state),
    playerId: player.id,
    from: move.from,
    to: move.to,
    path: move.path,
    bounced: move.bounced,
    passedStart: move.passedStart,
    reason: 'dice',
  });
  if (move.passedStart) {
    grantSalary(state, player, events);
  }
  state.phase = 'TILE_CHECK';
}

// ---------------------------------------------------------------------------
// Tile landing resolution
// ---------------------------------------------------------------------------

function drawCard(state: GameState, deck: 'chance' | 'chest'): MonopolyCard {
  const ids = state.decks[deck];
  const pos = state.deckPos[deck] % ids.length;
  state.deckPos[deck] = (pos + 1) % ids.length;
  const cardId = ids[pos];
  return CARD_BY_ID.get(cardId) ?? MONOPOLY_CARDS[0];
}

function movePlayerDirect(
  state: GameState,
  player: Player,
  steps: number,
  reason: 'bonus_advance' | 'penalty_retreat' | 'card',
  events: GameEvent[],
): { moved: boolean; passedStart: boolean } {
  if (steps === 0) return { moved: false, passedStart: false };
  const from = player.position;
  const move = computeMove(from, steps, state.board.size);
  if (move.to === from) return { moved: false, passedStart: false };

  player.position = move.to;
  events.push({
    type: 'PawnMoved',
    seq: nextSeq(state),
    playerId: player.id,
    from,
    to: move.to,
    path: move.path,
    bounced: move.bounced,
    passedStart: move.passedStart,
    reason,
  });
  if (move.passedStart) {
    grantSalary(state, player, events);
  }
  return { moved: true, passedStart: move.passedStart };
}

function payRentForTile(
  state: GameState,
  player: Player,
  tileId: number,
  rentMultiplier: number,
  events: GameEvent[],
): void {
  const rentInfo = computeRent(state, tileId, state.pendingRoll?.chosenValue ?? 7);
  if (!rentInfo) return;
  const amount = rentInfo.amount * rentMultiplier;
  if (amount <= 0) return;

  // Insurance (Asuransi Sewa) cancels this rent payment
  if (player.shields > 0 || player.items.includes('shield')) {
    if (player.shields > 0) {
      player.shields -= 1;
    } else {
      const idx = player.items.indexOf('shield');
      if (idx >= 0) player.items.splice(idx, 1);
    }
    events.push({
      type: 'RentPaid',
      seq: nextSeq(state),
      fromId: player.id,
      toId: rentInfo.owner.id,
      tileId,
      amount: 0,
      blockedByInsurance: true,
    });
    return;
  }

  const paid = chargePlayer(state, player, amount, 'rent', events, rentInfo.owner.id);
  rentInfo.owner.stats.rentCollected += paid;
  player.stats.rentPaid += paid;

  events.push({
    type: 'RentPaid',
    seq: nextSeq(state),
    fromId: player.id,
    toId: rentInfo.owner.id,
    tileId,
    amount: paid,
    blockedByInsurance: false,
  });
}

function applyCardEffects(
  state: GameState,
  player: Player,
  card: MonopolyCard,
  depth: number,
  events: GameEvent[],
): void {
  for (const effect of card.effects) {
    // Stop applying further effects if the game ended (e.g. someone went bankrupt)
    if (state.phase === 'GAME_OVER') return;
    applyCardEffect(state, player, effect, depth, events);
  }
  void card;
}

function applyCardEffect(
  state: GameState,
  player: Player,
  effect: CardEffect,
  depth: number,
  events: GameEvent[],
): void {
  switch (effect.kind) {
    case 'money': {
      if (effect.amount >= 0) {
        player.money += effect.amount;
        emitMoney(state, player, effect.amount, 'card', events);
      } else {
        chargePlayer(state, player, -effect.amount, 'card', events);
      }
      break;
    }
    case 'toParkingPot': {
      const paid = chargePlayer(state, player, effect.amount, 'card', events);
      state.parkingPot += paid;
      break;
    }
    case 'payEach': {
      for (const rival of state.players) {
        if (rival.id === player.id || rival.bankrupt) continue;
        if (player.bankrupt) break;
        chargePlayer(state, player, effect.amount, 'card', events, rival.id);
      }
      break;
    }
    case 'grantItem': {
      tryGrantItem(state, player, 'board_event', events, 1);
      break;
    }
    case 'collectFromEach': {
      for (const rival of state.players) {
        if (rival.id === player.id || rival.bankrupt) continue;
        // chargePlayer transfers whatever was paid to the collector (player)
        chargePlayer(state, rival, effect.amount, 'card', events, player.id);
      }
      break;
    }
    case 'jailFree': {
      player.jailFreeCards += 1;
      break;
    }
    case 'gotoJail': {
      sendToJail(state, player, 'card', events);
      break;
    }
    case 'repairs': {
      let total = 0;
      for (const [k, ps] of Object.entries(state.properties)) {
        if (ps.ownerId !== player.id || ps.houses === 0) continue;
        const isHotel = ps.houses >= 5;
        total += isHotel ? effect.perHotel : ps.houses * effect.perHouse;
      }
      if (total > 0) {
        chargePlayer(state, player, total, 'card', events);
      }
      break;
    }
    case 'move': {
      const res = movePlayerDirect(state, player, effect.steps, 'card', events);
      if (res.moved && depth < 2) {
        applyTileLanding(state, player, depth + 1, events, 1);
        if (state.phase === 'CHALLENGE') return;
        if (state.phase === 'BUY_DECISION') return;
      }
      break;
    }
    case 'moveTo': {
      const size = state.board.size;
      const target = ((effect.tileId - 1) % size) + 1;
      // Walk forward around the loop to the target
      const distance = ((target - player.position) % size) + size;
      const fwd = distance % size;
      const res = movePlayerDirect(state, player, fwd, 'card', events);
      if (res.moved && depth < 2) {
        applyTileLanding(state, player, depth + 1, events, 1);
        if (state.phase === 'CHALLENGE' || state.phase === 'BUY_DECISION') return;
      }
      break;
    }
    case 'moveNearestRail': {
      const size = state.board.size;
      const pos = player.position;
      const sorted = [...RAIL_TILES].sort((a, b) => a - b);
      const next = sorted.find((t) => {
        const dist = ((t - pos) % size) + size;
        return dist % size > 0;
      }) ?? sorted[0];
      const dist = ((next - pos) % size) + size;
      const fwd = dist % size;
      const res = movePlayerDirect(state, player, fwd, 'card', events);
      if (res.moved && depth < 2) {
        // Double rent if the rail is owned
        applyTileLanding(state, player, depth + 1, events, 2);
        if (state.phase === 'CHALLENGE' || state.phase === 'BUY_DECISION') return;
      }
      break;
    }
    case 'moveNearestUtility': {
      const size = state.board.size;
      const pos = player.position;
      const sorted = [...UTILITY_TILES].sort((a, b) => a - b);
      const next = sorted.find((t) => {
        const dist = ((t - pos) % size) + size;
        return dist % size > 0;
      }) ?? sorted[0];
      const dist = ((next - pos) % size) + size;
      const fwd = dist % size;
      const res = movePlayerDirect(state, player, fwd, 'card', events);
      if (res.moved && depth < 2) {
        applyTileLanding(state, player, depth + 1, events, 1);
        if (state.phase === 'CHALLENGE' || state.phase === 'BUY_DECISION') return;
      }
      break;
    }
  }
}

/**
 * Resolves whatever tile the player currently stands on.
 * `rentMultiplier` doubles rent for the moveNearestRail chance card.
 */
function applyTileLanding(
  state: GameState,
  player: Player,
  depth: number,
  events: GameEvent[],
  rentMultiplier = 1,
  duelOpponentId?: string,
  tiles: readonly Tile[] = TILES,
): void {
  if (state.phase === 'GAME_OVER') return;
  const tileId = player.position;
  const tile = tiles.find((t) => t.id === tileId);
  const prop = getPropertyAt(tileId);

  // Determine kind: prefer explicit tile override / live data table, fallback to scenic
  let kind = tile?.kind ?? 'scenic';
  if (prop && kind === 'scenic') kind = prop.kind;

  switch (kind) {
    case 'start': {
      // Salary is granted when the pawn's path passes/lands on START (see movePlayerDirect).
      endTurn(state);
      break;
    }
    case 'street':
    case 'rail':
    case 'utility': {
      const ps = state.properties[tileId];
      if (!ps) {
        // Unowned: offer to buy
        state.phase = 'BUY_DECISION';
        events.push({
          type: 'PropertyOffer',
          seq: nextSeq(state),
          playerId: player.id,
          tileId,
          price: prop?.price ?? 0,
        });
      } else if (ps.mortgaged || ps.ownerId === player.id) {
        endTurn(state);
      } else {
        payRentForTile(state, player, tileId, rentMultiplier, events);
        endTurn(state);
      }
      break;
    }
    case 'chance': {
      const card = drawCard(state, 'chance');
      events.push({
        type: 'CardDrawn',
        seq: nextSeq(state),
        playerId: player.id,
        deck: 'chance',
        cardId: card.id,
        text: card.text,
      });
      applyCardEffects(state, player, card, depth, events);
      if (!inPhase(state, 'CHALLENGE', 'BUY_DECISION', 'GAME_OVER', 'AUCTION')) {
        endTurn(state);
      }
      break;
    }
    case 'chest': {
      const card = drawCard(state, 'chest');
      events.push({
        type: 'CardDrawn',
        seq: nextSeq(state),
        playerId: player.id,
        deck: 'chest',
        cardId: card.id,
        text: card.text,
      });
      applyCardEffects(state, player, card, depth, events);
      if (!inPhase(state, 'CHALLENGE', 'BUY_DECISION', 'GAME_OVER', 'AUCTION')) {
        endTurn(state);
      }
      break;
    }
    case 'tax': {
      const amount = getEffectiveTaxAmount(state, getTaxAt(tileId) ?? 1000);
      const paid = chargePlayer(state, player, amount, 'tax', events);
      state.parkingPot += paid;
      endTurn(state);
      break;
    }
    case 'free_parking': {
      if (state.parkingPot > 0) {
        const amount = state.parkingPot;
        state.parkingPot = 0;
        player.money += amount;
        emitMoney(state, player, amount, 'parking', events);
        events.push({
          type: 'ParkingPotCollected',
          seq: nextSeq(state),
          playerId: player.id,
          amount,
        });
      }
      endTurn(state);
      break;
    }
    case 'goto_jail': {
      sendToJail(state, player, 'tile', events);
      endTurn(state);
      break;
    }
    case 'jail': {
      endTurn(state);
      break;
    }
    case 'scenic': {
      const rng = deriveRng(state.matchSeed, state.eventSeq + 1, `scenic_${tileId}`);
      const roll = rng.nextInt(1, 10);
      const name = getScenicName(tileId);
      if (roll <= 4) {
        chargePlayer(state, player, 300, 'scenic', events);
      } else if (roll <= 7) {
        player.money += 250;
        emitMoney(state, player, 250, 'scenic', events);
      } else {
        player.money += 100;
        emitMoney(state, player, 100, 'scenic', events);
      }
      void name;
      endTurn(state);
      break;
    }
    case 'challenge': {
      if (depth > 0) {
        // Chained landing never starts a second minigame
        endTurn(state);
        break;
      }
      startChallengeAtTile(state, player, tile, events, duelOpponentId);
      break;
    }
    default: {
      endTurn(state);
    }
  }
}

export function resolveTile(
  inputState: GameState,
  tiles: readonly Tile[] = TILES,
  _nowMs = 0,
  duelOpponentId?: string,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TILE_CHECK') {
    throw new Error(`resolveTile called in invalid phase ${state.phase}`);
  }
  const active = getActivePlayer(state);
  const events: GameEvent[] = [];

  applyTileLanding(state, active, 0, events, 1, duelOpponentId, tiles);

  if (inPhase(state, 'TURN_END', 'EXTRA_ROLL')) {
    state.pendingRoll = null;
  }
  state.stateVersion += 1;
  return { state, events };
}

function startChallengeAtTile(
  state: GameState,
  active: Player,
  tile: Tile | undefined,
  events: GameEvent[],
  duelOpponentId?: string,
): void {
  const tileId = active.position;
  const isLiveBoard = !tile || tile.kind === 'challenge';

  // Shuffled epoch deck cycles minigames cleanly.
  const pool = PLAYABLE_TILE_ARCHETYPES;
  const totalRolls = Math.max(1, state.players.reduce((sum, p) => sum + p.stats.rolls, 0));
  const deckSize = pool.length;
  const drawIndex = totalRolls - 1;
  const epoch = Math.floor(drawIndex / deckSize);
  const posInEpoch = drawIndex % deckSize;
  const epochDeck = new SeededRng(hashSeed(state.matchSeed, epoch, 'challenge_deck')).shuffle(pool);
  if (epoch > 0) {
    const prevDeck = new SeededRng(hashSeed(state.matchSeed, epoch - 1, 'challenge_deck')).shuffle(pool);
    if (epochDeck[0] === prevDeck[deckSize - 1]) {
      [epochDeck[0], epochDeck[1]] = [epochDeck[1], epochDeck[0]];
    }
  }
  const forcedArchetype = tile?.params?.__forceArchetype ? tile.archetype : undefined;
  let chosenArchetype: ChallengeArchetype =
    forcedArchetype && forcedArchetype !== 'start' ? forcedArchetype : epochDeck[posInEpoch];
  if (!forcedArchetype && state.rulePreset === 'zama_vault') {
    if (tileId === 7) chosenArchetype = 'cipher_auction';
    else if (tileId === 9) chosenArchetype = 'acl_keymaster';
  }
  let chosenMode: 'solo' | 'duel' | 'all_play' = 'solo';
  if (chosenArchetype === 'quick_duel' && state.players.length >= 2) {
    chosenMode = 'duel';
  }

  const runtimeSeed = deriveChallengeRuntimeSeed(state.matchSeed, state.eventSeq + 1, tileId);
  const spec = ARCHETYPE_REGISTRY[chosenArchetype];
  const difficulty = tile?.difficulty ?? 2;
  const params = buildChallengeRuntimeParams(chosenArchetype, tile?.params ?? {}, runtimeSeed, difficulty, tileId, true);

  const rewardMoney = difficulty === 1 ? 300 : difficulty === 2 ? 500 : difficulty === 3 ? 800 : 1200;
  const reward = {
    money: rewardMoney,
    bonusType: difficulty >= 3 ? ('extra_dice' as const) : ('none' as const),
    bonusValue: 1,
  };
  const penalty = {
    type: (difficulty >= 3 ? 'skip_turn' : 'retreat') as 'skip_turn' | 'retreat',
    value: difficulty >= 3 ? 1 : 300 + difficulty * 150,
  };

  let participantIds: string[] = [active.id];
  let resolvedOpponentId: string | undefined;
  let awaitingDuelPick = false;

  if (chosenMode === 'duel') {
    const candidates = state.players.filter((p) => p.id !== active.id && !p.bankrupt);
    const explicitOpp = duelOpponentId ? candidates.find((c) => c.id === duelOpponentId) : undefined;
    if (explicitOpp) {
      resolvedOpponentId = explicitOpp.id;
      participantIds = [active.id, explicitOpp.id];
    } else if (active.isBot && candidates.length > 0) {
      const botOpp = [...candidates].sort((a, b) => b.money - a.money || b.position - a.position)[0];
      resolvedOpponentId = botOpp.id;
      participantIds = [active.id, botOpp.id];
    } else if (candidates.length > 0) {
      resolvedOpponentId = undefined;
      participantIds = [active.id];
      awaitingDuelPick = true;
    } else {
      chosenMode = 'solo';
    }
  }

  const durationMs = spec.baseDurationMs + getChallengeBonusDurationMs(active.pawn);
  const challenge: ActiveChallenge = {
    tileId,
    archetype: chosenArchetype,
    mode: chosenMode,
    difficulty,
    title: isLiveBoard ? spec.displayName : (tile?.title ?? spec.displayName),
    flavorText: isLiveBoard ? spec.instruction : (tile?.flavorText ?? spec.instruction),
    seed: runtimeSeed,
    params,
    reward,
    penalty,
    ownerPlayerId: active.id,
    opponentId: resolvedOpponentId,
    awaitingDuelPick: awaitingDuelPick || undefined,
    participantIds,
    submissions: {},
    deadlineAt: Date.now() + (awaitingDuelPick ? 12_000 + durationMs : durationMs + 1500),
    durationMs,
  };

  state.activeChallenge = challenge;
  state.phase = 'CHALLENGE';

  events.push({
    type: 'ChallengeStarted',
    seq: nextSeq(state),
    challenge,
  });
}

export function selectDuelOpponent(
  inputState: GameState,
  ownerPlayerId: string,
  opponentId?: string,
  nowMs = Date.now(),
): GameState {
  const state = cloneState(inputState);
  if (state.phase !== 'CHALLENGE' || !state.activeChallenge) {
    throw new Error('No active challenge to select duel opponent for');
  }
  const ch = state.activeChallenge;
  if (ch.mode !== 'duel') {
    throw new Error('Only duel challenges allow selecting an opponent');
  }
  if (ch.ownerPlayerId !== ownerPlayerId) {
    throw new Error('Only challenge owner can choose the duel opponent');
  }
  const candidates = state.players.filter((p) => p.id !== ch.ownerPlayerId && !p.bankrupt);
  if (candidates.length === 0) {
    ch.awaitingDuelPick = false;
    ch.opponentId = undefined;
    ch.participantIds = [ch.ownerPlayerId];
    state.stateVersion += 1;
    return state;
  }
  const picked =
    (opponentId ? candidates.find((c) => c.id === opponentId) : undefined) ??
    [...candidates].sort((a, b) => b.money - a.money || b.position - a.position)[0];
  ch.opponentId = picked.id;
  ch.participantIds = [ch.ownerPlayerId, picked.id];
  ch.awaitingDuelPick = false;
  ch.deadlineAt = nowMs + ch.durationMs + 1500;
  state.stateVersion += 1;
  return state;
}

export function recordChallengeSubmission(
  inputState: GameState,
  submission: ChallengeSubmission,
): GameState {
  const state = cloneState(inputState);
  if (state.phase !== 'CHALLENGE' || !state.activeChallenge) {
    throw new Error('No active challenge to submit to');
  }
  const ch = state.activeChallenge;
  if (ch.awaitingDuelPick) {
    throw new Error('Waiting for challenger to select duel opponent');
  }
  const allowed =
    ch.participantIds.includes(submission.playerId) &&
    (ch.mode === 'duel'
      ? submission.playerId === ch.ownerPlayerId || submission.playerId === ch.opponentId
      : ch.mode === 'solo'
        ? submission.playerId === ch.ownerPlayerId
        : true);
  if (!allowed) {
    throw new Error(`Player ${submission.playerId} is not a participant in this challenge`);
  }
  if (ch.submissions[submission.playerId]) {
    throw new Error(`Player ${submission.playerId} has already submitted to this challenge`);
  }
  ch.submissions[submission.playerId] = submission;
  state.stateVersion += 1;
  return state;
}

function tryGrantItem(
  state: GameState,
  player: Player,
  source: 'challenge' | 'trailing_bonus' | 'wheel' | 'gift' | 'board_event' | 'mission',
  events: GameEvent[],
  forcedChance?: number,
): ItemType | null {
  if (player.items.length >= 2) return null;

  const minWorth = Math.min(...state.players.filter((p) => !p.bankrupt).map((p) => computeNetWorth(state, p)));
  const maxWorth = Math.max(...state.players.filter((p) => !p.bankrupt).map((p) => computeNetWorth(state, p)));
  const myWorth = computeNetWorth(state, player);
  const isTrailing = myWorth === minWorth && minWorth < maxWorth;

  const rng = deriveRng(state.matchSeed, state.eventSeq + 1, `item_${player.id}`);
  const presetTrailing =
    state.rulePreset === 'pesta_item' ? 0.78 : state.rulePreset === 'kilat' ? 0.6 : 0.45;
  const presetNormal =
    state.rulePreset === 'pesta_item' ? 0.58 : state.rulePreset === 'kilat' ? 0.4 : 0.22;
  const chance = forcedChance ?? (isTrailing ? presetTrailing : presetNormal);
  if (!rng.chance(chance)) return null;

  const item = rng.pick(ALL_ITEMS);
  player.items.push(item);
  events.push({
    type: 'ItemGained',
    seq: nextSeq(state),
    playerId: player.id,
    item,
    source: isTrailing && forcedChance === undefined ? 'trailing_bonus' : source,
  });
  return item;
}

export function computePodium(state: GameState): PodiumEntry[] {
  const worth = new Map<string, number>();
  for (const p of state.players) {
    worth.set(p.id, computeNetWorth(state, p));
  }
  const sorted = [...state.players].sort((a, b) => {
    if (a.id === state.winnerId) return -1;
    if (b.id === state.winnerId) return 1;
    const wa = worth.get(a.id) ?? 0;
    const wb = worth.get(b.id) ?? 0;
    if (wb !== wa) return wb - wa;
    return b.stats.propertiesBought - a.stats.propertiesBought;
  });

  return sorted.map((p, idx) => ({
    rank: idx + 1,
    playerId: p.id,
    name: p.name,
    pawn: p.pawn,
    color: p.color,
    accessory: p.accessory ?? 'none',
    position: p.position,
    money: p.money,
    netWorth: worth.get(p.id) ?? 0,
    isWinner: p.id === state.winnerId,
  }));
}

export function checkWin(state: GameState): string | null {
  return state.winnerId;
}

export function applyChallengeResult(inputState: GameState): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'CHALLENGE' || !state.activeChallenge) {
    throw new Error(`Cannot apply challenge result in phase ${state.phase}`);
  }

  const challenge = state.activeChallenge;
  const owner = getPlayerById(state, challenge.ownerPlayerId);
  const landedTile = owner.position;
  const events: GameEvent[] = [];

  state.phase = 'APPLY_RESULT';

  const validatedOutcomes: Array<{
    playerId: string;
    success: boolean;
    score: number;
    reason?: string;
  }> = [];

  for (const pid of challenge.participantIds) {
    const participant = getPlayerById(state, pid);
    let sub = challenge.submissions[pid];
    if (!sub) {
      if (participant.isBot) {
        const botRng = new SeededRng(hashSeed(challenge.seed, pid, 'bot'));
        sub = simulateBotChallengeSubmission(challenge, pid, participant.botDifficulty, botRng);
      } else {
        sub = {
          playerId: pid,
          claimedSuccess: false,
          score: 0,
          inputLog: { startedAt: 0, completedAt: 0 },
        };
      }
    }
    const verdict = validateChallengeSubmission(challenge, sub);
    validatedOutcomes.push({
      playerId: pid,
      success: verdict.success,
      score: verdict.score,
      reason: verdict.reason,
    });
  }

  // Duel resolution: owner wins if owner succeeded AND scored >= opponent
  if (challenge.mode === 'duel' && challenge.opponentId) {
    const ownerRes = validatedOutcomes.find((o) => o.playerId === owner.id)!;
    const oppRes = validatedOutcomes.find((o) => o.playerId === challenge.opponentId)!;
    const ownerWon = ownerRes.success && (!oppRes.success || ownerRes.score >= oppRes.score);
    ownerRes.success = ownerWon;
    oppRes.success = !ownerWon && oppRes.success;
  }

  const ranked = [...validatedOutcomes].sort((a, b) => {
    if (a.success !== b.success) return a.success ? -1 : 1;
    return b.score - a.score;
  });
  const outcomes: ChallengeParticipantOutcome[] = ranked.map((r, idx) => ({
    ...r,
    rank: idx + 1,
  }));

  const ownerOutcome = outcomes.find((o) => o.playerId === owner.id)!;
  owner.stats.challengesTotal += 1;
  if (ownerOutcome.success) {
    owner.stats.challengesWon += 1;
  }

  const moneyDelta: Record<string, number> = {};
  const shieldsDelta: Record<string, number> = {};
  let bonusApplied: string | undefined;
  let penaltyApplied: string | undefined;
  let antiFrustrationSaved = false;
  let serverSummaryText = '';
  const usedDoubleMoney = Boolean(owner.activeDoubleMoney);
  owner.activeDoubleMoney = false;

  // Award all-play participants
  if (challenge.mode === 'all_play') {
    for (const out of outcomes) {
      const p = getPlayerById(state, out.playerId);
      if (out.rank === 1 && out.success) {
        const partyPerk = p.pawn === 'bebek' ? 500 : 0;
        const bonusMoney = (p.id === owner.id ? challenge.reward.money + 500 : 800) + partyPerk;
        p.money += bonusMoney;
        moneyDelta[p.id] = bonusMoney;
        emitMoney(state, p, bonusMoney, 'allplay', events);
      } else if (out.success) {
        p.money += 300;
        moneyDelta[p.id] = 300;
        emitMoney(state, p, 300, 'allplay', events);
      } else {
        moneyDelta[p.id] = 0;
      }
    }
  }

  let deferredAdvance = 0;
  let deferredRetreat = 0;

  if (challenge.archetype === 'lucky_wheel') {
    const slices = challenge.params.slices as Array<{
      label: string;
      kind: string;
      stars: number;
      advance: number;
    }>;
    const idx = Number(challenge.params.serverOutcomeIndex ?? 0);
    const slice = slices[idx] ?? slices[0];
    // Wheel slice stars are converted to money (Ã—250)
    const awardedMoney = (usedDoubleMoney && slice.stars > 0 ? slice.stars * 2 : slice.stars) * 250;
    owner.money = Math.max(0, owner.money + awardedMoney);
    moneyDelta[owner.id] = awardedMoney;
    if (awardedMoney !== 0) emitMoney(state, owner, awardedMoney, 'challenge', events);
    if (usedDoubleMoney && slice.stars > 0) {
      bonusApplied = 'Kupon 2x';
    }
    if (slice.kind === 'shield') {
      owner.shields += 1;
      shieldsDelta[owner.id] = (shieldsDelta[owner.id] ?? 0) + 1;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Asuransi Sewa` : 'Asuransi Sewa';
    } else if (slice.kind === 'item') {
      tryGrantItem(state, owner, 'wheel', events, 1);
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Item Acak` : 'Item Acak';
    } else if (slice.advance > 0) {
      deferredAdvance = slice.advance;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Maju ${slice.advance} petak` : `Maju ${slice.advance} petak`;
    } else if (slice.advance < 0) {
      deferredRetreat = Math.abs(slice.advance);
      penaltyApplied = `Mundur ${deferredRetreat} petak`;
    }
    serverSummaryText = `Roda berhenti di: ${slice.label}`;
    owner.consecutivePenalties = slice.kind === 'slip' ? owner.consecutivePenalties + 1 : 0;
  } else if (challenge.archetype === 'gift_trap') {
    const variant = challenge.params.variant as (typeof GIFT_TRAP_VARIANTS)[number];
    const awardedMoney =
      (usedDoubleMoney && variant.starsDelta > 0 ? variant.starsDelta * 2 : variant.starsDelta) * 250;
    owner.money = Math.max(0, owner.money + awardedMoney);
    moneyDelta[owner.id] = awardedMoney;
    if (awardedMoney !== 0) emitMoney(state, owner, awardedMoney, 'challenge', events);
    if (usedDoubleMoney && variant.starsDelta > 0) {
      bonusApplied = 'Kupon 2x';
    }
    if (variant.grantShield) {
      owner.shields += 1;
      shieldsDelta[owner.id] = (shieldsDelta[owner.id] ?? 0) + 1;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Asuransi Sewa` : 'Asuransi Sewa';
    }
    if (variant.grantItem) {
      tryGrantItem(state, owner, 'gift', events, 1);
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Item Kejutan` : 'Item Kejutan';
    }
    if (variant.moveDelta > 0) {
      deferredAdvance = variant.moveDelta;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Maju +${variant.moveDelta}` : `Maju +${variant.moveDelta}`;
      owner.consecutivePenalties = 0;
    } else if (variant.moveDelta < 0) {
      if (owner.consecutivePenalties >= 2) {
        antiFrustrationSaved = true;
        penaltyApplied = 'Diselamatkan Kartu Kasihan!';
      } else {
        deferredRetreat = Math.abs(variant.moveDelta);
        penaltyApplied = `Mundur ${deferredRetreat} petak`;
        owner.consecutivePenalties += 1;
      }
    } else {
      owner.consecutivePenalties = 0;
    }
    serverSummaryText = `${variant.title}: ${variant.flavorText}`;
  } else if (ownerOutcome.success) {
    owner.consecutivePenalties = 0;
    owner.challengeStreak += 1;
    if (challenge.mode !== 'all_play') {
      const wonBaseMoney = usedDoubleMoney ? challenge.reward.money * 2 : challenge.reward.money;
      owner.money += wonBaseMoney;
      moneyDelta[owner.id] = wonBaseMoney;
      emitMoney(state, owner, wonBaseMoney, 'challenge', events);
      if (usedDoubleMoney && challenge.reward.money > 0) {
        bonusApplied = 'Kupon 2x';
      }
    } else {
      moneyDelta[owner.id] = moneyDelta[owner.id] ?? 0;
    }
    if (challenge.reward.bonusType === 'extra_dice') {
      owner.extraRollsPending += 1;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Dadu Ekstra!` : 'Dadu Ekstra!';
      events.push({
        type: 'ExtraRollGranted',
        seq: nextSeq(state),
        playerId: owner.id,
        reason: 'challenge_bonus',
      });
    } else if (challenge.reward.bonusType === 'shield') {
      owner.shields += 1;
      shieldsDelta[owner.id] = (shieldsDelta[owner.id] ?? 0) + 1;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Asuransi Sewa` : 'Asuransi Sewa';
    }
    if (owner.challengeStreak >= 2) {
      owner.money += 500;
      moneyDelta[owner.id] = (moneyDelta[owner.id] ?? 0) + 500;
      emitMoney(state, owner, 500, 'challenge', events);
      const streakTag = `Kombo ${owner.challengeStreak}x (+Rp500)`;
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ ${streakTag}` : streakTag;
    }
    if (challenge.mode === 'duel' && owner.pawn === 'bebek') {
      owner.money += 500;
      moneyDelta[owner.id] = (moneyDelta[owner.id] ?? 0) + 500;
      emitMoney(state, owner, 500, 'duel', events);
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Semangat Pesta +Rp500` : 'Semangat Pesta +Rp500';
    }
    const richestWorth = Math.max(
      ...state.players.filter((p) => p.id !== owner.id && !p.bankrupt).map((p) => computeNetWorth(state, p)),
    );
    if (Number.isFinite(richestWorth) && computeNetWorth(state, owner) * 2 <= richestWorth) {
      owner.money += 500;
      moneyDelta[owner.id] = (moneyDelta[owner.id] ?? 0) + 500;
      emitMoney(state, owner, 500, 'challenge', events);
      bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Bonus Ngejar +Rp500` : 'Bonus Ngejar +Rp500';
    }
    if (state.rulePreset === 'kilat') {
      deferredAdvance += 1;
      bonusApplied = bonusApplied ? `${bonusApplied} & Kilat +1` : 'Bonus Kilat +1 petak';
    }
    // 3-win streak guarantees an item (or bonus money if bag full)
    if (owner.challengeStreak >= 3 && owner.challengeStreak % 3 === 0) {
      const granted = tryGrantItem(state, owner, 'challenge', events, 1);
      if (!granted) {
        owner.money += 2000;
        moneyDelta[owner.id] = (moneyDelta[owner.id] ?? 0) + 2000;
        emitMoney(state, owner, 2000, 'challenge', events);
        bonusApplied = bonusApplied ? `${bonusApplied} â€¢ Bonus Kombo +Rp2.000` : 'Bonus Kombo +Rp2.000';
      }
    } else {
      tryGrantItem(state, owner, 'challenge', events);
    }
    serverSummaryText = `BERHASIL! ${owner.name} dapat +Rp${(moneyDelta[owner.id] ?? 0).toLocaleString('id-ID')}${bonusApplied ? ` (${bonusApplied})` : ''}!`;
  } else {
    // Owner failed
    owner.challengeStreak = 0;
    if (challenge.mode !== 'all_play') {
      moneyDelta[owner.id] = 0;
    }
    if (challenge.mode === 'duel' && challenge.opponentId) {
      const opp = getPlayerById(state, challenge.opponentId);
      const oppMoney = opp.pawn === 'bebek' ? 1500 : 1000;
      opp.money += oppMoney;
      moneyDelta[opp.id] = oppMoney;
      emitMoney(state, opp, oppMoney, 'duel', events);
    }

    if (challenge.penalty.type !== 'none') {
      if (owner.consecutivePenalties >= 2) {
        antiFrustrationSaved = true;
        penaltyApplied = 'Kartu Kasihan aktif! Tidak kena penalti.';
      } else if (challenge.penalty.type === 'retreat') {
        const fine = challenge.penalty.value ?? 300;
        const paid = chargePlayer(state, owner, fine, 'challenge', events);
        state.parkingPot += paid;
        penaltyApplied = `Denda Rp${paid.toLocaleString('id-ID')}`;
        owner.consecutivePenalties += 1;
      } else if (challenge.penalty.type === 'skip_turn') {
        owner.skipTurns += challenge.penalty.value ?? 1;
        penaltyApplied = 'Lewat 1 giliran';
        owner.consecutivePenalties += 1;
      }
    }
    serverSummaryText = `YAAH... ${owner.name} gagal tantangan.${penaltyApplied ? ` (${penaltyApplied})` : ''}`;
  }

  events.push({
    type: 'ChallengeResolved',
    seq: nextSeq(state),
    tileId: landedTile,
    archetype: challenge.archetype,
    ownerPlayerId: owner.id,
    outcomes,
    moneyDelta,
    shieldsDelta: Object.keys(shieldsDelta).length > 0 ? shieldsDelta : undefined,
    bonusApplied,
    penaltyApplied,
    antiFrustrationSaved,
    serverSummaryText,
  });

  if (ownerOutcome.success) {
    updatePlayerMission(state, owner, 'win_3', events);
    if (owner.challengeStreak > 0) {
      updatePlayerMission(state, owner, 'streak_2', events, owner.challengeStreak);
    }
  }

  if (inPhase(state, 'GAME_OVER')) {
    state.activeChallenge = null;
    state.pendingRoll = null;
    state.stateVersion += 1;
    return { state, events };
  }

  // Deferred advance/retreat movement (chained tile resolution, guarded)
  if (deferredAdvance > 0) {
    movePlayerDirect(state, owner, deferredAdvance, 'bonus_advance', events);
    if (deferredAdvance > 0) {
      applyTileLanding(state, owner, 1, events, 1);
    }
  } else if (deferredRetreat > 0) {
    movePlayerDirect(state, owner, -deferredRetreat, 'penalty_retreat', events);
    applyTileLanding(state, owner, 1, events, 1);
  }

  state.activeChallenge = null;
  state.pendingRoll = null;

  if (inPhase(state, 'GAME_OVER')) {
    state.stateVersion += 1;
    return { state, events };
  }

  if (inPhase(state, 'BUY_DECISION', 'AUCTION')) {
    // Keep pending property offer / auction; extraRollsPending stays queued for nextTurn()
  } else if (owner.extraRollsPending > 0) {
    state.phase = 'EXTRA_ROLL';
  } else {
    endTurn(state);
  }

  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Property purchase & auction
// ---------------------------------------------------------------------------

function checkGroupMonopolyCompletion(
  state: GameState,
  playerId: string,
  tileId: number,
  events: GameEvent[],
  seenGroups?: Set<string>,
): void {
  const prop = getPropertyAt(tileId);
  if (!prop || prop.kind !== 'street' || !prop.groupId) return;
  const key = `${playerId}:${prop.groupId}`;
  if (seenGroups?.has(key)) return;
  if (!ownsFullGroup(state, playerId, prop.groupId)) return;
  seenGroups?.add(key);
  events.push({
    type: 'GroupMonopolyCompleted',
    seq: nextSeq(state),
    playerId,
    groupId: prop.groupId,
    groupName: PROPERTY_GROUPS[prop.groupId]?.name ?? prop.groupId,
  });
}

function awardProperty(state: GameState, player: Player, tileId: number, price: number, via: 'direct' | 'auction', events: GameEvent[]): void {
  state.properties[tileId] = { ownerId: player.id, houses: 0, mortgaged: false };
  player.stats.propertiesBought += 1;
  events.push({
    type: 'PropertyBought',
    seq: nextSeq(state),
    playerId: player.id,
    tileId,
    price,
    via,
  });
  checkGroupMonopolyCompletion(state, player.id, tileId, events);
  updatePlayerMission(state, player, 'buy_3', events);
}

/** Active player decides whether to buy the unowned property they landed on. */
export function respondBuy(
  inputState: GameState,
  playerId: string,
  tileId: number,
  wantBuy: boolean,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'BUY_DECISION') {
    throw new Error(`No property offer pending in phase ${state.phase}`);
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Only the landing player can respond to the offer');
  }
  if (active.position !== tileId) {
    throw new Error('Property tile does not match current position');
  }
  const prop = getPropertyAt(tileId);
  if (!prop) throw new Error(`No property at tile ${tileId}`);

  const events: GameEvent[] = [];

  if (wantBuy) {
    if (active.money < prop.price) {
      throw new Error('Uang tidak cukup untuk membeli properti ini!');
    }
    active.money -= prop.price;
    emitMoney(state, active, -prop.price, 'purchase', events);
    awardProperty(state, active, tileId, prop.price, 'direct', events);
    endTurn(state);
  } else {
    // Decline: start an auction among all active players
    const eligible = state.turnOrder
      .map((id) => getPlayerById(state, id))
      .filter((p) => !p.bankrupt);
    if (eligible.length <= 1) {
      endTurn(state);
      state.pendingRoll = null;
      state.stateVersion += 1;
      return { state, events };
    }
    const startIdx = state.turnOrder.indexOf(active.id);
    let nextActor = state.turnOrder[(startIdx + 1) % state.turnOrder.length];
    let guard = 0;
    while (guard < state.turnOrder.length) {
      const cand = getPlayerById(state, nextActor);
      if (!cand.bankrupt) break;
      nextActor = state.turnOrder[(state.turnOrder.indexOf(nextActor) + 1) % state.turnOrder.length];
      guard += 1;
    }
    state.activeAuction = {
      tileId,
      currentBid: 0,
      currentLeaderId: null,
      minStep: AUCTION_MIN_STEP,
      passedIds: [],
      nextActorId: nextActor,
    };
    state.phase = 'AUCTION';
    events.push({
      type: 'AuctionStarted',
      seq: nextSeq(state),
      tileId,
      participantIds: eligible.map((p) => p.id),
      startingBid: AUCTION_MIN_STEP,
    });
  }

  state.pendingRoll = null;
  state.stateVersion += 1;
  return { state, events };
}

function nextAuctionActor(state: GameState, auction: ActiveAuction): string | null {
  const order = state.turnOrder;
  let idx = order.indexOf(auction.nextActorId);
  for (let guard = 0; guard < order.length; guard++) {
    idx = (idx + 1) % order.length;
    const pid = order[idx];
    if (pid === auction.currentLeaderId) continue;
    if (auction.passedIds.includes(pid)) continue;
    const p = getPlayerById(state, pid);
    if (p.bankrupt) continue;
    return pid;
  }
  return null;
}

function resolveAuction(state: GameState, events: GameEvent[]): void {
  const auction = state.activeAuction!;
  const prop = getPropertyAt(auction.tileId)!;
  if (auction.currentLeaderId && auction.currentBid > 0) {
    const winner = getPlayerById(state, auction.currentLeaderId);
    winner.money -= auction.currentBid;
    emitMoney(state, winner, -auction.currentBid, 'auction', events);
    awardProperty(state, winner, auction.tileId, auction.currentBid, 'auction', events);
    events.push({
      type: 'AuctionWon',
      seq: nextSeq(state),
      playerId: winner.id,
      tileId: auction.tileId,
      amount: auction.currentBid,
    });
  }
  void prop;
  state.activeAuction = null;
  endTurn(state);
}

export function auctionBid(
  inputState: GameState,
  playerId: string,
  amount: number,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'AUCTION' || !state.activeAuction) {
    throw new Error('No auction in progress');
  }
  const auction = state.activeAuction;
  if (auction.nextActorId !== playerId) {
    throw new Error('Not your turn to bid in the auction');
  }
  if (auction.passedIds.includes(playerId)) {
    throw new Error('You already passed this auction');
  }
  const minBid = auction.currentBid + auction.minStep;
  if (!Number.isFinite(amount) || amount < minBid) {
    throw new Error(`Bid minimal Rp${minBid.toLocaleString('id-ID')}`);
  }
  const bidder = getPlayerById(state, playerId);
  if (bidder.bankrupt) throw new Error('Pemain sudah bangkrut');
  if (bidder.money < amount) {
    throw new Error('Uang tidak cukup untuk bid tersebut');
  }

  const events: GameEvent[] = [];
  auction.currentBid = amount;
  auction.currentLeaderId = playerId;
  events.push({
    type: 'AuctionBid',
    seq: nextSeq(state),
    playerId,
    tileId: auction.tileId,
    amount,
  });

  const next = nextAuctionActor(state, auction);
  if (next === null) {
    resolveAuction(state, events);
  } else {
    auction.nextActorId = next;
  }

  state.stateVersion += 1;
  return { state, events };
}

export function auctionPass(
  inputState: GameState,
  playerId: string,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'AUCTION' || !state.activeAuction) {
    throw new Error('No auction in progress');
  }
  const auction = state.activeAuction;
  if (auction.nextActorId !== playerId) {
    throw new Error('Not your turn in the auction');
  }
  if (auction.passedIds.includes(playerId)) {
    throw new Error('You already passed this auction');
  }

  const events: GameEvent[] = [];
  auction.passedIds.push(playerId);
  events.push({
    type: 'AuctionPassed',
    seq: nextSeq(state),
    playerId,
    tileId: auction.tileId,
  });

  const leaderStillActive = auction.currentLeaderId && !auction.passedIds.includes(auction.currentLeaderId);
  const remainingCandidates = state.turnOrder.filter((pid) => {
    if (pid === auction.currentLeaderId) return false;
    if (auction.passedIds.includes(pid)) return false;
    return !getPlayerById(state, pid).bankrupt;
  });

  if (auction.currentLeaderId && !leaderStillActive) {
    // Leader passed after bidding is impossible (leader never gets asked again), safety net
    resolveAuction(state, events);
  } else if (auction.currentLeaderId && remainingCandidates.length === 0) {
    resolveAuction(state, events);
  } else if (!auction.currentLeaderId && remainingCandidates.length === 0) {
    // Nobody bid at all
    state.activeAuction = null;
    endTurn(state);
  } else {
    const next = nextAuctionActor(state, auction);
    if (next === null) {
      if (auction.currentLeaderId) {
        resolveAuction(state, events);
      } else {
        state.activeAuction = null;
        endTurn(state);
      }
    } else {
      auction.nextActorId = next;
    }
  }

  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Building, selling, mortgaging
// ---------------------------------------------------------------------------

function requireOwnerAction(state: GameState, playerId: string, tileId: number): { player: Player; ps: OwnedPropertyState; prop: PropertyDef } {
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error('Aksi properti hanya bisa di awal giliranmu');
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Bukan giliranmu');
  }
  const ps = state.properties[tileId];
  if (!ps || ps.ownerId !== playerId) {
    throw new Error('Kamu tidak memiliki properti ini');
  }
  const prop = getPropertyAt(tileId);
  if (!prop) throw new Error(`No property at tile ${tileId}`);
  return { player: active, ps, prop };
}

export function buildHouse(inputState: GameState, playerId: string, tileId: number): StepResult {
  const state = cloneState(inputState);
  const { player, ps, prop } = requireOwnerAction(state, playerId, tileId);
  if (prop.kind !== 'street' || !prop.groupId) {
    throw new Error('Hanya rumah toko bisa membangun rumah');
  }
  if (!ownsFullGroup(state, playerId, prop.groupId)) {
    throw new Error('Kumpulkan seluruh grup warna dulu untuk membangun!');
  }
  if (ps.houses >= 5) {
    throw new Error('Sudah hotel, tidak bisa menambah lagi!');
  }
  const houseCost = getEffectiveHouseCost(state, prop.houseCost ?? 0);
  if (player.money < houseCost) {
    throw new Error('Uang tidak cukup untuk membangun!');
  }
  const groupTiles = getPropertiesInGroup(prop.groupId).map((p) => p.tileId);
  const minHouses = Math.min(...groupTiles.map((t) => state.properties[t]?.houses ?? 0));
  if (ps.houses > minHouses) {
    throw new Error('Bangun rumah secara merata di seluruh grup!');
  }

  const events: GameEvent[] = [];
  player.money -= houseCost;
  emitMoney(state, player, -houseCost, 'build', events);
  ps.houses += 1;
  events.push({
    type: 'HouseBuilt',
    seq: nextSeq(state),
    playerId,
    tileId,
    houses: ps.houses,
  });

  state.stateVersion += 1;
  return { state, events };
}

/** Builds 1 even house level across all lagging properties of a full Monopoly group in one action. */
export function buildGroupHouse(inputState: GameState, playerId: string, groupId: string): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error('Aksi properti hanya bisa di awal giliranmu');
  }
  const player = getActivePlayer(state);
  if (player.id !== playerId) {
    throw new Error('Bukan giliranmu');
  }
  if (!ownsFullGroup(state, playerId, groupId)) {
    throw new Error('Kumpulkan seluruh grup warna dulu untuk membangun!');
  }
  const groupProps = getPropertiesInGroup(groupId);
  if (groupProps.length === 0) {
    throw new Error('Grup properti tidak ditemukan');
  }
  const minHouses = Math.min(...groupProps.map((p) => state.properties[p.tileId]?.houses ?? 0));
  if (minHouses >= 5) {
    throw new Error('Seluruh grup sudah Hotel!');
  }
  const targets = groupProps.filter((p) => (state.properties[p.tileId]?.houses ?? 0) === minHouses);
  const unitCost = getEffectiveHouseCost(state, groupProps[0].houseCost ?? 0);
  const totalCost = unitCost * targets.length;
  if (player.money < totalCost) {
    throw new Error(`Butuh ${totalCost.toLocaleString('id-ID')} untuk upgrade 1 level grup!`);
  }

  const events: GameEvent[] = [];
  player.money -= totalCost;
  emitMoney(state, player, -totalCost, 'build', events);
  for (const prop of targets) {
    const ps = state.properties[prop.tileId];
    ps.houses += 1;
    events.push({
      type: 'HouseBuilt',
      seq: nextSeq(state),
      playerId,
      tileId: prop.tileId,
      houses: ps.houses,
    });
  }

  state.stateVersion += 1;
  return { state, events };
}

export function sellHouse(inputState: GameState, playerId: string, tileId: number): StepResult {
  const state = cloneState(inputState);
  const { player, ps, prop } = requireOwnerAction(state, playerId, tileId);
  if (prop.kind !== 'street') {
    throw new Error('Properti ini tidak punya rumah');
  }
  if (ps.houses <= 0) {
    throw new Error('Tidak ada rumah untuk dijual');
  }
  const groupTiles = getPropertiesInGroup(prop.groupId ?? '').map((p) => p.tileId);
  const maxHouses = Math.max(...groupTiles.map((t) => state.properties[t]?.houses ?? 0));
  if (ps.houses < maxHouses) {
    throw new Error('Jual rumah secara merata di seluruh grup!');
  }

  const events: GameEvent[] = [];
  ps.houses -= 1;
  const refund = Math.floor((prop.houseCost ?? 0) / 2);
  player.money += refund;
  emitMoney(state, player, refund, 'build', events);
  events.push({
    type: 'HouseSold',
    seq: nextSeq(state),
    playerId,
    tileId,
    houses: ps.houses,
  });

  state.stateVersion += 1;
  return { state, events };
}

export function mortgageProperty(inputState: GameState, playerId: string, tileId: number): StepResult {
  const state = cloneState(inputState);
  const { player, ps, prop } = requireOwnerAction(state, playerId, tileId);
  if (ps.mortgaged) {
    throw new Error('Properti sudah dijaminkan');
  }
  if (ps.houses > 0) {
    throw new Error('Jual semua rumah dulu sebelum menjaminkan!');
  }
  if (prop.kind === 'street' && prop.groupId) {
    const groupTiles = getPropertiesInGroup(prop.groupId).map((p) => p.tileId);
    const anyHouses = groupTiles.some((t) => (state.properties[t]?.houses ?? 0) > 0);
    if (anyHouses) {
      throw new Error('Jual semua rumah di grup warna ini dulu sebelum menjaminkan!');
    }
  }

  const events: GameEvent[] = [];
  ps.mortgaged = true;
  const value = Math.floor(prop.price / 2);
  player.money += value;
  emitMoney(state, player, value, 'mortgage', events);
  events.push({
    type: 'PropertyMortgaged',
    seq: nextSeq(state),
    playerId,
    tileId,
    value,
  });

  state.stateVersion += 1;
  return { state, events };
}

export function unmortgageProperty(inputState: GameState, playerId: string, tileId: number): StepResult {
  const state = cloneState(inputState);
  const { player, ps, prop } = requireOwnerAction(state, playerId, tileId);
  if (!ps.mortgaged) {
    throw new Error('Properti tidak sedang dijaminkan');
  }
  const cost = Math.ceil((prop.price / 2) * 1.1);
  if (player.money < cost) {
    throw new Error('Uang tidak cukup untuk menebus hipotek!');
  }

  const events: GameEvent[] = [];
  ps.mortgaged = false;
  player.money -= cost;
  emitMoney(state, player, -cost, 'mortgage', events);
  events.push({
    type: 'PropertyUnmortgaged',
    seq: nextSeq(state),
    playerId,
    tileId,
    cost,
  });

  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Jail actions
// ---------------------------------------------------------------------------

export function payJailFine(inputState: GameState, playerId: string): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error('Aksi penjara hanya di awal giliran');
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Bukan giliranmu');
  }
  if (active.jailTurns <= 0) {
    throw new Error('Kamu tidak sedang di penjara');
  }
  if (active.money < JAIL_FINE) {
    throw new Error('Uang tidak cukup untuk membayar jaminan!');
  }

  const events: GameEvent[] = [];
  active.money -= JAIL_FINE;
  emitMoney(state, active, -JAIL_FINE, 'jail', events);
  state.parkingPot += JAIL_FINE;
  active.jailTurns = 0;
  active.consecutiveDoubles = 0;
  events.push({
    type: 'ReleasedFromJail',
    seq: nextSeq(state),
    playerId,
    method: 'fine',
  });
  if (active.pawn === 'jamur') {
    active.money += 400;
    emitMoney(state, active, 400, 'jail', events);
  }

  state.stateVersion += 1;
  return { state, events };
}

export function useJailCard(inputState: GameState, playerId: string): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error('Aksi penjara hanya di awal giliran');
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Bukan giliranmu');
  }
  if (active.jailTurns <= 0) {
    throw new Error('Kamu tidak sedang di penjara');
  }
  if (active.jailFreeCards <= 0) {
    throw new Error('Kamu tidak punya Kartu Bebas Penjara!');
  }

  const events: GameEvent[] = [];
  active.jailFreeCards -= 1;
  active.jailTurns = 0;
  active.consecutiveDoubles = 0;
  events.push({
    type: 'ReleasedFromJail',
    seq: nextSeq(state),
    playerId,
    method: 'card',
  });
  if (active.pawn === 'jamur') {
    active.money += 400;
    emitMoney(state, active, 400, 'jail', events);
  }

  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Shop (Toko Doodle)
// ---------------------------------------------------------------------------

/**
 * Lets the active player exchange money for a surprise or hand-picked tactical item before rolling.
 */
export function buyShopItem(inputState: GameState, playerId: string, chosenItem?: ItemType): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error(`Shop only available in TURN_BEGIN (current: ${state.phase})`);
  }
  const active = getActivePlayer(state);
  if (active.id !== playerId) {
    throw new Error('Only active player can buy an item');
  }
  if (chosenItem && !ALL_ITEMS.includes(chosenItem)) {
    throw new Error(`Item tidak valid: ${chosenItem}`);
  }
  const shopCost = chosenItem
    ? getItemDirectCost(active.pawn, state.rulePreset)
    : getPlayerShopCost(active.pawn, state.rulePreset);
  if (active.money < shopCost) {
    throw new Error(`Butuh minimal Rp${shopCost.toLocaleString('id-ID')} untuk membeli item!`);
  }
  if (active.items.length >= 2) {
    throw new Error('Tas itemmu sudah penuh (maksimal 2 item)!');
  }

  const events: GameEvent[] = [];
  active.money -= shopCost;
  emitMoney(state, active, -shopCost, 'shop', events);
  const rng = deriveRng(state.matchSeed, state.eventSeq + 1, 'star_shop');
  const item = chosenItem ?? rng.pick(ALL_ITEMS);
  active.items.push(item);

  events.push({
    type: 'ItemGained',
    seq: nextSeq(state),
    playerId,
    item,
    source: 'shop',
    moneyCost: shopCost,
  });

  state.stateVersion += 1;
  return { state, events };
}

/** Backwards-compatible alias. */
export const buyStarItem = buyShopItem;

// ---------------------------------------------------------------------------
// Player-to-player Trading
// ---------------------------------------------------------------------------

export interface TradeProposalInput {
  targetId: string;
  offerCash: number;
  offerTiles: number[];
  offerJailCards?: number;
  requestCash: number;
  requestTiles: number[];
  requestJailCards?: number;
}

function groupHasAnyHouses(state: GameState, tileId: number): boolean {
  const prop = getPropertyAt(tileId);
  if (!prop || prop.kind !== 'street' || !prop.groupId) return false;
  return getPropertiesInGroup(prop.groupId).some((p) => (state.properties[p.tileId]?.houses ?? 0) > 0);
}

function validateTradeSides(
  state: GameState,
  proposer: Player,
  target: Player,
  offerCash: number,
  offerTiles: number[],
  offerJailCards: number,
  requestCash: number,
  requestTiles: number[],
  requestJailCards: number,
): void {
  if (!Number.isInteger(offerCash) || offerCash < 0 || !Number.isInteger(requestCash) || requestCash < 0) {
    throw new Error('Nominal uang trade tidak valid');
  }
  if (!Number.isInteger(offerJailCards) || offerJailCards < 0 || !Number.isInteger(requestJailCards) || requestJailCards < 0) {
    throw new Error('Jumlah Kartu Bebas tidak valid');
  }
  if (proposer.money < offerCash) {
    throw new Error('Uangmu tidak cukup untuk tawaran trade ini');
  }
  if (target.money < requestCash) {
    throw new Error('Uang target tidak cukup untuk permintaan trade ini');
  }
  if (proposer.jailFreeCards < offerJailCards) {
    throw new Error('Kartu Bebas Penjara milikmu tidak cukup');
  }
  if (target.jailFreeCards < requestJailCards) {
    throw new Error('Kartu Bebas Penjara target tidak cukup');
  }
  if (
    offerCash === 0 &&
    offerTiles.length === 0 &&
    offerJailCards === 0 &&
    requestCash === 0 &&
    requestTiles.length === 0 &&
    requestJailCards === 0
  ) {
    throw new Error('Tawaran trade tidak boleh kosong');
  }
  for (const tileId of offerTiles) {
    const ps = state.properties[tileId];
    if (!ps || ps.ownerId !== proposer.id) {
      throw new Error(`Properti #${tileId} bukan milikmu`);
    }
    if (groupHasAnyHouses(state, tileId)) {
      throw new Error(`Jual semua rumah di grup #${tileId} sebelum menukar properti!`);
    }
  }
  for (const tileId of requestTiles) {
    const ps = state.properties[tileId];
    if (!ps || ps.ownerId !== target.id) {
      throw new Error(`Properti #${tileId} bukan milik target`);
    }
    if (groupHasAnyHouses(state, tileId)) {
      throw new Error(`Properti #${tileId} masih punya rumah di grup warnanya!`);
    }
  }
}

/** Proposes a negotiated trade between the active player and a rival during TURN_BEGIN. */
export function proposeTrade(
  inputState: GameState,
  proposerId: string,
  input: TradeProposalInput,
  nowMs = Date.now(),
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TURN_BEGIN') {
    throw new Error(`Trade hanya bisa diajukan di awal giliran (current: ${state.phase})`);
  }
  if (state.pendingTrade) {
    throw new Error('Masih ada tawaran trade yang menunggu jawaban');
  }
  const active = getActivePlayer(state);
  if (active.id !== proposerId) {
    throw new Error('Hanya pemain yang sedang giliran dapat mengajukan trade');
  }
  if (active.bankrupt) {
    throw new Error('Pemain bangkrut tidak dapat berdagang');
  }
  if (input.targetId === proposerId) {
    throw new Error('Tidak bisa berdagang dengan diri sendiri');
  }
  const target = getPlayerById(state, input.targetId);
  if (target.bankrupt) {
    throw new Error('Tidak bisa berdagang dengan pemain yang sudah bangkrut');
  }

  const offerTiles = Array.from(new Set(input.offerTiles));
  const requestTiles = Array.from(new Set(input.requestTiles));
  const offerJailCards = input.offerJailCards ?? 0;
  const requestJailCards = input.requestJailCards ?? 0;

  validateTradeSides(
    state,
    active,
    target,
    input.offerCash,
    offerTiles,
    offerJailCards,
    input.requestCash,
    requestTiles,
    requestJailCards,
  );

  const trade: PendingTradeOffer = {
    id: `trade_${state.matchSeed}_${state.eventSeq + 1}`,
    proposerId: active.id,
    targetId: target.id,
    offerCash: input.offerCash,
    offerTiles,
    offerJailCards,
    requestCash: input.requestCash,
    requestTiles,
    requestJailCards,
    createdAt: nowMs,
    expiresAt: nowMs + 22_000,
  };

  const events: GameEvent[] = [];
  state.pendingTrade = trade;
  state.phase = 'TRADE_OFFER';
  events.push({
    type: 'TradeProposed',
    seq: nextSeq(state),
    trade: { ...trade, offerTiles: [...trade.offerTiles], requestTiles: [...trade.requestTiles] },
  });

  state.stateVersion += 1;
  return { state, events };
}

/** Responds to a pending trade offer (target accepts/declines, or proposer cancels). */
export function respondTrade(
  inputState: GameState,
  responderId: string,
  accept: boolean,
): StepResult {
  const state = cloneState(inputState);
  if (state.phase !== 'TRADE_OFFER' || !state.pendingTrade) {
    throw new Error('Tidak ada tawaran trade yang aktif');
  }
  const trade = state.pendingTrade;
  const isTarget = responderId === trade.targetId;
  const isProposerCancel = responderId === trade.proposerId && !accept;
  if (!isTarget && !isProposerCancel) {
    throw new Error('Hanya pihak penerima tawaran yang dapat menyetujui trade ini');
  }

  const proposer = getPlayerById(state, trade.proposerId);
  const target = getPlayerById(state, trade.targetId);
  const events: GameEvent[] = [];

  let acceptedFinal = false;
  if (accept && !proposer.bankrupt && !target.bankrupt) {
    // Re-validate integrity at commit time
    validateTradeSides(
      state,
      proposer,
      target,
      trade.offerCash,
      trade.offerTiles,
      trade.offerJailCards,
      trade.requestCash,
      trade.requestTiles,
      trade.requestJailCards,
    );

    const netToTarget = trade.offerCash - trade.requestCash;
    if (netToTarget !== 0) {
      proposer.money -= netToTarget;
      target.money += netToTarget;
      events.push({
        type: 'MoneyChanged',
        seq: nextSeq(state),
        playerId: proposer.id,
        delta: -netToTarget,
        balance: proposer.money,
        reason: 'trade',
        targetPlayerId: target.id,
      });
      events.push({
        type: 'MoneyChanged',
        seq: nextSeq(state),
        playerId: target.id,
        delta: netToTarget,
        balance: target.money,
        reason: 'trade',
        targetPlayerId: proposer.id,
      });
    }

    for (const tileId of trade.offerTiles) {
      state.properties[tileId].ownerId = target.id;
    }
    for (const tileId of trade.requestTiles) {
      state.properties[tileId].ownerId = proposer.id;
    }
    if (trade.offerJailCards > 0) {
      proposer.jailFreeCards -= trade.offerJailCards;
      target.jailFreeCards += trade.offerJailCards;
    }
    if (trade.requestJailCards > 0) {
      target.jailFreeCards -= trade.requestJailCards;
      proposer.jailFreeCards += trade.requestJailCards;
    }
    acceptedFinal = true;

    const seenGroups = new Set<string>();
    for (const tileId of trade.offerTiles) {
      checkGroupMonopolyCompletion(state, target.id, tileId, events, seenGroups);
    }
    for (const tileId of trade.requestTiles) {
      checkGroupMonopolyCompletion(state, proposer.id, tileId, events, seenGroups);
    }
  }

  events.push({
    type: 'TradeResolved',
    seq: nextSeq(state),
    tradeId: trade.id,
    proposerId: proposer.id,
    targetId: target.id,
    accepted: acceptedFinal,
    offerCash: trade.offerCash,
    offerTiles: [...trade.offerTiles],
    offerJailCards: trade.offerJailCards,
    requestCash: trade.requestCash,
    requestTiles: [...trade.requestTiles],
    requestJailCards: trade.requestJailCards,
  });

  state.pendingTrade = null;
  state.phase = 'TURN_BEGIN';
  state.stateVersion += 1;
  return { state, events };
}

// ---------------------------------------------------------------------------
// Turn advancement
// ---------------------------------------------------------------------------

export function nextTurn(inputState: GameState, turnDeadlineAt: number | null = null): StepResult {
  const state = cloneState(inputState);
  if (state.phase === 'GAME_OVER') {
    return { state, events: [] };
  }
  if (state.phase !== 'EXTRA_ROLL' && state.phase !== 'TURN_END') {
    throw new Error(`Cannot advance turn from phase ${state.phase}`);
  }

  const events: GameEvent[] = [];
  const prevPlayer = getActivePlayer(state);

  if (prevPlayer.extraRollsPending > 0 && !prevPlayer.bankrupt) {
    prevPlayer.extraRollsPending -= 1;
    state.phase = 'TURN_BEGIN';
    state.turnDeadlineAt = turnDeadlineAt;
    state.stateVersion += 1;
    events.push({
      type: 'TurnStarted',
      seq: nextSeq(state),
      playerId: prevPlayer.id,
      turnNumber: state.turnNumber,
    });
    return { state, events };
  }

  prevPlayer.consecutiveDoubles = 0;
  prevPlayer.activeDoubleMoney = false;

  // Turn limit: game over, richest net worth wins
  if (state.turnNumber >= state.turnLimit) {
    const richest = [...state.players].sort(
      (a, b) => computeNetWorth(state, b) - computeNetWorth(state, a),
    )[0];
    state.winnerId = richest.id;
    state.podium = computePodium(state);
    state.phase = 'GAME_OVER';
    state.activeAuction = null;
    state.activeChallenge = null;
    state.pendingRoll = null;
    state.stateVersion += 1;
    events.push({
      type: 'GameWon',
      seq: nextSeq(state),
      winnerId: richest.id,
      reason: 'turn_limit',
      podium: state.podium,
    });
    return { state, events };
  }

  let attempts = 0;
  let nextIdx = state.currentTurnIndex;
  while (attempts < state.turnOrder.length) {
    nextIdx = (nextIdx + 1) % state.turnOrder.length;
    const candidate = getPlayerById(state, state.turnOrder[nextIdx]);
    if (candidate.bankrupt) {
      attempts++;
      continue;
    }
    if (candidate.skipTurns > 0) {
      candidate.skipTurns -= 1;
      events.push({
        type: 'TurnSkipped',
        seq: nextSeq(state),
        playerId: candidate.id,
        reason: 'Penalty: skip 1 turn',
      });
      attempts++;
      continue;
    }
    break;
  }

  state.currentTurnIndex = nextIdx;
  state.turnNumber += 1;
  state.phase = 'TURN_BEGIN';
  state.turnDeadlineAt = turnDeadlineAt;

  // Dynamic city/vault market waves starting turn 8 and cycling every 8 turns
  const MARKET_WAVES: MarketEventId[] =
    state.rulePreset === 'zama_vault'
      ? ['fhe_epoch_boom', 'vickrey_surge', 'zk_tax_shield', 'kms_relay_rush']
      : ['festival', 'builder_boom', 'tax_holiday', 'rush_hour'];
  if (state.turnNumber >= 8 && state.turnNumber % 8 === 0) {
    const prevMarketId = state.marketEvent?.id ?? 'normal';
    const candidates = MARKET_WAVES.filter((m) => m !== prevMarketId);
    const mRng = deriveRng(state.matchSeed, state.turnNumber, 'market_wave');
    const nextMarket = mRng.pick(candidates);
    state.marketEvent = { id: nextMarket, turnsRemaining: 4 };
    events.push({
      type: 'MarketEventChanged',
      seq: nextSeq(state),
      eventId: nextMarket,
      turnsRemaining: 4,
    });
  } else if (state.marketEvent && state.marketEvent.id !== 'normal') {
    const nextRemaining = state.marketEvent.turnsRemaining - 1;
    if (nextRemaining <= 0) {
      state.marketEvent = { id: 'normal', turnsRemaining: 0 };
      events.push({
        type: 'MarketEventChanged',
        seq: nextSeq(state),
        eventId: 'normal',
        turnsRemaining: 0,
      });
    } else {
      state.marketEvent = { id: state.marketEvent.id, turnsRemaining: nextRemaining };
    }
  }

  state.stateVersion += 1;

  const nextPlayer = getActivePlayer(state);
  events.push({
    type: 'TurnChanged',
    seq: nextSeq(state),
    previousPlayerId: prevPlayer.id,
    nextPlayerId: nextPlayer.id,
    turnNumber: state.turnNumber,
  });
  events.push({
    type: 'TurnStarted',
    seq: nextSeq(state),
    playerId: nextPlayer.id,
    turnNumber: state.turnNumber,
  });

  return { state, events };
}

/** True when the tile is one of the minigame arena tiles. */
export function isChallengeTile(tileId: number): boolean {
  return CHALLENGE_TILES.includes(tileId);
}

/** Exposed for simulation + tests: count of tiles with properties. */
export function countBuyableProperties(): number {
  return PROPERTIES.length;
}
