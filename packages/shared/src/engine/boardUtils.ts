import {
  FREE_PARKING_TILE,
  GO_TO_JAIL_TILE,
  JAIL_TILE,
  PROPERTY_GROUPS,
  START_TILE,
  UTILITY_RENT_MULTIPLIERS,
  getPropertyAt,
  getPropertiesInGroup,
  type PropertyDef,
} from '../content/monopolyData.js';
import type {
  BoardLayout,
  GameState,
  LadderDef,
  MarketEventId,
  OwnedPropertyState,
  Player,
  SnakeDef,
  ZoneDef,
  ZoneId,
} from '../types.js';

export function getZoneForTile(tileId: number): ZoneId {
  if (tileId <= 25) return 'taman_permen';
  if (tileId <= 50) return 'hutan_ngantuk';
  if (tileId <= 75) return 'gunung_es';
  return 'kastil_awan';
}

export function getZoneDef(board: BoardLayout, tileId: number): ZoneDef {
  return board.zones.find((z) => tileId >= z.startTile && tileId <= z.endTile) ?? board.zones[0];
}

export interface TileGridCoord {
  tileId: number;
  row: number; // 0 (bottom) to 9 (top)
  col: number; // 0 (left) to 9 (right)
  x: number;   // world space centered around 0
  z: number;   // world space centered around 0
}

export const TILE_SPACING = 1.8;

/**
 * Computes boustrophedon (zigzag) 10x10 coordinates for tile 1..100.
 * The pawn travels this serpentine path in a loop: after 100 it wraps to 1.
 */
export function getTileGridCoord(tileId: number, spacing = TILE_SPACING): TileGridCoord {
  const clamped = ((Math.max(1, Math.min(100, tileId)) - 1) % 100) + 1;
  const zeroBased = clamped - 1;
  const row = Math.floor(zeroBased / 10);
  const offsetInRow = zeroBased % 10;
  const col = row % 2 === 0 ? offsetInRow : 9 - offsetInRow;

  const halfBoard = 4.5 * spacing;
  const x = col * spacing - halfBoard;
  const z = (9 - row) * spacing - halfBoard;

  return { tileId: clamped, row, col, x, z };
}

export interface MoveComputation {
  from: number;
  to: number;
  path: number[];
  bounced: boolean;
  passedStart: boolean;
}

const BOARD_LOOP_SIZE = 100;

/**
 * Computes step-by-step pawn movement on the looping Monopoly board.
 * Movement wraps around: after tile 100 the pawn continues to tile 1 (START).
 */
export function computeMove(from: number, steps: number, boardSize = 100): MoveComputation {
  const size = Math.min(boardSize, BOARD_LOOP_SIZE);
  if (steps <= 0) {
    // Backward move (card effects)
    const to = ((from - 1 + steps) % size + size) % size + 1;
    return { from, to, path: [], bounced: false, passedStart: false };
  }
  const path: number[] = [];
  let current = ((from - 1) % size + size) % size;
  let passedStart = false;

  for (let i = 0; i < steps; i++) {
    current = (current + 1) % size;
    path.push(current + 1);
  }

  passedStart = path.some((p) => p === START_TILE) && from !== START_TILE;

  return {
    from,
    to: current + 1,
    path,
    bounced: false,
    passedStart,
  };
}

/** Legacy ladder/snake lookups — Monopoly boards have no ladders or snakes. */
export function findLadderAt(_board: BoardLayout, _tileId: number): LadderDef | undefined {
  return undefined;
}

export function findSnakeAt(_board: BoardLayout, _tileId: number): SnakeDef | undefined {
  return undefined;
}

export interface LandingPreview {
  diceValue: number;
  steps: number;
  to: number;
  bounced: boolean;
  passedStart: boolean;
}

/**
 * Computes effective board steps including Sepatu Turbo and Koko's Frog Hop perk.
 */
export function computeEffectiveDiceSteps(
  diceTotal: number,
  usedTurbo = false,
  pawn?: Player['pawn'],
): number {
  const frogHop = pawn === 'kodok' && diceTotal <= 6 ? 1 : 0;
  return diceTotal + (usedTurbo ? 2 : 0) + frogHop;
}

/**
 * Computes tactical landing destination preview for a dice roll.
 */
export function previewDiceLanding(
  _board: BoardLayout,
  fromTile: number,
  diceTotal: number,
  usedTurbo = false,
  pawn?: Player['pawn'],
): LandingPreview {
  const steps = computeEffectiveDiceSteps(diceTotal, usedTurbo, pawn);
  const move = computeMove(fromTile, steps, 100);
  return {
    diceValue: diceTotal,
    steps,
    to: move.to,
    bounced: move.bounced,
    passedStart: move.passedStart,
  };
}

/**
 * Validates the (legacy, now empty) ladders & snakes layout.
 */
export function validateBoardLayout(board: BoardLayout): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const used = new Set<number>();

  for (const ladder of board.ladders) {
    if (ladder.from <= 1 || ladder.to >= board.size || ladder.from >= ladder.to) {
      errors.push(`Invalid ladder ${ladder.id}: ${ladder.from}->${ladder.to}`);
    }
    if (used.has(ladder.from) || used.has(ladder.to)) {
      errors.push(`Overlapping endpoint in ladder ${ladder.id}`);
    }
    used.add(ladder.from);
    used.add(ladder.to);
  }

  for (const snake of board.snakes) {
    if (snake.from >= board.size || snake.to <= 1 || snake.from <= snake.to) {
      errors.push(`Invalid snake ${snake.id}: ${snake.from}->${snake.to}`);
    }
    if (used.has(snake.from) || used.has(snake.to)) {
      errors.push(`Overlapping endpoint in snake ${snake.id}`);
    }
    used.add(snake.from);
    used.add(snake.to);
  }

  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Monopoly property helpers
