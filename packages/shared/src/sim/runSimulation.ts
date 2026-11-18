import {
  BOARD_LAYOUT,
  SeededRng,
  TILES,
  applyChallengeResult,
  applyItem,
  auctionBid,
  auctionPass,
  buildHouse,
  buyShopItem,
  chooseBotGoldenDiceIndex,
  chooseDice,
  createInitialGameState,
  decideBotAuctionBid,
  decideBotBuildHouse,
  decideBotBuyProperty,
  decideBotJailAction,
  decideBotPreRollItemIndex,
  decideBotProposeTrade,
  decideBotTradeResponse,
  nextTurn,
  payJailFine,
  proposeTrade,
  recordChallengeSubmission,
  resolveTile,
  respondBuy,
  respondTrade,
  rollDice,
  selectDuelOpponent,
  shouldBotBuyStarItem,
  simulateBotChallengeSubmission,
  startGame,
  useJailCard,
  type BotDifficulty,
} from '../index.js';

export interface SimulationSummary {
  matches: number;
  completed: number;
  deadlocks: number;
  avgTurns: number;
  minTurns: number;
  maxTurns: number;
  avgEstimatedMinutes: number;
  avgRollsPerMatch: number;
  avgBankruptcies: number;
  elapsedMs: number;
}

export function runBotSimulation(matchCount = 1000, baseSeed = 900000): SimulationSummary {
  const startWall = Date.now();
  let completed = 0;
  let deadlocks = 0;
  let totalTurns = 0;
  let totalEstimatedSeconds = 0;
  let totalRolls = 0;
  let totalBankruptcies = 0;
  let minTurns = Infinity;
  let maxTurns = 0;

  const difficulties: BotDifficulty[] = ['santai', 'pintar', 'juara', 'pintar'];
  const pawns = ['kucing', 'kodok', 'bebek', 'panda'] as const;
  const colors = ['pink', 'kuning', 'mint', 'biru'] as const;

  for (let m = 0; m < matchCount; m++) {
    const seed = baseSeed + m * 17;
    const rng = new SeededRng(seed);

    let state = createInitialGameState({
      matchSeed: seed,
      board: BOARD_LAYOUT,
      players: [0, 1, 2, 3].map((i) => ({
        id: `bot-${i + 1}`,
        name: `Bot ${i + 1}`,
        pawn: pawns[i],
        color: colors[i],
        isBot: true,
        botDifficulty: difficulties[i],
      })),
    });

    state = startGame(state).state;

    let stepLimit = 6000;
    let matchSeconds = 4; // starting fanfare
    let matchRolls = 0;

    while (state.phase !== 'GAME_OVER' && stepLimit > 0) {
      stepLimit--;
      const activeId = state.turnOrder[state.currentTurnIndex];
      const getActive = () => state.players.find((p) => p.id === activeId)!;

      switch (state.phase) {
        case 'TURN_BEGIN': {
          let active = getActive();
          if (active.jailTurns > 0) {
            const action = decideBotJailAction(state, active, rng);
            if (action === 'pay') {
              state = payJailFine(state, activeId).state;
              matchSeconds += 1.2;
            } else if (action === 'card') {
              state = useJailCard(state, activeId).state;
              matchSeconds += 1.0;
            }
            if (state.phase === 'GAME_OVER') break;
            active = getActive();
          }

          // Proactive bot trading to unlock color-group monopolies & houses
          const tradeInput = decideBotProposeTrade(state, active, rng);
          if (tradeInput) {
            state = proposeTrade(state, activeId, tradeInput).state;
            if (state.phase === 'TRADE_OFFER' && state.pendingTrade) {
              const receiver = state.players.find((p) => p.id === state.pendingTrade!.targetId)!;
              const accept = decideBotTradeResponse(state, receiver, state.pendingTrade, rng);
              state = respondTrade(state, receiver.id, accept).state;
              matchSeconds += 2.5;
            }
            active = getActive();
          }

          // Manage properties: keep building while affordable
          let builds = 0;
          while (builds < 8) {
            const tileId = decideBotBuildHouse(state, active);
            if (tileId === null) break;
            state = buildHouse(state, activeId, tileId).state;
            active = getActive();
            matchSeconds += 0.8;
            builds++;
          }
          if (state.phase === 'GAME_OVER') break;

          if (active.items.length > 0) {
            const chosenItemIdx = decideBotPreRollItemIndex(state, active, rng);
            if (chosenItemIdx !== null) {
              state = applyItem(state, activeId, chosenItemIdx).state;
              if (state.phase === 'GAME_OVER') break;
              active = getActive();
              matchSeconds += 1.1;
            }
          }

          if (shouldBotBuyStarItem(state, active, rng)) {
            state = buyShopItem(state, activeId).state;
            if (state.phase === 'GAME_OVER') break;
            matchSeconds += 1.3;
          }

          const rolled = rollDice(state, activeId);
          state = rolled.state;
          matchRolls++;
          matchSeconds += 1.1; // dice animation

          if (state.phase === 'ROLL' && state.pendingRoll) {
            const choiceIdx = chooseBotGoldenDiceIndex(state, getActive(), state.pendingRoll.diceValues);
            state = chooseDice(state, activeId, choiceIdx).state;
            matchSeconds += 1.2;
          }

          const movedEvent = rolled.events.find((e) => e.type === 'PawnMoved');
          const steps = movedEvent && movedEvent.type === 'PawnMoved' ? movedEvent.path.length : 3;
          matchSeconds += steps * 0.28 + 0.3;
          break;
        }

        case 'TILE_CHECK': {
          // Jail stays / triple doubles skip movement entirely (no landing)
          state = resolveTile(state, TILES).state;
          break;
        }

        case 'TRADE_OFFER': {
          if (!state.pendingTrade) {
            state.phase = 'TURN_BEGIN';
            break;
          }
          const receiver = state.players.find((p) => p.id === state.pendingTrade!.targetId)!;
          const accept = decideBotTradeResponse(state, receiver, state.pendingTrade, rng);
          state = respondTrade(state, receiver.id, accept).state;
          matchSeconds += 2.0;
          break;
        }

        case 'BUY_DECISION': {
          const active = getActive();
          const wantBuy = decideBotBuyProperty(state, active, active.position, rng);
          state = respondBuy(state, activeId, active.position, wantBuy).state;
          matchSeconds += wantBuy ? 2.2 : 1.4;
          break;
        }

        case 'AUCTION': {
          if (!state.activeAuction) {
            state.phase = 'TURN_END';
            break;
          }
          const bidderId = state.activeAuction.nextActorId;
          const bidder = state.players.find((p) => p.id === bidderId)!;
          const bidAmount = decideBotAuctionBid(state, bidder, state.activeAuction, rng);
          if (bidAmount !== null) {
            state = auctionBid(state, bidderId, bidAmount).state;
            matchSeconds += 1.4;
          } else {
            state = auctionPass(state, bidderId).state;
            matchSeconds += 0.9;
          }
          break;
        }

        case 'CHALLENGE': {
          const ch = state.activeChallenge;
          if (!ch) {
            state.phase = 'TURN_END';
            break;
          }
          if (ch.awaitingDuelPick) {
            state = selectDuelOpponent(state, ch.ownerPlayerId).state;
            matchSeconds += 2.5;
          }
          if (state.phase === 'GAME_OVER') break;
          const refreshed = state.activeChallenge;
          if (refreshed) {
            for (const pid of refreshed.participantIds) {
              if (state.phase === 'GAME_OVER') break;
              const p = state.players.find((x) => x.id === pid)!;
              const sub = simulateBotChallengeSubmission(
                refreshed,
                pid,
                p.botDifficulty,
                new SeededRng(seed + state.eventSeq + pid.charCodeAt(4)),
              );
              state = recordChallengeSubmission(state, sub);
            }
            if (state.phase === 'GAME_OVER') break;
            const applied = applyChallengeResult(state);
            state = applied.state;
            matchSeconds += refreshed.archetype === 'gift_trap' ? 3.2 : 7.0;
          }
          break;
        }

        case 'TURN_END':
        case 'EXTRA_ROLL': {
          state = nextTurn(state).state;
          // Turn banner (~1.6s) + player notice/click pacing
          matchSeconds += 1.5;
          break;
        }

        default:
          // Unexpected phase (APPLY_RESULT etc.) — bail out to avoid a stall
          stepLimit = 0;
          break;
      }
    }

    if (state.phase === 'GAME_OVER' && state.winnerId) {
      completed++;
      totalTurns += state.turnNumber;
      totalEstimatedSeconds += matchSeconds;
      totalRolls += matchRolls;
      totalBankruptcies += state.players.filter((p) => p.bankrupt).length;
      minTurns = Math.min(minTurns, state.turnNumber);
      maxTurns = Math.max(maxTurns, state.turnNumber);
    } else {
      deadlocks++;
      if (deadlocks <= 3) {
        console.error(
          `[sim] match ${m} (seed ${seed}) stalled in phase ${state.phase} turn ${state.turnNumber}`,
        );
      }
    }
  }

  return {
    matches: matchCount,
    completed,
    deadlocks,
    avgTurns: completed > 0 ? Number((totalTurns / completed).toFixed(2)) : 0,
    minTurns: completed > 0 ? minTurns : 0,
    maxTurns,
    avgEstimatedMinutes:
      completed > 0 ? Number((totalEstimatedSeconds / completed / 60).toFixed(2)) : 0,
    avgRollsPerMatch: completed > 0 ? Number((totalRolls / completed).toFixed(2)) : 0,
    avgBankruptcies: completed > 0 ? Number((totalBankruptcies / completed).toFixed(2)) : 0,
    elapsedMs: Date.now() - startWall,
  };
}

// Run directly when executed as CLI script
const isMain = process.argv[1]?.includes('runSimulation');
if (isMain) {
  const count = Number(process.argv[2] ?? 1000);
  const summary = runBotSimulation(count);
  console.log('=== Hasil Simulasi Bot-vs-Bot DodMono ===');
  console.log(JSON.stringify(summary, null, 2));
  if (summary.deadlocks > 0) {
    process.exitCode = 1;
  }
}
