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
  if (tileId <= 10) return 'taman_permen';
  if (tileId <= 20) return 'hutan_ngantuk';
  if (tileId <= 30) return 'gunung_es';
  return 'kastil_awan';
}

export function getZoneDef(board: BoardLayout, tileId: number): ZoneDef {
  return board.zones.find((z) => tileId >= z.startTile && tileId <= z.endTile) ?? board.zones[0];
}

export type BoardSide = 'corner' | 'bottom' | 'left' | 'top' | 'right';

export interface TileGridCoord {
  tileId: number;
  row: number; // 0 (bottom) to 10 (top)
  col: number; // 0 (left) to 10 (right)
  x: number;   // world space centered around 0
  z: number;   // world space centered around 0
  side: BoardSide;
  angleY: number; // rotation around Y so local -Z points inward to board center
  isCorner: boolean;
}

export const TILE_SPACING = 2.0;
export const MONOPOLY_CORNER_SIZE = 1.92;
export const MONOPOLY_EDGE_WIDTH = 1.92;
export const MONOPOLY_EDGE_DEPTH = 1.92;
export const MONOPOLY_EDGE_PITCH = 2.0;
export const MONOPOLY_INNER_HALF = 9.0; // 11 x 11 perimeter, centers from -10..10
export const MONOPOLY_TRACK_RADIUS = 10.0; // center of the 1.92-deep perimeter ring

/**
 * Computes Classic Monopoly square perimeter coordinates for the 40-space,
 * 11 x 11 perimeter board:
 * - Corner 1 (START): bottom-right (row=0, col=10)
 * - Bottom edge 2..10: right-to-left along bottom edge
 * - Corner 11 (JAIL): bottom-left (row=0, col=0)
 * - Left edge 12..20: bottom-to-top along left edge
 * - Corner 21 (FREE PARKING): top-left (row=10, col=0)
 * - Top edge 22..30: left-to-right along top edge
 * - Corner 31 (GO TO JAIL): top-right (row=10, col=10)
 * - Right edge 32..40: top-to-bottom returning to START (1)
 */
export function getTileGridCoord(tileId: number, _spacing = TILE_SPACING): TileGridCoord {
  const clamped = ((Math.max(1, Math.min(40, tileId)) - 1) % 40) + 1;
  const R = MONOPOLY_TRACK_RADIUS;
  const H = MONOPOLY_INNER_HALF;
  const P = MONOPOLY_EDGE_PITCH;

  if (clamped === 1) {
    return { tileId: 1, row: 0, col: 10, x: R, z: R, side: 'corner', angleY: 0, isCorner: true };
  }
  if (clamped <= 10) {
    const k = clamped - 2; // 0..8
    return {
      tileId: clamped,
      row: 0,
      col: 9 - k,
      x: H - (k + 0.5) * P,
      z: R,
      side: 'bottom',
      angleY: 0,
      isCorner: false,
    };
  }
  if (clamped === 11) {
    return { tileId: 11, row: 0, col: 0, x: -R, z: R, side: 'corner', angleY: 0, isCorner: true };
  }
  if (clamped <= 20) {
    const k = clamped - 12; // 0..8
    return {
      tileId: clamped,
      row: 1 + k,
      col: 0,
      x: -R,
      z: H - (k + 0.5) * P,
      side: 'left',
      angleY: -Math.PI / 2,
      isCorner: false,
    };
  }
  if (clamped === 21) {
    return { tileId: 21, row: 10, col: 0, x: -R, z: -R, side: 'corner', angleY: 0, isCorner: true };
  }
  if (clamped <= 30) {
    const k = clamped - 22; // 0..8
    return {
      tileId: clamped,
      row: 10,
      col: 1 + k,
      x: -H + (k + 0.5) * P,
      z: -R,
      side: 'top',
      angleY: Math.PI,
      isCorner: false,
    };
  }
  if (clamped === 31) {
    return { tileId: 31, row: 10, col: 10, x: R, z: -R, side: 'corner', angleY: 0, isCorner: true };
  }
  const k = clamped - 32; // 0..8
  return {
    tileId: clamped,
    row: 9 - k,
    col: 10,
    x: R,
    z: -H + (k + 0.5) * P,
    side: 'right',
    angleY: Math.PI / 2,
    isCorner: false,
  };
}

export interface MoveComputation {
  from: number;
  to: number;
  path: number[];
  bounced: boolean;
  passedStart: boolean;
}

const BOARD_LOOP_SIZE = 40;

/**
 * Computes step-by-step pawn movement on the looping Monopoly board.
 * Movement wraps around: after tile 40 the pawn continues to tile 1 (START).
 */
export function computeMove(from: number, steps: number, boardSize = BOARD_LOOP_SIZE): MoveComputation {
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
  board: BoardLayout,
  fromTile: number,
  diceTotal: number,
  usedTurbo = false,
  pawn?: Player['pawn'],
): LandingPreview {
  const steps = computeEffectiveDiceSteps(diceTotal, usedTurbo, pawn);
  const move = computeMove(fromTile, steps, board.size);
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

/** True when owner holds an unmortgaged full color group with Hotels (level 5) on every street. */
export function isEliteGroup(state: GameState, ownerId: string, groupId: string): boolean {
  if (!ownsFullGroup(state, ownerId, groupId)) return false;
  const group = getPropertiesInGroup(groupId);
  return group.every((p) => (state.properties[p.tileId]?.houses ?? 0) >= 5);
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
  const market = getActiveMarketEventId(state);
  if (market === 'builder_boom' || market === 'vickrey_surge') {
    return Math.max(100, Math.round((baseCost * 0.7) / 50) * 50);
  }
  return baseCost;
}

export function getEffectiveTaxAmount(state: GameState, baseTax: number): number {
  if (baseTax <= 0) return 0;
  const market = getActiveMarketEventId(state);
  if (market === 'tax_holiday' || market === 'zk_tax_shield') {
    return Math.max(100, Math.round((baseTax * 0.5) / 50) * 50);
  }
  return baseTax;
}

export function getEffectiveSalaryAmount(state: GameState, baseSalary: number): number {
  const market = getActiveMarketEventId(state);
  if (market === 'festival' || market === 'fhe_epoch_boom') {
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
    if (prop.groupId && isEliteGroup(state, owner.id, prop.groupId)) {
      amount = Math.round((amount * 1.15) / 50) * 50;
    }
    if (market === 'festival' || market === 'fhe_epoch_boom') {
      amount = Math.round((amount * 1.25) / 50) * 50;
    }
    return { owner, amount };
  }

  if (prop.kind === 'rail') {
    const count = countOwnedOfKind(state, owner.id, 'rail');
    const table = prop.rentTable ?? [0, 0, 0, 0];
    let amount = table[Math.max(0, Math.min(count - 1, table.length - 1))];
    if (market === 'rush_hour' || market === 'kms_relay_rush') {
      amount = Math.round((amount * 1.5) / 50) * 50;
    }
    return { owner, amount };
  }

  // utility: rent scales with the dice total of the current roll
  const count = countOwnedOfKind(state, owner.id, 'utility');
  const multiplierIdx = Math.max(0, Math.min(count - 1, UTILITY_RENT_MULTIPLIERS.length - 1));
  let amount = UTILITY_RENT_MULTIPLIERS[multiplierIdx] * diceTotal;
  if (market === 'rush_hour' || market === 'kms_relay_rush') {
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