// ---------------------------------------------------------------------------

export function getPropertyState(state: GameState, tileId: number): OwnedPropertyState | undefined {
  return state.properties[tileId];
}

export function ownsFullGroup(state: GameState, ownerId: string, groupId: string): boolean {
  const group = getPropertiesInGroup(groupId);
  if (group.length === 0) return false;
  return group.every((p) => state.properties[p.tileId]?.ownerId === ownerId && !state.properties[p.tileId]?.mortgaged);
}

export function countGroupOwned(state: GameState, ownerId: string, groupId: string): number {
  return getPropertiesInGroup(groupId).filter((p) => state.properties[p.tileId]?.ownerId === ownerId).length;
}

export function getActiveMarketEventId(state: GameState): MarketEventId {
  if (!state.marketEvent || state.marketEvent.turnsRemaining <= 0) return 'normal';
  return state.marketEvent.id;
}

export function getEffectiveHouseCost(state: GameState, baseCost: number): number {
  if (baseCost <= 0) return 0;
  if (getActiveMarketEventId(state) === 'builder_boom') {
    return Math.max(100, Math.round((baseCost * 0.7) / 50) * 50);
  }
  return baseCost;
}

export function getEffectiveTaxAmount(state: GameState, baseTax: number): number {
  if (baseTax <= 0) return 0;
  if (getActiveMarketEventId(state) === 'tax_holiday') {
    return Math.max(100, Math.round((baseTax * 0.5) / 50) * 50);
  }
  return baseTax;
}

export function getEffectiveSalaryAmount(state: GameState, baseSalary: number): number {
  if (getActiveMarketEventId(state) === 'festival') {
    return Math.round(baseSalary * 1.5);
  }
  return baseSalary;
}

/**
 * Computes rent owed when landing on `tileId`.
 * Returns 0 when the property is mortgaged, self-owned, or unowned.
 */
export function computeRent(state: GameState, tileId: number, diceTotal: number): { owner: Player; amount: number } | null {
  const prop = getPropertyAt(tileId);
  if (!prop) return null;
  const ps = state.properties[tileId];
  if (!ps || ps.mortgaged) return null;
  const owner = state.players.find((p) => p.id === ps.ownerId && !p.bankrupt);
  if (!owner || owner.id === state.turnOrder[state.currentTurnIndex]) return null;

  const market = getActiveMarketEventId(state);

  if (prop.kind === 'street') {
    const table = prop.rentTable ?? [0, 0, 0, 0, 0, 0];
    const houses = ps.houses;
    let amount = houses === 0
      ? ownsFullGroup(state, owner.id, prop.groupId ?? '')
        ? table[0] * 2
        : table[0]
      : table[Math.min(houses, 5)];
    if (market === 'festival') {
      amount = Math.round((amount * 1.25) / 50) * 50;
    }
    return { owner, amount };
  }

  if (prop.kind === 'rail') {
    const count = countOwnedOfKind(state, owner.id, 'rail');
    const table = prop.rentTable ?? [0, 0, 0, 0];
    let amount = table[Math.max(0, Math.min(count - 1, table.length - 1))];
    if (market === 'rush_hour') {
      amount = Math.round((amount * 1.5) / 50) * 50;
    }
    return { owner, amount };
  }

  // utility: rent scales with the dice total of the current roll
  const count = countOwnedOfKind(state, owner.id, 'utility');
  const multiplierIdx = Math.max(0, Math.min(count - 1, UTILITY_RENT_MULTIPLIERS.length - 1));
  let amount = UTILITY_RENT_MULTIPLIERS[multiplierIdx] * diceTotal;
  if (market === 'rush_hour') {
    amount = Math.round((amount * 1.5) / 50) * 50;
  }
  return { owner, amount };
}

export function countOwnedOfKind(state: GameState, ownerId: string, kind: PropertyDef['kind']): number {
  let count = 0;
  for (const [tileIdStr, ps] of Object.entries(state.properties)) {
    if (ps.ownerId !== ownerId || ps.mortgaged) continue;
    const prop = getPropertyAt(Number(tileIdStr));
    if (prop?.kind === kind) count += 1;
  }
  return count;
}

/** Net worth = cash + property values (mortgaged counts half) + houses. */
export function computeNetWorth(state: GameState, player: Player): number {
  let worth = Math.max(0, player.money);
  for (const [tileIdStr, ps] of Object.entries(state.properties)) {
    if (ps.ownerId !== player.id) continue;
    const prop = getPropertyAt(Number(tileIdStr));
    if (!prop) continue;
    worth += ps.mortgaged ? Math.floor(prop.price / 2) : prop.price;
    if (prop.houseCost) worth += ps.houses * prop.houseCost;
  }
  return worth;
}

export const MONOPOLY_TILES = {
  START: START_TILE,
  JAIL: JAIL_TILE,
  FREE_PARKING: FREE_PARKING_TILE,
  GO_TO_JAIL: GO_TO_JAIL_TILE,
};

export function getGroupHex(groupId: string | undefined): string {
  if (!groupId) return '#FFFFFF';
  return PROPERTY_GROUPS[groupId]?.hex ?? '#FFFFFF';
}
