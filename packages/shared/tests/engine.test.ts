import { describe, expect, it } from 'vitest';
import {
  ARCHETYPE_REGISTRY,
  AUCTION_MIN_STEP,
  BOARD_LAYOUT,
  CHALLENGE_TILES,
  JAIL_FINE,
  JAIL_TILE,
  MONOPOLY_CARDS,
  PROPERTIES,
  QUIZ_BANK,
  RAIL_TILES,
  SALARY_AMOUNT,
  START_MONEY,
  START_TILE,
  TILES,
  applyChallengeResult,
  applyItem,
  auctionBid,
  auctionPass,
  buildGroupHouse,
  buildHouse,
  buyShopItem,
  chooseBotGoldenDiceIndex,
  chooseDice,
  computeMove,
  computeNetWorth,
  computePodium,
  computeRent,
  createInitialGameState,
  decideBotBuyProperty,
  decideBotPreRollItemIndex,
  decideBotProposeTrade,
  decideBotTradeResponse,
  getEffectiveHouseCost,
  getEffectiveSalaryAmount,
  getEffectiveTaxAmount,
  getItemDirectCost,
  getPlayerShopCost,
  getPropertyAt,
  getTileGridCoord,
  isEliteGroup,
  mortgageProperty,
  nextTurn,
  payJailFine,
  previewDiceLanding,
  proposeTrade,
  recordChallengeSubmission,
  redactChallengeForClient,
  redactGameStateForClient,
  resolveTile,
  respondBuy,
  respondTrade,
  rollDice,
  sanitizeUsernameOrFallback,
  selectDuelOpponent,
  sellHouse,
  simulateBotChallengeSubmission,
  startGame,
  unmortgageProperty,
  useJailCard,
  validateBoardLayout,
  validateChallengeSubmission,
  validateUsername,
  type GameState,
} from '../src/index.js';
import { SeededRng } from '../src/rng.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTestPlayers(count = 2) {
  const pawns = ['panda', 'kodok', 'bebek', 'dino', 'kucing', 'jamur'] as const;
  const colors = ['pink', 'kuning', 'mint', 'biru', 'oranye', 'ungu'] as const;
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Pemain ${i + 1}`,
    pawn: pawns[i],
    color: colors[i],
    isBot: false,
  }));
}

function makeState(count = 2): GameState {
  return createInitialGameState({
    matchSeed: 424242,
    board: BOARD_LAYOUT,
    players: makeTestPlayers(count),
  });
}

function startedState(count = 2): GameState {
  return startGame(makeState(count)).state;
}

function active(state: GameState) {
  return state.players.find((p) => p.id === state.turnOrder[state.currentTurnIndex])!;
}

/** Rolls with a forced pair and resolves the landed tile. */
function rollAndResolve(state: GameState, playerId: string, pair: [number, number]) {
  const rolled = rollDice(state, playerId, pair);
  return resolveTile(rolled.state, TILES);
}

function makeWinningSubmission(state: GameState, playerId: string) {
  const ch = state.activeChallenge!;
  const sim = ARCHETYPE_REGISTRY[ch.archetype].simulateBot(
    ch.params,
    'juara',
    new SeededRng(12345),
  );
  if (ch.archetype === 'tap_timing') {
    sim.needlePos = Number(ch.params.zoneCenter);
    sim.reactionMs = 500;
  } else if (
    ch.archetype === 'quick_quiz' ||
    ch.archetype === 'shadow_match' ||
    ch.archetype === 'quick_math' ||
    ch.archetype === 'stroop_color' ||
    ch.archetype === 'color_count' ||
    ch.archetype === 'odd_one_out' ||
    ch.archetype === 'pattern_next' ||
    ch.archetype === 'math_compare'
  ) {
    if (ch.archetype === 'quick_quiz') {
      const q = QUIZ_BANK.find((x) => x.id === Number(ch.params.questionId))!;
      sim.answerIndex = q.correctIndex;
    } else {
      sim.answerIndex = Number(ch.params.correctIndex);
    }
    sim.reactionMs = 600;
  } else if (ch.archetype === 'pair_flip') {
    const pairCount = Number(ch.params.pairCount ?? 3);
    sim.sequenceIndices = Array.from({ length: pairCount * 2 }, (_, i) => i);
    sim.extra = { pairsMatched: pairCount };
    sim.reactionMs = 2400;
  } else if (ch.archetype === 'number_order') {
    sim.sequenceIndices = [...((ch.params.expectedIndices as number[]) ?? [0, 1, 2, 3, 4])];
    sim.reactionMs = 1500;
  } else if (ch.archetype === 'memory_doodle') {
    sim.sequenceIndices = [...(ch.params.sequence as number[])];
    sim.reactionMs = 1500;
  } else if (ch.archetype === 'spam_tap') {
    const target = Number(ch.params.targetTaps);
    sim.tapTimestamps = Array.from({ length: target + 2 }, (_, i) => 100 + i * 120);
  } else if (ch.archetype === 'swipe_dodge') {
    sim.hitsTaken = 0;
  } else if (ch.archetype === 'word_scramble') {
    sim.answerText = String(ch.params.word);
    sim.reactionMs = 900;
  } else if (ch.archetype === 'trace_line') {
    sim.pathAccuracy = 0.95;
    sim.extra = { pointsCount: 20 };
    sim.reactionMs = 1000;
  } else if (ch.archetype === 'quick_duel') {
    sim.reactionMs = 180;
  } else if (ch.archetype === 'target_sum') {
    sim.sequenceIndices = [...((ch.params.validPair as number[]) ?? [0, 1])];
    sim.reactionMs = 700;
  } else if (ch.archetype === 'arrow_blitz') {
    sim.sequenceIndices = [...((ch.params.sequence as number[]) ?? [0, 1, 2, 3])];
    sim.reactionMs = 750;
  } else if (ch.archetype === 'boss_doodle') {
    const math = ch.params.math as { correctIndex: number };
    const timing = ch.params.timing as { zoneCenter: number };
    sim.extra = { mathIndex: math.correctIndex, needlePos: timing.zoneCenter };
    sim.tapTimestamps = Array.from({ length: 10 }, (_, i) => 100 + i * 120);
    sim.reactionMs = 500;
  }

  return {
    playerId,
    claimedSuccess: true,
    score: 100,
    inputLog: {
      startedAt: 0,
      completedAt: Math.max(600, sim.reactionMs ?? 600),
      reactionMs: sim.reactionMs ?? 600,
      tapTimestamps: sim.tapTimestamps,
      answerIndex: sim.answerIndex,
      answerText: sim.answerText,
      sequenceIndices: sim.sequenceIndices,
      pathAccuracy: sim.pathAccuracy,
      hitsTaken: sim.hitsTaken,
      needlePos: sim.needlePos,
      extra: sim.extra,
    },
  };
}

function makeFailingSubmission(playerId: string) {
  return {
    playerId,
    claimedSuccess: false,
    score: 0,
    inputLog: {
      startedAt: 0,
      completedAt: 1500,
      reactionMs: 1500,
      answerIndex: 9,
      answerText: 'XXX',
      sequenceIndices: [9, 9],
      pathAccuracy: 0.1,
      hitsTaken: 9,
      needlePos: 0.01,
      tapTimestamps: [100],
      extra: { pointsCount: 1, mathIndex: 9, needlePos: 0.01 },
    },
  };
}

// ---------------------------------------------------------------------------
// Board & tiles
// ---------------------------------------------------------------------------

describe('Board & tiles invariants', () => {
  it('validates board layout (no ladders/snakes in DodMono)', () => {
    const res = validateBoardLayout(BOARD_LAYOUT);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
    expect(BOARD_LAYOUT.ladders).toHaveLength(0);
    expect(BOARD_LAYOUT.snakes).toHaveLength(0);
  });

  it('computes classic Monopoly perimeter coordinates correctly across all 4 sides and corners', () => {
    expect(getTileGridCoord(1)).toMatchObject({ row: 0, col: 10, side: 'corner', isCorner: true });
    expect(getTileGridCoord(2)).toMatchObject({ row: 0, col: 9, side: 'bottom', isCorner: false });
    expect(getTileGridCoord(11)).toMatchObject({ row: 0, col: 0, side: 'corner', isCorner: true });
    expect(getTileGridCoord(12)).toMatchObject({ row: 1, col: 0, side: 'left', isCorner: false });
    expect(getTileGridCoord(21)).toMatchObject({ row: 10, col: 0, side: 'corner', isCorner: true });
    expect(getTileGridCoord(22)).toMatchObject({ row: 10, col: 1, side: 'top', isCorner: false });
    expect(getTileGridCoord(31)).toMatchObject({ row: 10, col: 10, side: 'corner', isCorner: true });
    expect(getTileGridCoord(40)).toMatchObject({ row: 1, col: 10, side: 'right', isCorner: false });
  });

  it('has 40 tiles with a complete classic Monopoly kind layout', () => {
    expect(TILES).toHaveLength(40);
    expect(QUIZ_BANK.length).toBeGreaterThanOrEqual(120);

    const byKind = new Map<string, number>();
    for (const tile of TILES) byKind.set(tile.kind, (byKind.get(tile.kind) ?? 0) + 1);

    expect(byKind.get('start')).toBe(1);
    expect(byKind.get('jail')).toBe(1);
    expect(byKind.get('free_parking')).toBe(1);
    expect(byKind.get('goto_jail')).toBe(1);
    expect(byKind.get('street')).toBe(18);
    expect(byKind.get('rail')).toBe(4);
    expect(byKind.get('utility')).toBe(2);
    expect(byKind.get('chance')).toBe(3);
    expect(byKind.get('chest')).toBe(3);
    expect(byKind.get('tax')).toBe(2);
    expect(byKind.get('challenge')).toBe(4);
    expect(byKind.get('scenic') ?? 0).toBe(0);

    // Corners
    expect(TILES[0].kind).toBe('start');
    expect(TILES[10].kind).toBe('jail');
    expect(TILES[20].kind).toBe('free_parking');
    expect(TILES[30].kind).toBe('goto_jail');

    // Every property tile carries a propertyId mapped into PROPERTIES
    for (const tile of TILES) {
      if (tile.kind === 'street' || tile.kind === 'rail' || tile.kind === 'utility') {
        expect(tile.propertyId).toBeTruthy();
        expect(
          PROPERTIES.some((p) => p.propertyId === tile.propertyId && p.tileId === tile.id),
        ).toBe(true);
      }
    }

    // Challenge tiles keep minigame data
    for (const tileId of CHALLENGE_TILES) {
      const tile = TILES[tileId - 1];
      expect(tile.kind).toBe('challenge');
      expect(tile.difficulty).toBeGreaterThanOrEqual(1);
      expect(tile.reward?.money).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------

describe('Movement & wrap rules', () => {
  it('moves forward and wraps around past tile 40 back to 1', () => {
    expect(computeMove(1, 5)).toMatchObject({ from: 1, to: 6, bounced: false });
    expect(computeMove(38, 3)).toMatchObject({ from: 38, to: 1, passedStart: true });
    expect(computeMove(40, 2)).toMatchObject({ from: 40, to: 2, passedStart: true });
  });

  it('moves backward for negative card steps without passing START', () => {
    expect(computeMove(5, -3)).toMatchObject({ from: 5, to: 2 });
    expect(computeMove(2, -4).to).toBe(38);
  });

  it('previews landings with turbo and frog-hop perks', () => {
    expect(previewDiceLanding(BOARD_LAYOUT, 10, 5).to).toBe(15);
    expect(previewDiceLanding(BOARD_LAYOUT, 10, 5, true).to).toBe(17);
    expect(previewDiceLanding(BOARD_LAYOUT, 10, 5, false, 'kodok').steps).toBe(6);
    expect(previewDiceLanding(BOARD_LAYOUT, 10, 8, false, 'kodok').steps).toBe(8);
  });
});

// ---------------------------------------------------------------------------
// Money & salary
// ---------------------------------------------------------------------------

describe('Money & salary', () => {
  it('starts every player with Rp15.000 and no properties', () => {
    const state = makeState(3);
    for (const p of state.players) {
      expect(p.money).toBe(START_MONEY);
      expect(p.bankrupt).toBe(false);
      expect(p.jailTurns).toBe(0);
    }
    expect(Object.keys(state.properties)).toHaveLength(0);
  });

  it('grants salary when passing or landing on START', () => {
    let state = startedState(2);
    active(state).position = 38;
    state = rollAndResolve(state, active(state).id, [2, 1]).state; // 38 -> 1 (START)
    expect(active(state).position).toBe(START_TILE);
    expect(active(state).money).toBe(START_MONEY + SALARY_AMOUNT);
  });

  it('gives the kucing perk extra salary', () => {
    let state = startedState(2);
    state.players[0].pawn = 'kucing';
    active(state).position = 39;
    state = rollAndResolve(state, active(state).id, [1, 1]).state; // 39 -> 1 (doubles)
    expect(active(state).money).toBe(START_MONEY + SALARY_AMOUNT + 300);
  });
});

// ---------------------------------------------------------------------------
// Property purchase & auction
// ---------------------------------------------------------------------------

describe('Property purchase & auction', () => {
  it('offers unowned properties and completes a direct buy', () => {
    let state = startedState(2);
    active(state).position = 40;
    let res = rollAndResolve(state, active(state).id, [1, 1]); // 40 -> 2 (Bali, 600)
    expect(res.state.phase).toBe('BUY_DECISION');

    res = respondBuy(res.state, active(res.state).id, 2, true);
    expect(res.state.phase).toBe('TURN_END');
    expect(res.state.properties[2].ownerId).toBe(active(res.state).id);
    expect(active(res.state).money).toBe(START_MONEY + SALARY_AMOUNT - 600);
    expect(res.events.some((e) => e.type === 'PropertyBought')).toBe(true);
  });

  it('rejects buys the player cannot afford', () => {
    let state = startedState(2);
    active(state).position = 36;
    active(state).money = 2000;
    const res = rollAndResolve(state, active(state).id, [1, 1]); // 36 -> 38 (Tokyo, 3200)
    expect(res.state.phase).toBe('BUY_DECISION');
    expect(() => respondBuy(res.state, active(res.state).id, 38, true)).toThrow();
  });

  it('starts an auction when the landing player declines', () => {
    let state = startedState(3);
    active(state).position = 40;
    let res = rollAndResolve(state, active(state).id, [1, 1]);
    expect(res.state.phase).toBe('BUY_DECISION');

    res = respondBuy(res.state, active(res.state).id, 2, false);
    expect(res.state.phase).toBe('AUCTION');
    expect(res.state.activeAuction).not.toBeNull();
    expect(res.state.activeAuction!.tileId).toBe(2);
    expect(res.events.some((e) => e.type === 'AuctionStarted')).toBe(true);
  });

  it('runs a full auction to completion', () => {
    let state = startedState(3);
    state.players.forEach((p) => (p.money = 10000));
    active(state).position = 40;
    let res = rollAndResolve(state, active(state).id, [1, 1]);
    res = respondBuy(res.state, active(res.state).id, 2, false);

    const firstBidderId = res.state.activeAuction!.nextActorId;
    res = auctionBid(res.state, firstBidderId, 700);
    expect(res.events.some((e) => e.type === 'AuctionBid')).toBe(true);

    let guard = 0;
    while (res.state.phase === 'AUCTION' && guard < 10) {
      guard += 1;
      res = auctionPass(res.state, res.state.activeAuction!.nextActorId);
    }
    expect(res.state.phase).toBe('TURN_END');
    expect(res.state.activeAuction).toBeNull();
    expect(res.events.some((e) => e.type === 'AuctionWon')).toBe(true);

    const winnerId = res.state.properties[2].ownerId;
    const winner = res.state.players.find((p) => p.id === winnerId)!;
    expect(winner.money).toBe(10000 - 700);
  });

  it('ends with no sale when every player passes', () => {
    let state = startedState(2);
    active(state).position = 40;
    let res = rollAndResolve(state, active(state).id, [1, 1]);
    res = respondBuy(res.state, active(res.state).id, 2, false);

    let guard = 0;
    while (res.state.phase === 'AUCTION' && guard < 10) {
      guard += 1;
      res = auctionPass(res.state, res.state.activeAuction!.nextActorId);
    }
    expect(res.state.phase).toBe('TURN_END');
    expect(res.state.activeAuction).toBeNull();
    expect(res.state.properties[2]).toBeUndefined();
  });

  it('rejects bids below the minimum step', () => {
    let state = startedState(2);
    active(state).position = 40;
    let res = rollAndResolve(state, active(state).id, [1, 1]);
    res = respondBuy(res.state, active(res.state).id, 2, false);
    expect(() =>
      auctionBid(res.state, res.state.activeAuction!.nextActorId, AUCTION_MIN_STEP - 50),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Rent
// ---------------------------------------------------------------------------

describe('Rent', () => {
  /** p1 stands on tile 2 and rolls [1,1] -> lands tile 4 (both g1 streets). */
  function setupRentState(): { state: GameState; ownerId: string } {
    const state = startedState(2);
    active(state).position = 2;
    return { state, ownerId: state.players[1].id };
  }

  it('charges doubled base rent on an owned full color group', () => {
    const { state: initial, ownerId } = setupRentState();
    for (const t of [2, 4]) {
      initial.properties[t] = { ownerId, houses: 0, mortgaged: false };
    }

    const res = rollAndResolve(initial, active(initial).id, [1, 1]);
    expect(active(res.state).money).toBe(START_MONEY - 400); // 200 base x2
    expect(res.state.players.find((p) => p.id === ownerId)!.money).toBe(START_MONEY + 400);
  });

  it('charges house-tier rent', () => {
    const { state: initial, ownerId } = setupRentState();
    initial.properties[2] = { ownerId, houses: 0, mortgaged: false };
    initial.properties[4] = { ownerId, houses: 1, mortgaged: false };

    const res = rollAndResolve(initial, active(initial).id, [1, 1]);
    expect(active(res.state).money).toBe(START_MONEY - 1000); // g1 tier 1
  });

  it('pays no rent on mortgaged properties', () => {
    const { state: initial, ownerId } = setupRentState();
    initial.properties[4] = { ownerId, houses: 0, mortgaged: true };

    const res = rollAndResolve(initial, active(initial).id, [1, 1]);
    expect(active(res.state).money).toBe(START_MONEY);
  });

  it('scales rail rent with the number of rails owned', () => {
    const state = startedState(2);
    const ownerId = state.players[1].id;
    state.properties[6] = { ownerId, houses: 0, mortgaged: false };
    state.properties[16] = { ownerId, houses: 0, mortgaged: false };
    active(state).position = 14;

    const res = rollAndResolve(state, active(state).id, [1, 1]); // land tile 16
    expect(active(res.state).money).toBe(START_MONEY - 5000); // 2 rails
  });

  it('multiplies utility rent by the dice total', () => {
    const state = startedState(2);
    const ownerId = state.players[1].id;
    state.properties[13] = { ownerId, houses: 0, mortgaged: false };
    active(state).position = 8;

    const res = rollAndResolve(state, active(state).id, [2, 3]); // land tile 13, total 5
    expect(active(res.state).money).toBe(START_MONEY - 200); // 40 x 5
  });

  it('insurance (shield) cancels one rent payment', () => {
    const { state: initial, ownerId } = setupRentState();
    initial.properties[4] = { ownerId, houses: 0, mortgaged: false };
    active(initial).shields = 1;

    const res = rollAndResolve(initial, active(initial).id, [1, 1]);
    expect(active(res.state).money).toBe(START_MONEY);
    expect(active(res.state).shields).toBe(0);
    const rentEvent = res.events.find((e) => e.type === 'RentPaid');
    expect(rentEvent).toBeTruthy();
    expect(
      rentEvent && 'blockedByInsurance' in rentEvent ? rentEvent.blockedByInsurance : false,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Building & mortgage
// ---------------------------------------------------------------------------

describe('Building & mortgage', () => {
  function ownFullGroup(state: GameState, playerId: string): void {
    for (const t of [2, 4]) {
      state.properties[t] = { ownerId: playerId, houses: 0, mortgaged: false };
    }
  }

  it('requires a full color group and even building', () => {
    const state = startedState(2);
    const meId = state.players[0].id;
    ownFullGroup(state, meId);

    // Broken group -> cannot build
    state.properties[4].ownerId = 'p2';
    expect(() => buildHouse(state, meId, 2)).toThrow();
    state.properties[4].ownerId = meId;

    const res = buildHouse(state, meId, 2);
    expect(res.state.properties[2].houses).toBe(1);
    expect(res.state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY - 500);

    // Uneven build blocked
    expect(() => buildHouse(res.state, meId, 2)).toThrow();
    expect(buildHouse(res.state, meId, 4).state.properties[4].houses).toBe(1);
  });

  it('sells houses for half price evenly', () => {
    const state = startedState(2);
    const meId = state.players[0].id;
    ownFullGroup(state, meId);
    for (const t of [2, 4]) state.properties[t].houses = 2;

    const res = sellHouse(state, meId, 2);
    expect(res.state.properties[2].houses).toBe(1);
    expect(res.state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY + 250);

    // Uneven sell blocked: tile 2 (1 house) is below the group max (2)
    expect(() => sellHouse(res.state, meId, 2)).toThrow();
    // But a tile at the group max can be sold
    expect(sellHouse(res.state, meId, 4).state.properties[4].houses).toBe(1);
  });

  it('mortgages and unmortgages with 10% interest', () => {
    const state = startedState(2);
    const meId = state.players[0].id;
    state.properties[2] = { ownerId: meId, houses: 0, mortgaged: false };

    const mortgaged = mortgageProperty(state, meId, 2);
    expect(mortgaged.state.properties[2].mortgaged).toBe(true);
    expect(mortgaged.state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY + 300);

    const restored = unmortgageProperty(mortgaged.state, meId, 2);
    expect(restored.state.properties[2].mortgaged).toBe(false);
    expect(restored.state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY + 300 - 330);
  });
});

// ---------------------------------------------------------------------------
// Jail
// ---------------------------------------------------------------------------

describe('Jail rules', () => {
  it('sends the player to jail on GO_TO_JAIL tile', () => {
    let state = startedState(2);
    active(state).position = 29;
    state = rollAndResolve(state, active(state).id, [1, 1]).state; // 29 -> 31
    expect(active(state).position).toBe(JAIL_TILE);
    expect(active(state).jailTurns).toBe(3);
    expect(active(state).money).toBe(START_MONEY);
  });

  it('releases on doubles and stays otherwise', () => {
    let state = startedState(2);
    active(state).jailTurns = 2;
    active(state).position = JAIL_TILE;

    // Failed roll: no movement, jail counter ticks down
    let res = rollDice(state, active(state).id, [2, 1]);
    expect(active(res.state).jailTurns).toBe(1);
    expect(active(res.state).position).toBe(JAIL_TILE);
    expect(res.state.phase).toBe('TURN_END');

    // White-box: reset the phase and try again with doubles
    res.state.phase = 'TURN_BEGIN';
    res = rollDice(res.state, active(res.state).id, [4, 4]);
    expect(active(res.state).jailTurns).toBe(0);
    expect(active(res.state).position).not.toBe(JAIL_TILE);
  });

  it('pays the fine into the parking pot and releases', () => {
    const state = startedState(2);
    active(state).jailTurns = 2;
    const res = payJailFine(state, active(state).id);
    expect(active(res.state).jailTurns).toBe(0);
    expect(active(res.state).money).toBe(START_MONEY - JAIL_FINE);
    expect(res.state.parkingPot).toBe(JAIL_FINE);
    expect(res.events.some((e) => e.type === 'ReleasedFromJail')).toBe(true);
  });

  it('uses a Get Out of Jail card', () => {
    const state = startedState(2);
    active(state).jailTurns = 2;
    active(state).jailFreeCards = 1;
    const res = useJailCard(state, active(state).id);
    expect(active(res.state).jailTurns).toBe(0);
    expect(active(res.state).jailFreeCards).toBe(0);
  });

  it('forces the fine after the third failed attempt', () => {
    let state = startedState(2);
    active(state).jailTurns = 1;
    state = rollDice(state, active(state).id, [1, 2]).state;
    expect(active(state).jailTurns).toBe(0);
    expect(active(state).money).toBe(START_MONEY - JAIL_FINE);
    expect(state.parkingPot).toBe(JAIL_FINE);
  });

  it('sends triple-doubles to jail without moving', () => {
    let state = startedState(2);
    active(state).position = 10;

    // Doubles #1
    let res = rollDice(state, active(state).id, [2, 2]);
    expect(res.events.some((e) => e.type === 'ExtraRollGranted')).toBe(true);
    // White-box: skip tile resolution, then consume the extra roll
    res.state.phase = 'TURN_END';
    state = nextTurn(res.state).state;

    // Doubles #2
    res = rollDice(state, active(state).id, [3, 3]);
    expect(res.events.some((e) => e.type === 'ExtraRollGranted')).toBe(true);
    res.state.phase = 'TURN_END';
    state = nextTurn(res.state).state;

    // Doubles #3 -> straight to jail
    res = rollDice(state, active(state).id, [5, 5]);
    expect(res.events.some((e) => e.type === 'WentToJail')).toBe(true);
    expect(active(res.state).position).toBe(JAIL_TILE);
    expect(active(res.state).jailTurns).toBe(3);
    expect(active(res.state).extraRollsPending).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Cards, tax & parking pot
// ---------------------------------------------------------------------------

describe('Cards, tax & free parking', () => {
  it('charges tax into the parking pot', () => {
    let state = startedState(2);
    active(state).position = 3;
    state = rollAndResolve(state, active(state).id, [1, 1]).state; // 3 -> 5 (pajak 1000)
    expect(active(state).money).toBe(START_MONEY - 1000);
    expect(state.parkingPot).toBe(1000);
  });

  it('awards the whole parking pot on free parking', () => {
    let state = startedState(2);
    state.parkingPot = 2500;
    active(state).position = 19;
    state = rollAndResolve(state, active(state).id, [1, 1]).state; // 19 -> 21
    expect(active(state).money).toBe(START_MONEY + 2500);
    expect(state.parkingPot).toBe(0);
  });

  it('draws a chance card and resolves its effects', () => {
    let state = startedState(2);
    active(state).position = 6;
    const res = rollAndResolve(state, active(state).id, [1, 2]); // 6 -> 9 (chance)
    expect(res.events.some((e) => e.type === 'CardDrawn' && e.deck === 'chance')).toBe(true);
    // Cards may chain into a purchase decision, both endings are valid
    expect(['TURN_END', 'BUY_DECISION']).toContain(res.state.phase);
  });

  it('draws a chest card and resolves its effects', () => {
    let state = startedState(2);
    active(state).position = 1;
    const res = rollAndResolve(state, active(state).id, [1, 1]); // 1 -> 3 (chest)
    expect(res.events.some((e) => e.type === 'CardDrawn' && e.deck === 'chest')).toBe(true);
    expect(['TURN_END', 'BUY_DECISION']).toContain(res.state.phase);
  });
});

// ---------------------------------------------------------------------------
// Bankruptcy & game over
// ---------------------------------------------------------------------------

describe('Bankruptcy & game over', () => {
  it('liquidates houses to cover a debt without going bankrupt', () => {
    const state = startedState(2);
    const debtorId = state.players[0].id;
    const creditorId = state.players[1].id;
    state.players[0].money = 100;
    state.properties[2] = { ownerId: debtorId, houses: 2, mortgaged: false };
    state.properties[4] = { ownerId: creditorId, houses: 0, mortgaged: false };
    active(state).position = 2;

    const res = rollAndResolve(state, active(state).id, [1, 1]); // land tile 4, rent 200

    const debtor = res.state.players.find((p) => p.id === debtorId)!;
    const creditor = res.state.players.find((p) => p.id === creditorId)!;
    expect(debtor.bankrupt).toBe(false);
    // 100 cash + one house sold (250) - 200 rent = 150
    expect(debtor.money).toBe(150);
    expect(creditor.money).toBe(START_MONEY + 200);
    const debtorHouses = Object.entries(res.state.properties)
      .filter(([, ps]) => ps.ownerId === debtorId)
      .reduce((sum, [, ps]) => sum + ps.houses, 0);
    expect(debtorHouses).toBe(1); // one house auto-sold
  });

  it('goes bankrupt and ends the game when only one player remains', () => {
    const state = startedState(2);
    const debtorId = state.players[0].id;
    const creditorId = state.players[1].id;
    state.players[0].money = 100; // no properties to liquidate
    state.properties[4] = { ownerId: creditorId, houses: 0, mortgaged: false };
    active(state).position = 2;

    const res = rollAndResolve(state, active(state).id, [1, 1]);
    const debtor = res.state.players.find((p) => p.id === debtorId)!;
    expect(debtor.bankrupt).toBe(true);
    expect(debtor.money).toBe(0);
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.winnerId).toBe('p2');
    expect(res.events.some((e) => e.type === 'PlayerBankrupt')).toBe(true);
    expect(res.events.some((e) => e.type === 'GameWon' && e.reason === 'bankrupt_others')).toBe(
      true,
    );
  });

  it('declares the richest player the winner at the turn limit', () => {
    const state = startedState(3);
    state.players[0].money = 30000;
    state.players[1].money = 10000;
    state.players[2].money = 20000;
    state.turnNumber = state.turnLimit;
    state.phase = 'TURN_END'; // white-box: a finished turn ready to advance

    const res = nextTurn(state);
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.winnerId).toBe('p1');
    expect(res.events.some((e) => e.type === 'GameWon' && e.reason === 'turn_limit')).toBe(true);

    const podium = computePodium(res.state);
    expect(podium[0].playerId).toBe('p1');
    expect(podium[0].rank).toBe(1);
    expect(podium[0].netWorth).toBe(30000);
  });
});

// ---------------------------------------------------------------------------
// Items & shop
// ---------------------------------------------------------------------------

describe('Items & shop', () => {
  it('buys a shop item with money and grants a random item', () => {
    const state = startedState(2);
    const meId = active(state).id;
    const cost = getPlayerShopCost(active(state).pawn);
    const res = buyShopItem(state, meId);
    const gained = res.events.find((e) => e.type === 'ItemGained' && e.source === 'shop');
    expect(gained).toBeTruthy();
    expect(res.state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY - cost);
    expect(res.state.players.find((p) => p.id === meId)!.items).toHaveLength(1);
  });

  it('blocks shop purchases with a full bag', () => {
    const state = startedState(2);
    const me = active(state);
    me.items = ['brake', 'surprise'];
    expect(() => buyShopItem(state, me.id)).toThrow();
  });

  it('activates golden dice producing two pairs and a choice', () => {
    let state = startedState(2);
    const me = active(state);
    me.items = ['golden_dice'];
    state = applyItem(state, me.id, 0).state;
    state = rollDice(state, me.id).state;
    expect(state.phase).toBe('ROLL');
    expect(state.pendingRoll!.dicePairs).toHaveLength(2);
    expect(state.pendingRoll!.chosenValue).toBeUndefined();

    state = chooseDice(state, me.id, 0).state;
    expect(state.pendingRoll!.chosenValue).toBeDefined();
    expect(state.phase).toBe('TILE_CHECK');
  });

  it('rival_brake applies the brake to the richest rival', () => {
    let state = startedState(2);
    const meId = active(state).id;
    active(state).items = ['rival_brake'];
    state.players[1].money = START_MONEY + 5000;
    state = applyItem(state, meId, 0).state;
    expect(state.players[1].activeBrake).toBe(true);
    expect(state.players.find((p) => p.id === meId)!.items).toHaveLength(0);
  });

  it('magnet_star pulls money from the richest rival', () => {
    let state = startedState(2);
    const meId = active(state).id;
    active(state).items = ['magnet_star'];
    state.players[1].money = START_MONEY + 10000;
    state = applyItem(state, meId, 0).state;
    expect(state.players.find((p) => p.id === meId)!.money).toBe(START_MONEY + 1500);
    expect(state.players[1].money).toBe(START_MONEY + 10000 - 1500);
  });
});

// ---------------------------------------------------------------------------
// Bot AI helpers
// ---------------------------------------------------------------------------

describe('Bot AI', () => {
  it('scores golden dice pairs deterministically', () => {
    let state = startedState(2);
    const meId = active(state).id;
    active(state).items = ['golden_dice'];
    state = applyItem(state, meId, 0).state;
    state = rollDice(state, meId).state;
    const me = state.players.find((p) => p.id === meId)!;
    const idx = chooseBotGoldenDiceIndex(state, me, state.pendingRoll!.diceValues);
    expect([0, 1]).toContain(idx);
    expect(chooseBotGoldenDiceIndex(state, me, state.pendingRoll!.diceValues)).toBe(idx);
  });

  it('decides pre-roll item usage within bounds', () => {
    const state = startedState(2);
    const me = active(state);
    me.items = ['shield', 'surprise'];
    const rng = new SeededRng(99);
    const idx = decideBotPreRollItemIndex(state, me, rng);
    expect(idx === null || [0, 1].includes(idx)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Challenge pipeline (minigames preserved)
// ---------------------------------------------------------------------------

describe('Challenge pipeline', () => {
  /** p1 stands on tile 5 and rolls [1,1] -> lands tile 7 (first arena). */
  function startSoloChallenge(): { state: GameState; ownerId: string; rewardMoney: number } {
    let state = startedState(2);
    active(state).position = 5;
    const res = rollAndResolve(state, active(state).id, [1, 1]); // 5 -> 7
    return {
      state: res.state,
      ownerId: res.state.activeChallenge!.ownerPlayerId,
      rewardMoney: res.state.activeChallenge!.reward.money,
    };
  }

  it('starts a solo minigame on a challenge tile and pays money on success', () => {
    const started = startSoloChallenge();
    expect(started.state.phase).toBe('CHALLENGE');
    expect(started.state.activeChallenge!.mode).toBe('solo');
    expect(started.rewardMoney).toBe(300);

    let state = recordChallengeSubmission(
      started.state,
      makeWinningSubmission(started.state, started.ownerId),
    );
    state = applyChallengeResult(state).state;
    expect(state.phase === 'TURN_END' || state.phase === 'EXTRA_ROLL').toBe(true);
    const owner = state.players.find((p) => p.id === started.ownerId)!;
    expect(owner.money).toBe(START_MONEY + 300);
  });

  it('applies the retreat fine on failure', () => {
    const started = startSoloChallenge();
    let state = recordChallengeSubmission(
      started.state,
      makeFailingSubmission(started.ownerId),
    );
    const potBefore = state.parkingPot;
    state = applyChallengeResult(state).state;
    const owner = state.players.find((p) => p.id === started.ownerId)!;
    expect(owner.money).toBe(START_MONEY - 450); // d1 fine 300 + 1x150
    expect(state.parkingPot).toBe(potBefore + 450);
  });

  it('keeps submissions server-validated and redacted', () => {
    const started = startSoloChallenge();
    const ch = started.state.activeChallenge!;
    const sub = makeWinningSubmission(started.state, ch.ownerPlayerId);
    const verdict = validateChallengeSubmission(ch, sub);
    expect(typeof verdict.success).toBe('boolean');

    const redacted = redactChallengeForClient(ch, { stripAnswerParams: true });
    expect(redacted.params.correctAnswer).toBeUndefined();
  });

  it('still validates usernames and redacts game state', () => {
    expect(validateUsername('Budi#07').ok).toBe(true);
    const state = startedState(2);
    const redacted = redactGameStateForClient(state, 'p1');
    expect(redacted.players.length).toBe(state.players.length);
  });

  it('sanitizes usernames with fallback', () => {
    expect(sanitizeUsernameOrFallback('   ', 'Pemain X')).toBe('Pemain X');
  });
});

// ---------------------------------------------------------------------------
// Duel selection
// ---------------------------------------------------------------------------

describe('Duel selection', () => {
  it('selectDuelOpponent resolves participants', () => {
    let state = startedState(3);
    state.phase = 'CHALLENGE';
    state.activeChallenge = {
      tileId: 7,
      archetype: 'quick_duel',
      mode: 'duel',
      difficulty: 1,
      title: 'Duel',
      flavorText: '',
      seed: 1,
      params: {},
      reward: { money: 300, bonusType: 'none' },
      penalty: { type: 'none' },
      ownerPlayerId: 'p1',
      participantIds: ['p1'],
      submissions: {},
      deadlineAt: 0,
      durationMs: 10000,
      awaitingDuelPick: true,
    };
    // selectDuelOpponent returns the new GameState directly (not a StepResult)
    state = selectDuelOpponent(state, 'p1');
    const ch = state.activeChallenge!;
    expect(ch.awaitingDuelPick).toBe(false);
    expect(ch.participantIds).toHaveLength(2);
    expect(ch.opponentId).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Net worth
// ---------------------------------------------------------------------------

describe('Net worth', () => {
  it('combines cash, property value and houses', () => {
    const state = startedState(2);
    const me = state.players[0];
    me.money = 5000;
    state.properties[2] = { ownerId: me.id, houses: 1, mortgaged: false }; // 600 + 500
    state.properties[4] = { ownerId: me.id, houses: 0, mortgaged: true }; // 300 half
    expect(computeNetWorth(state, me)).toBe(5000 + 600 + 500 + 300);
  });
});

// ---------------------------------------------------------------------------
// Forced numeric dice, presets, trade system & edge fixes
// ---------------------------------------------------------------------------

describe('Monopoly extensions & bugfixes', () => {
  it('supports numeric forcedDice totals cleanly without accidental doubles', () => {
    const state = startedState(2);
    const pid = state.turnOrder[0];
    const r3 = rollDice(state, pid, 3);
    expect(r3.state.pendingRoll?.dicePairs[0]).toEqual([1, 2]);
    expect(r3.state.players[0].position).toBe(4); // Gang Mawar
    expect(r3.state.players[0].extraRollsPending).toBe(0);

    const state6 = startedState(2);
    const r6 = rollDice(state6, state6.turnOrder[0], 6);
    expect(r6.state.pendingRoll?.dicePairs[0]).toEqual([2, 4]);
    expect(r6.state.players[0].position).toBe(7); // Challenge Arena!
  });

  it('differentiates kilat and pesta_item presets', () => {
    const kilat = createInitialGameState({
      matchSeed: 1,
      board: BOARD_LAYOUT,
      players: makeTestPlayers(2),
      rulePreset: 'kilat',
    });
    expect(kilat.turnLimit).toBe(80);
    expect(kilat.players[0].money).toBe(START_MONEY + 5000);
    expect(kilat.players[0].items.length).toBe(1);

    const pesta = createInitialGameState({
      matchSeed: 1,
      board: BOARD_LAYOUT,
      players: makeTestPlayers(2),
      rulePreset: 'pesta_item',
    });
    expect(pesta.turnLimit).toBe(140);
    expect(pesta.parkingPot).toBe(1500);
    expect(getPlayerShopCost('kucing', 'pesta_item')).toBe(2500);
    expect(getPlayerShopCost('dino', 'pesta_item')).toBe(1500);
  });

  it('prevents mortgaging any street while its color group still has houses', () => {
    const state = startedState(2);
    const meId = state.players[0].id;
    state.properties[2] = { ownerId: meId, houses: 1, mortgaged: false };
    state.properties[4] = { ownerId: meId, houses: 0, mortgaged: false };
    state.properties[6] = { ownerId: meId, houses: 0, mortgaged: false };
    state.properties[8] = { ownerId: meId, houses: 0, mortgaged: false };
    expect(() => mortgageProperty(state, meId, 4)).toThrow();
  });

  it('proposes, accepts, and rejects player-to-player trades with full validation', () => {
    let state = startedState(2);
    const p1 = state.players[0].id;
    const p2 = state.players[1].id;
    state.properties[2] = { ownerId: p1, houses: 0, mortgaged: false };
    state.properties[4] = { ownerId: p2, houses: 0, mortgaged: false };
    state.players[0].jailFreeCards = 1;

    const proposed = proposeTrade(state, p1, {
      targetId: p2,
      offerCash: 400,
      offerTiles: [],
      offerJailCards: 1,
      requestCash: 0,
      requestTiles: [4],
      requestJailCards: 0,
    });
    expect(proposed.state.phase).toBe('TRADE_OFFER');
    expect(proposed.state.pendingTrade?.targetId).toBe(p2);

    // Proposing player cannot unilaterally accept
    expect(() => respondTrade(proposed.state, p1, true)).toThrow();

    // Target accepts
    const accepted = respondTrade(proposed.state, p2, true);
    expect(accepted.state.phase).toBe('TURN_BEGIN');
    expect(accepted.state.pendingTrade).toBeNull();
    expect(accepted.state.properties[4].ownerId).toBe(p1);
    expect(accepted.state.players[0].money).toBe(START_MONEY - 400);
    expect(accepted.state.players[1].money).toBe(START_MONEY + 400);
    expect(accepted.state.players[0].jailFreeCards).toBe(0);
    expect(accepted.state.players[1].jailFreeCards).toBe(1);

    // Bot trade evaluation rejects bad trades and accepts sweet ones
    const p3 = accepted.state.players[1];
    p3.botDifficulty = 'pintar';
    const sweet = proposeTrade(accepted.state, p1, {
      targetId: p2,
      offerCash: 1200,
      offerTiles: [],
      requestCash: 0,
      requestTiles: [],
      requestJailCards: 1,
    }).state;
    const rng = new SeededRng(42);
    expect(decideBotTradeResponse(sweet, sweet.players[1], sweet.pendingTrade!, rng)).toBe(true);
    const declined = respondTrade(sweet, p2, false);
    expect(declined.state.phase).toBe('TURN_BEGIN');
    expect(declined.state.players[1].jailFreeCards).toBe(1);

    // Proactive trade proposal check works cleanly
    const proposal = decideBotProposeTrade(declined.state, declined.state.players[0], rng);
    expect(proposal === null || typeof proposal.targetId === 'string').toBe(true);
  });

  it('supports hand-picked tactical shop items with preset/Dino pricing', () => {
    const state = startedState(2);
    const p1 = active(state);
    const directCost = getItemDirectCost(p1.pawn, state.rulePreset);
    expect(directCost).toBe(getPlayerShopCost(p1.pawn, state.rulePreset) + 500);

    const bought = buyShopItem(state, p1.id, 'shield');
    expect(bought.state.players[0].items).toEqual(['shield']);
    expect(bought.state.players[0].money).toBe(START_MONEY - directCost);
    expect(bought.events.some((e) => e.type === 'ItemGained' && e.item === 'shield' && e.moneyCost === directCost)).toBe(true);

    // Random mystery spin fills slot 2 at base shop cost
    const randomCost = getPlayerShopCost(p1.pawn, state.rulePreset);
    const second = buyShopItem(bought.state, p1.id);
    expect(second.state.players[0].items.length).toBe(2);
    expect(second.state.players[0].money).toBe(START_MONEY - directCost - randomCost);
  });

  it('emits MarketEventChanged at turn 8 and applies economic modifiers', () => {
    let state = startedState(2);
    state.turnNumber = 7;
    state.phase = 'TURN_END';
    const turn8 = nextTurn(state);
    state = turn8.state;

    expect(state.turnNumber).toBe(8);
    expect(state.marketEvent).toBeDefined();
    expect(state.marketEvent!.id).not.toBe('normal');
    expect(state.marketEvent!.turnsRemaining).toBe(4);
    expect(turn8.events.some((e) => e.type === 'MarketEventChanged' && e.eventId === state.marketEvent!.id)).toBe(true);

    // Verify all 4 market modifier helpers deterministically
    const baseHouse = 1000;
    expect(getEffectiveHouseCost({ ...state, marketEvent: { id: 'builder_boom', turnsRemaining: 2 } }, baseHouse)).toBe(700);
    expect(getEffectiveTaxAmount({ ...state, marketEvent: { id: 'tax_holiday', turnsRemaining: 2 } }, 1000)).toBe(500);
    expect(getEffectiveSalaryAmount({ ...state, marketEvent: { id: 'festival', turnsRemaining: 2 } }, SALARY_AMOUNT)).toBe(3000);

    // Verify station rent scales by 1.5x during rush_hour
    const railState = structuredClone(state);
    const activeTurnId = railState.turnOrder[railState.currentTurnIndex];
    const rivalPlayer = railState.players.find((p) => p.id !== activeTurnId)!;
    const stationTile = RAIL_TILES[0];
    railState.properties[stationTile] = { ownerId: rivalPlayer.id, houses: 0, mortgaged: false };
    const normalRent = computeRent({ ...railState, marketEvent: { id: 'normal', turnsRemaining: 0 } }, stationTile, 7)!.amount;
    const rushRent = computeRent({ ...railState, marketEvent: { id: 'rush_hour', turnsRemaining: 2 } }, stationTile, 7)!.amount;
    expect(rushRent).toBe(Math.round((normalRent * 1.5) / 50) * 50);

    // Verify active market event decays back to normal after remaining turns elapse
    for (let i = 0; i < 4; i++) {
      state.phase = 'TURN_END';
      state = nextTurn(state).state;
    }
    expect(state.marketEvent?.id).toBe('normal');
  });

  it('emits GroupMonopolyCompleted when completing a full color group by purchase or trade', () => {
    let state = startedState(2);
    const p1 = state.players[0].id;
    const p2 = state.players[1].id;

    // Direct buy completing g1 ([2, 4])
    state.properties[2] = { ownerId: p1, houses: 0, mortgaged: false };
    state.players[0].position = 4;
    state.phase = 'BUY_DECISION';

    const bought = respondBuy(state, p1, 4, true);
    expect(
      bought.events.some((e) => e.type === 'GroupMonopolyCompleted' && e.playerId === p1 && e.groupId === 'g1'),
    ).toBe(true);

    // Trade completing g2 ([8, 10])
    const tradeBase = startedState(2);
    tradeBase.properties[8] = { ownerId: p1, houses: 0, mortgaged: false };
    tradeBase.properties[10] = { ownerId: p2, houses: 0, mortgaged: false };
    const proposed = proposeTrade(tradeBase, p1, {
      targetId: p2,
      offerCash: 1500,
      offerTiles: [],
      requestCash: 0,
      requestTiles: [10],
    });
    const accepted = respondTrade(proposed.state, p2, true);
    expect(
      accepted.events.some((e) => e.type === 'GroupMonopolyCompleted' && e.playerId === p1 && e.groupId === 'g2'),
    ).toBe(true);
  });

  it('supports 1-click buildGroupHouse upgrades and activates +15% Elite District rent when all hotels complete', () => {
    let state = startedState(2);
    const p1 = state.players[0].id;
    const p2 = state.players[1].id;
    state.players[0].money = 50_000;

    // Group g1 consists of tiles [2, 4]
    state.properties[2] = { ownerId: p1, houses: 1, mortgaged: false };
    state.properties[4] = { ownerId: p1, houses: 0, mortgaged: false };

    const g1UnitCost = getPropertyAt(2)!.houseCost!;
    expect(isEliteGroup(state, p1, 'g1')).toBe(false);

    // Upgrades only the lagging tile 4 evenly to house 1
    const step1 = buildGroupHouse(state, p1, 'g1');
    state = step1.state;
    expect(state.properties[4].houses).toBe(1);
    expect(state.properties[2].houses).toBe(1);
    expect(state.players[0].money).toBe(50_000 - g1UnitCost);

    // Upgrade evenly to level 5 (Hotels) across both streets
    for (let lvl = 2; lvl <= 5; lvl++) {
      state = buildGroupHouse(state, p1, 'g1').state;
    }
    expect([2, 4].every((t) => state.properties[t].houses === 5)).toBe(true);
    expect(isEliteGroup(state, p1, 'g1')).toBe(true);

    // Verify p2 paying rent on tile 2 gets the +15% Elite District multiplier
    state.currentTurnIndex = state.turnOrder.indexOf(p2);
    const baseHotelRent = getPropertyAt(2)!.rentTable![5];
    const rent = computeRent({ ...state, marketEvent: { id: 'normal', turnsRemaining: 0 } }, 2, 7);
    expect(rent?.owner.id).toBe(p1);
    expect(rent?.amount).toBe(Math.round((baseHotelRent * 1.15) / 50) * 50);

    // Rejects group build on partially owned group
    const partial = startedState(2);
    partial.properties[8] = { ownerId: p1, houses: 0, mortgaged: false };
    expect(() => buildGroupHouse(partial, p1, 'g2')).toThrow();
  });

  it('never moves a jailed player off Jail tile when using surprise item and keeps jailed rivals inside Jail', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const base = createInitialGameState({
        matchSeed: seed * 997,
        board: BOARD_LAYOUT,
        players: makeTestPlayers(2),
      });
      const state = startGame(base).state;
      state.players[0].position = JAIL_TILE;
      state.players[0].jailTurns = 3;
      state.players[0].items = ['surprise'];
      state.players[1].position = JAIL_TILE;
      state.players[1].jailTurns = 2;

      const res = applyItem(state, state.players[0].id, 0);
      expect(res.state.players[0].position).toBe(JAIL_TILE);
      expect(res.state.players[0].jailTurns).toBe(3);
      expect(res.state.players[1].position).toBe(JAIL_TILE);
      expect(res.state.players[1].jailTurns).toBe(2);
    }
  });

  it('provides classic international country metadata and English/Indonesian Chance & Chest cards', () => {
    for (const prop of PROPERTIES) {
      expect(prop.country).toBeTruthy();
      expect(prop.countryCode).toBeTruthy();
    }
    expect(getPropertyAt(2)?.country).toBe('Indonesia');
    expect(getPropertyAt(38)?.country).toBe('Japan');
    expect(getPropertyAt(13)?.name).toBe('Electric Company');
    expect(getPropertyAt(29)?.name).toBe('Water Works');
    expect(MONOPOLY_CARDS.length).toBe(32);
    for (const card of MONOPOLY_CARDS) {
      expect(card.text.length).toBeGreaterThan(8);
      expect(card.textId.length).toBeGreaterThan(8);
      expect(card.text).not.toContain('Hutan Cemara');
      expect(card.text).not.toContain('Pantai Lagoon');
    }
  });

  it('bot AI recognizes 2-tile and 3-tile color group completions accurately', () => {
    const state = startedState(2);
    const bot = state.players[0];
    bot.isBot = true;
    bot.botDifficulty = 'pintar';
    bot.money = 1200; // below normal reserve (2000), only buys if completing/blocking monopoly!
    state.properties[2] = { ownerId: bot.id, houses: 0, mortgaged: false };
    // Tile 4 completes 2-tile group g1 ([2, 4])
    expect(decideBotBuyProperty(state, bot, 4, new SeededRng(42))).toBe(true);
  });

  it('supports zama_vault preset with +$3K cDOD grant, 100 turns, and Zama market waves', () => {
    const state = startGame(
      createInitialGameState({
        matchSeed: 7777,
        board: BOARD_LAYOUT,
        players: makeTestPlayers(2),
        rulePreset: 'zama_vault',
      }),
    ).state;

    expect(state.rulePreset).toBe('zama_vault');
    expect(state.turnLimit).toBe(100);
    expect(state.players[0].money).toBe(START_MONEY + 3000);
    expect(state.players[0].items.length).toBe(1);
    expect(getPlayerShopCost('kucing', 'zama_vault')).toBe(3000);

    // Zama market modifiers mirror economic multipliers
    const houseDiscount = getEffectiveHouseCost(
      { ...state, marketEvent: { id: 'vickrey_surge', turnsRemaining: 3 } },
      1000,
    );
    expect(houseDiscount).toBe(700);
  });

  it('validates cipher_auction (Vickrey bluff clamp) and acl_keymaster challenges accurately', () => {
    const rng = new SeededRng(2026);
    const aucSpec = ARCHETYPE_REGISTRY.cipher_auction;
    const aucParams = aucSpec.buildParams(rng, 2, 7);
    const budget = Number(aucParams.playerBudget);
    const rival = Number(aucParams.hiddenRivalBid);

    // Over-budget bluff silently clamped to 0 -> fails with anti-revert-oracle feedback
    const bluffVerdict = aucSpec.validate(
      aucParams,
      {
        playerId: 'p1',
        claimedSuccess: true,
        score: 100,
        inputLog: { startedAt: 0, completedAt: 1500, reactionMs: 1500, extra: { chosenBid: budget + 500 } },
      },
      2026,
    );
    expect(bluffVerdict.success).toBe(false);
    expect(bluffVerdict.reason).toContain('FHE.select');

    // Valid winning Vickrey bid succeeds
    const winVerdict = aucSpec.validate(
      aucParams,
      {
        playerId: 'p1',
        claimedSuccess: true,
        score: 100,
        inputLog: { startedAt: 0, completedAt: 1500, reactionMs: 1500, extra: { chosenBid: rival + 200 } },
      },
      2026,
    );
    expect(winVerdict.success).toBe(true);
    expect(winVerdict.score).toBeGreaterThanOrEqual(95);

    // ACL Keymaster validates exact Zama FHEVM rule answers
    const aclSpec = ARCHETYPE_REGISTRY.acl_keymaster;
    const aclParams = aclSpec.buildParams(new SeededRng(99), 2, 9);
    const correctIdx = Number(aclParams.correctAnswer);
    expect(
      aclSpec.validate(
        aclParams,
        {
          playerId: 'p1',
          claimedSuccess: true,
          score: 100,
          inputLog: { startedAt: 0, completedAt: 1800, reactionMs: 1800, answerIndex: correctIdx },
        },
        99,
      ).success,
    ).toBe(true);
    expect(
      aclSpec.validate(
        aclParams,
        {
          playerId: 'p1',
          claimedSuccess: false,
          score: 0,
          inputLog: { startedAt: 0, completedAt: 1800, reactionMs: 1800, answerIndex: (correctIdx + 1) % 4 },
        },
        99,
      ).success,
    ).toBe(false);
  });
});
