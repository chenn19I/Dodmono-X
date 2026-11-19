import {
  GO_TO_JAIL_TILE,
  PROPERTIES,
  getPropertyAt,
  getPropertiesInGroup,
  getTaxAt,
} from '../content/monopolyData.js';
import { getPlayerShopCost, type ActiveAuction, type GameState, type PendingTradeOffer, type Player } from '../types.js';
import type { TradeProposalInput } from './gameEngine.js';
import type { SeededRng } from '../rng.js';
import {
  computeEffectiveDiceSteps,
  computeMove,
  computeNetWorth,
  computeRent,
  countGroupOwned,
  countOwnedOfKind,
  getEffectiveHouseCost,
  ownsFullGroup,
} from './boardUtils.js';
import { CHALLENGE_TILES, CHANCE_TILES, CHEST_TILES } from '../content/monopolyData.js';

/**
 * Scores a prospective landing tile from the bot's perspective (higher = better).
 */
function scoreLandingTile(state: GameState, player: Player, pair: number[], usedTurbo: boolean): number {
  const total = pair[0] + pair[1];
  const steps = computeEffectiveDiceSteps(total, usedTurbo, player.pawn);
  const move = computeMove(player.position, steps, state.board.size);
  const to = move.to;
  let score = 0;

  const prop = getPropertyAt(to);
  if (prop) {
    const ps = state.properties[to];
    if (!ps) {
      // Unowned: would the bot buy it?
      if (player.money >= prop.price) {
        let value = prop.price * 0.5;
        if (prop.groupId) {
          const groupSize = getPropertiesInGroup(prop.groupId).length;
          const owned = countGroupOwned(state, player.id, prop.groupId);
          if (owned >= Math.max(1, groupSize - 1)) {
            value += 800; // completes a monopoly
          }
        }
        score += value;
      } else {
        score -= 50; // can't afford it, but denies rivals later
      }
    } else if (ps.ownerId === player.id) {
      score += 120;
    } else if (ps.mortgaged) {
      score += 60;
    } else {
      const rent = computeRent(state, to, total);
      score -= (rent?.amount ?? 0) * 1.2;
    }
  } else if (to === GO_TO_JAIL_TILE) {
    score -= 2500;
  } else if (getTaxAt(to) !== undefined) {
    score -= getTaxAt(to)!;
  } else if (CHALLENGE_TILES.includes(to)) {
    score += 250;
  } else if (CHANCE_TILES.includes(to) || CHEST_TILES.includes(to)) {
    // chance/chest tiles — mild upside
    score += 120;
  }

  if (move.passedStart) {
    score += 400;
  }

  // Doubles give an extra roll
  if (pair[0] === pair[1] && player.jailTurns === 0) {
    score += 350;
  }

  return score;
}

/**
 * Picks at most one item index for a bot to activate before rolling dice, or null.
 */
export function decideBotPreRollItemIndex(
  state: GameState,
  player: Player,
  rng: SeededRng,
): number | null {
  if (player.items.length === 0) return null;

  const isSmart = player.botDifficulty === 'juara' || player.botDifficulty === 'pintar';
  const activationGate = player.botDifficulty === 'juara' ? 0.92 : isSmart ? 0.72 : 0.4;

  const anyRivalFullGroup = state.players.some(
    (p) =>
      p.id !== player.id &&
      !p.bankrupt &&
      Object.entries(state.properties).some(([tileIdStr, ps]) => {
        if (ps.ownerId !== p.id || ps.mortgaged || ps.houses === 0) return false;
        const prop = getPropertyAt(Number(tileIdStr));
        return Boolean(prop?.groupId && ownsFullGroup(state, p.id, prop.groupId));
      }),
  );

  const nearGoToJail = (() => {
    for (let step = 2; step <= 6; step++) {
      if (computeMove(player.position, step, state.board.size).to === GO_TO_JAIL_TILE) return true;
    }
    return false;
  })();

  const nearChallengeTile = (() => {
    for (let step = 2; step <= 7; step++) {
      if (CHALLENGE_TILES.includes(computeMove(player.position, step, state.board.size).to)) return true;
    }
    return false;
  })();

  for (let i = 0; i < player.items.length; i++) {
    const item = player.items[i];

    if (item === 'shield' && player.shields === 0) {
      if (anyRivalFullGroup || player.items.length >= 2 || rng.chance(0.4)) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'brake' && !player.activeBrake && !player.activeTurbo) {
      if (nearGoToJail || player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'golden_dice' && !player.activeGoldenDice) {
      if (anyRivalFullGroup || nearChallengeTile || player.items.length >= 2 || rng.chance(0.3)) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'swap_turbo' && !player.activeTurbo && !player.activeBrake) {
      if (player.position !== GO_TO_JAIL_TILE || player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'magnet_star') {
      const anyRivalRich = state.players.some((p) => p.id !== player.id && !p.bankrupt && p.money >= 3000);
      if (anyRivalRich || player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'surprise') {
      if (rng.chance(0.5) || player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'star_multiplier' && !player.activeDoubleMoney) {
      if (nearChallengeTile || player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }

    if (item === 'rival_brake') {
      const leaderRival = state.players
        .filter((p) => p.id !== player.id && !p.bankrupt)
        .sort((a, b) => computeNetWorth(state, b) - computeNetWorth(state, a))[0];
      if (leaderRival && computeNetWorth(state, leaderRival) > computeNetWorth(state, player) * 1.2) {
        return rng.chance(activationGate) ? i : null;
      }
      if (player.items.length >= 2) {
        return rng.chance(activationGate) ? i : null;
      }
    }
  }

  return null;
}

/**
 * Chooses the best golden dice pair index (0 or 1) for a bot player.
 */
export function chooseBotGoldenDiceIndex(
  state: GameState,
  player: Player,
  diceValues: number[],
): 0 | 1 {
  const usedTurbo = Boolean(state.pendingRoll?.usedTurbo);
  const pairs = state.pendingRoll?.dicePairs ?? [[diceValues[0] ?? 1, diceValues[1] ?? 1]];

  const s0 = scoreLandingTile(state, player, pairs[0] ?? [1, 1], usedTurbo);
  const s1 = scoreLandingTile(state, player, pairs[1] ?? pairs[0] ?? [1, 1], usedTurbo);
  return s1 > s0 ? 1 : 0;
}

/**
 * Decides if a smart bot wants to spend money at the Toko Doodle for an item.
 */
export function shouldBotBuyStarItem(
  state: GameState,
  player: Player,
  rng: SeededRng,
): boolean {
  if (player.botDifficulty === 'santai') return false;
  const shopCost = getPlayerShopCost(player.pawn, state.rulePreset);
  if (player.money < shopCost + 5000 || player.items.length >= 2) return false;
  if (player.botDifficulty === 'juara') return rng.chance(0.7);
  return rng.chance(0.4);
}

/**
 * Decides whether a bot buys the property it landed on.
 */
export function decideBotBuyProperty(
  state: GameState,
  player: Player,
  tileId: number,
  rng: SeededRng,
): boolean {
  const prop = getPropertyAt(tileId);
  if (!prop || player.bankrupt) return false;
  if (state.properties[tileId]) return false;
  if (player.money < prop.price) return false;

  const reserve = player.botDifficulty === 'santai' ? 3000 : player.botDifficulty === 'pintar' ? 2000 : 1000;
  const cashAfter = player.money - prop.price;

  // Completing a color group is almost always worth it
  const groupId = prop.groupId;
  if (groupId) {
    const groupSize = getPropertiesInGroup(groupId).length;
    const owned = countGroupOwned(state, player.id, groupId);
    if (owned >= groupSize - 1) return true; // completes the color group
    // Blocking: a rival is 1 away from completing this group
    const rivalNearComplete = state.players.some(
      (p) => p.id !== player.id && !p.bankrupt && countGroupOwned(state, p.id, groupId) >= groupSize - 1,
    );
    if (rivalNearComplete && cashAfter >= 0) return true;
  }

  if (prop.kind === 'rail') {
    const railsOwned = countOwnedOfKind(state, player.id, 'rail');
    if (railsOwned >= 2) return true;
  }

  if (cashAfter >= reserve) {
    if (player.botDifficulty === 'santai') return rng.chance(0.55);
    if (player.botDifficulty === 'juara') return rng.chance(0.92);
    return rng.chance(0.78);
  }

  // Aggressive buy when very cheap relative to cash
  if (prop.price <= player.money * 0.25 && player.botDifficulty !== 'santai') {
    return true;
  }

  return false;
}

/**
 * Decides the bot's next auction action.
 * Returns the bid amount, or null to pass.
 */
export function decideBotAuctionBid(
  state: GameState,
  player: Player,
  auction: ActiveAuction,
  rng: SeededRng,
): number | null {
  const prop = getPropertyAt(auction.tileId);
  if (!prop || player.bankrupt) return null;

  const minBid = auction.currentBid + auction.minStep;
  if (minBid > player.money) return null;

  let value = prop.price;
  const auctionGroupId = prop.groupId;
  if (auctionGroupId) {
    const groupSize = getPropertiesInGroup(auctionGroupId).length;
    const owned = countGroupOwned(state, player.id, auctionGroupId);
    if (owned >= groupSize - 1) value = prop.price * 1.5; // completes monopoly
    else if (owned >= 1) value = prop.price * 1.2;
    const rivalNear = state.players.some(
      (p) => p.id !== player.id && !p.bankrupt && countGroupOwned(state, p.id, auctionGroupId) >= groupSize - 1,
    );
    if (rivalNear) value = Math.max(value, prop.price * 1.35);
  }
  if (prop.kind === 'rail') {
    const railsOwned = countOwnedOfKind(state, player.id, 'rail');
    value = prop.price * (1 + railsOwned * 0.3);
  }

  const factor = player.botDifficulty === 'santai' ? 0.75 : player.botDifficulty === 'pintar' ? 1.0 : 1.2;
  const maxBid = Math.min(player.money - 500, Math.floor(value * factor));

  if (minBid > maxBid) return null;

  // Smart bots sometimes overbid by one step to pressure rivals
  const bid = player.botDifficulty === 'juara' && rng.chance(0.25)
    ? minBid + auction.minStep
    : minBid;
  return Math.min(bid, player.money);
}

/**
 * Picks a tile to build a house on, or null.
 * Builds evenly, preferring the most expensive owned complete group.
 */
export function decideBotBuildHouse(state: GameState, player: Player): number | null {
  if (player.bankrupt) return null;
  const reserve = player.botDifficulty === 'santai' ? 5000 : player.botDifficulty === 'pintar' ? 2500 : 1200;

  const ownedStreets = Object.keys(state.properties)
    .map(Number)
    .filter((tileId) => {
      const ps = state.properties[tileId];
      const prop = getPropertyAt(tileId);
      return ps.ownerId === player.id && prop?.kind === 'street' && !!prop.groupId && ownsFullGroup(state, player.id, prop.groupId);
    });

  let bestTile: number | null = null;
  let bestCost = -1;
  for (const tileId of ownedStreets) {
    const prop = getPropertyAt(tileId)!;
    const ps = state.properties[tileId];
    if (ps.houses >= 5) continue;
    const effectiveCost = getEffectiveHouseCost(state, prop.houseCost ?? 0);
    if (player.money - effectiveCost < reserve) continue;
    const groupTiles = getPropertiesInGroup(prop.groupId!).map((p) => p.tileId);
    const minHouses = Math.min(...groupTiles.map((t) => state.properties[t]?.houses ?? 0));
    if (ps.houses > minHouses) continue;
    if ((prop.houseCost ?? 0) > bestCost) {
      bestCost = prop.houseCost ?? 0;
      bestTile = tileId;
    }
  }
  return bestTile;
}

/**
 * Decides the bot's jail strategy at the start of its turn.
 */
export function decideBotJailAction(state: GameState, player: Player, rng: SeededRng): 'pay' | 'card' | 'roll' {
  if (player.jailTurns <= 0) return 'roll';
  if (player.jailFreeCards > 0 && player.botDifficulty !== 'santai') return 'card';
  if (player.money >= 3000 && state.turnNumber < 80) return 'pay';
  if (player.money >= 5000) return 'pay';
  // Casual bots sometimes pay even late-game — but only when actually affordable
  if (player.botDifficulty === 'santai' && player.money >= 2000) return rng.chance(0.5) ? 'pay' : 'roll';
  return 'roll';
}

function estimateTradeTileValue(state: GameState, tileId: number, perspectiveId: string): number {
  const prop = getPropertyAt(tileId);
  if (!prop) return 0;
  const ps = state.properties[tileId];
  let val = ps?.mortgaged ? Math.floor(prop.price * 0.55) : prop.price;
  if (prop.kind === 'street' && prop.groupId) {
    const groupSize = getPropertiesInGroup(prop.groupId).length;
    const ownedByMe = countGroupOwned(state, perspectiveId, prop.groupId);
    if (ownedByMe >= groupSize - 1) val *= 1.85; // completes monopoly!
    else if (ownedByMe >= Math.max(1, groupSize - 2)) val *= 1.35;
  } else if (prop.kind === 'rail') {
    const rails = countOwnedOfKind(state, perspectiveId, 'rail');
    val *= 1 + rails * 0.35;
  } else if (prop.kind === 'utility') {
    const utils = countOwnedOfKind(state, perspectiveId, 'utility');
    val *= 1 + utils * 0.25;
  }
  return Math.round(val);
}

/**
 * Evaluates a pending trade offer targeting a bot. Returns true to accept.
 */
export function decideBotTradeResponse(
  state: GameState,
  bot: Player,
  trade: PendingTradeOffer,
  rng: SeededRng,
): boolean {
  if (bot.bankrupt || trade.targetId !== bot.id) return false;
  if (bot.money < trade.requestCash) return false;

  // Value gained by bot
  let incoming = trade.offerCash + trade.offerJailCards * 900;
  for (const tid of trade.offerTiles) {
    incoming += estimateTradeTileValue(state, tid, bot.id);
  }

  // Value given up by bot (also penalize giving away monopoly-completing streets)
  let outgoing = trade.requestCash + trade.requestJailCards * 900;
  for (const tid of trade.requestTiles) {
    let tileCost = estimateTradeTileValue(state, tid, bot.id);
    const prop = getPropertyAt(tid);
    if (prop?.kind === 'street' && prop.groupId) {
      const groupSize = getPropertiesInGroup(prop.groupId).length;
      const proposerCount = countGroupOwned(state, trade.proposerId, prop.groupId);
      if (proposerCount >= groupSize - 1) tileCost *= 1.45;
      else if (proposerCount >= Math.max(1, groupSize - 2)) tileCost *= 1.15;
    }
    outgoing += Math.round(tileCost);
  }

  // Must keep healthy liquidity buffer if paying cash
  const cashAfter = bot.money + trade.offerCash - trade.requestCash;
  if (trade.requestCash > 0 && cashAfter < 1500) return false;

  const requiredRatio =
    bot.botDifficulty === 'juara' ? 1.12 : bot.botDifficulty === 'pintar' ? 1.02 : 0.92;
  if (incoming >= outgoing * requiredRatio) return true;
  if (bot.botDifficulty === 'santai' && incoming >= outgoing * 0.85 && rng.chance(0.35)) {
    return true;
  }
  return false;
}

/**
 * Optional proactive trade proposal by smart bots trying to finish a street monopoly.
 */
export function decideBotProposeTrade(
  state: GameState,
  bot: Player,
  rng: SeededRng,
): TradeProposalInput | null {
  if (bot.bankrupt || bot.botDifficulty === 'santai' || bot.money < 4500) return null;
  if (!rng.chance(0.28)) return null;

  // Look for a street group where bot is 1 street short and a rival owns the missing one (unbuilt)
  const missingTargets = PROPERTIES.filter((p) => {
    if (p.kind !== 'street' || !p.groupId) return false;
    const groupSize = getPropertiesInGroup(p.groupId).length;
    if (countGroupOwned(state, bot.id, p.groupId) !== groupSize - 1) return false;
    const ps = state.properties[p.tileId];
    if (!ps || ps.ownerId === bot.id) return false;
    const owner = state.players.find((x) => x.id === ps.ownerId);
    if (!owner || owner.bankrupt) return false;
    const anyHouses = getPropertiesInGroup(p.groupId).some(
      (g) => (state.properties[g.tileId]?.houses ?? 0) > 0,
    );
    return !anyHouses;
  });

  if (missingTargets.length === 0) return null;
  const targetProp = rng.pick(missingTargets);
  const ownerId = state.properties[targetProp.tileId].ownerId;
  const offerPrice = Math.round(targetProp.price * 1.45 / 100) * 100;
  if (bot.money - offerPrice < 2500) return null;

  return {
    targetId: ownerId,
    offerCash: offerPrice,
    offerTiles: [],
    offerJailCards: 0,
    requestCash: 0,
    requestTiles: [targetProp.tileId],
    requestJailCards: 0,
  };
}
