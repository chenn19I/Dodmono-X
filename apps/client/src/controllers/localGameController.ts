import {
  ARCHETYPE_REGISTRY,
  BOARD_LAYOUT,
  PAWN_META,
  SeededRng,
  TILES,
  applyChallengeResult,
  applyItem,
  auctionBid as engineAuctionBid,
  auctionPass as engineAuctionPass,
  buildGroupHouse as engineBuildGroupHouse,
  buildHouse as engineBuildHouse,
  buyStarItem as engineBuyStarItem,
  chooseBotGoldenDiceIndex,
  chooseDice,
  createInitialGameState,
  decideBotAuctionBid,
  decideBotBuildHouse,
  decideBotBuyProperty,
  decideBotJailAction,
  decideBotPreRollItemIndex,
  decideBotTradeResponse,
  hashSeed,
  mortgageProperty as engineMortgageProperty,
  nextTurn,
  payJailFine as enginePayJailFine,
  proposeTrade as engineProposeTrade,
  recordChallengeSubmission,
  resolveTile,
  respondBuy as engineRespondBuy,
  respondTrade as engineRespondTrade,
  rollDice,
  selectDuelOpponent,
  sellHouse as engineSellHouse,
  shouldBotBuyStarItem,
  simulateBotChallengeSubmission,
  startGame,
  unmortgageProperty as engineUnmortgageProperty,
  useJailCard as engineUseJailCard,
  type BotDifficulty,
  type ChallengeArchetype,
  type ChallengeSubmission,
  type CreatePlayerInput,
  type EmoteId,
  type GameModePreset,
  type GameState,
  type ItemType,
  type Tile,
  type TradeProposalInput,
} from '@doodle-dash/shared';
import type { DoodleSceneManager } from '../scene/sceneManager.js';
import type { GameSessionController, SessionCallbacks } from './gameTypes.js';

export class LocalGameController implements GameSessionController {
  public readonly mode: 'local' | 'bot';
  private state: GameState;
  private readonly initialPlayers: CreatePlayerInput[];
  private readonly rulePreset: GameModePreset;
  private readonly callbacks: SessionCallbacks;
  private readonly scene: DoodleSceneManager;
  private busy = false;
  private disposed = false;
  private hotSeatParticipantIdx = 0;
  private pendingLocalParticipants: string[] = [];
  private turnTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  private challengeTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  private readonly pendingTimers = new Set<ReturnType<typeof globalThis.setTimeout>>();
  private readonly pendingResolvers = new Set<() => void>();

  constructor(
    mode: 'local' | 'bot',
    players: CreatePlayerInput[],
    scene: DoodleSceneManager,
    callbacks: SessionCallbacks,
    rulePreset: GameModePreset = 'klasik',
  ) {
    this.mode = mode;
    this.initialPlayers = players;
    this.rulePreset = rulePreset;
    this.scene = scene;
    this.callbacks = callbacks;

    const seed = Math.floor(Math.random() * 1_000_000_000);
    const init = createInitialGameState({
      matchSeed: seed,
      board: BOARD_LAYOUT,
      players,
      rulePreset,
    });
    const started = startGame(init, Date.now() + 30_000);
    this.state = started.state;
    this.callbacks.onStateChange(this.state);
    this.scene.syncPlayersFromState(this.state);
    void this.handleBeginTurn();
  }

  public getState(): GameState | null {
    return this.state;
  }

  public getLocalPlayerId(): string | null {
    if (this.state.phase === 'CHALLENGE' && this.pendingLocalParticipants.length > 0) {
      return this.pendingLocalParticipants[this.hotSeatParticipantIdx] ?? null;
    }
    if (this.state.phase === 'TRADE_OFFER' && this.state.pendingTrade) {
      const target = this.state.players.find((p) => p.id === this.state.pendingTrade!.targetId);
      if (target && !target.isBot) return target.id;
    }
    if (this.state.phase === 'AUCTION' && this.state.activeAuction) {
      const actor = this.state.players.find((p) => p.id === this.state.activeAuction!.nextActorId);
      if (actor && !actor.isBot) return actor.id;
    }
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const active = this.state.players.find((p) => p.id === activeId);
    if (active && !active.isBot) return active.id;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman?.id ?? null;
  }

  public isSpectator(): boolean {
    return false;
  }

  private scheduleTimeout(fn: () => void, ms: number): ReturnType<typeof globalThis.setTimeout> {
    const id = globalThis.setTimeout(() => {
      this.pendingTimers.delete(id);
      if (this.disposed) return;
      fn();
    }, ms);
    this.pendingTimers.add(id);
    return id;
  }

  private waitDelay(ms: number): Promise<void> {
    if (this.disposed) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        this.pendingResolvers.delete(done);
        globalThis.clearTimeout(id);
        this.pendingTimers.delete(id);
        resolve();
      };
      const id = globalThis.setTimeout(done, ms);
      this.pendingTimers.add(id);
      this.pendingResolvers.add(done);
    });
  }

  private clearTimers(): void {
    if (this.turnTimerId !== null) globalThis.clearTimeout(this.turnTimerId);
    if (this.challengeTimerId !== null) globalThis.clearTimeout(this.challengeTimerId);
    this.turnTimerId = null;
    this.challengeTimerId = null;
    for (const id of this.pendingTimers) {
      globalThis.clearTimeout(id);
    }
    this.pendingTimers.clear();
    for (const resolve of this.pendingResolvers) {
      resolve();
    }
    this.pendingResolvers.clear();
  }

  private async handleBeginTurn(): Promise<void> {
    if (this.disposed || this.state.phase === 'GAME_OVER') return;
    this.clearTimers();
    this.busy = false;

    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const active = this.state.players.find((p) => p.id === activeId)!;
    this.state.turnDeadlineAt = active.isBot ? null : Date.now() + 45_000;
    this.callbacks.onTurnBanner(active.name);
    this.callbacks.onStateChange(this.state);

    if (active.isBot) {
      this.turnTimerId = this.scheduleTimeout(() => {
        this.performBotTurn(active.id);
      }, 1450);
    } else {
      // 45s comfortable tabletop turn timeout auto-roll
      this.turnTimerId = this.scheduleTimeout(() => {
        if (this.state.phase === 'TURN_BEGIN' && !this.busy) {
          this.rollDice();
        }
      }, 45_000);
    }
  }

  private performBotTurn(botId: string): void {
    if (this.disposed || this.state.phase !== 'TURN_BEGIN') return;
    const rng = new SeededRng(hashSeed(this.state.matchSeed, this.state.eventSeq + 1, 'bot_loc_item'));
    const curBot = this.state.players.find((p) => p.id === botId)!;

    if (curBot.jailTurns > 0) {
      const jAct = decideBotJailAction(this.state, curBot, rng);
      if (jAct === 'pay') this.payJailFine();
      else if (jAct === 'card') this.useJailCard();
    }

    let builds = 0;
    while (this.state.phase === 'TURN_BEGIN' && builds < 6) {
      const latestBot = this.state.players.find((p) => p.id === botId)!;
      const bTile = decideBotBuildHouse(this.state, latestBot);
      if (bTile === null) break;
      this.buildHouse(bTile);
      builds++;
    }

    const shopBot = this.state.players.find((p) => p.id === botId)!;
    if (shouldBotBuyStarItem(this.state, shopBot, rng)) {
      this.buyStarItem();
    }

    const updatedBot = this.state.players.find((p) => p.id === botId)!;
    if (updatedBot.items.length > 0) {
      const chosenIdx = decideBotPreRollItemIndex(this.state, updatedBot, rng);
      if (chosenIdx !== null) {
        this.useItem(chosenIdx);
      }
    }
    this.rollDice();
  }

  public buyStarItem(chosenItem?: ItemType): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineBuyStarItem(this.state, activeId, chosenItem);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal beli item');
    }
  }

  public useItem(itemIndex: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const res = applyItem(this.state, activeId, itemIndex);
    this.state = res.state;
    this.callbacks.onStateChange(this.state);
    void this.callbacks.onEvents(res.events, this.state);
  }

  public respondBuy(tileId: number, buy: boolean): void {
    if (this.disposed || this.busy || this.state.phase !== 'BUY_DECISION') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    this.busy = true;
    this.clearTimers();
    try {
      const res = engineRespondBuy(this.state, activeId, tileId, buy);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.finishDecisionStep(res.events);
    } catch (e) {
      this.busy = false;
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal merespons pembelian properti.');
      this.callbacks.onStateChange(this.state);
    }
  }

  public auctionBid(amount: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'AUCTION' || !this.state.activeAuction) return;
    const actorId = this.state.activeAuction.nextActorId;
    this.busy = true;
    this.clearTimers();
    try {
      const res = engineAuctionBid(this.state, actorId, amount);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.finishDecisionStep(res.events);
    } catch (e) {
      this.busy = false;
      this.callbacks.onError(e instanceof Error ? e.message : 'Bid lelang gagal.');
      this.callbacks.onStateChange(this.state);
    }
  }

  public auctionPass(): void {
    if (this.disposed || this.busy || this.state.phase !== 'AUCTION' || !this.state.activeAuction) return;
    const actorId = this.state.activeAuction.nextActorId;
    this.busy = true;
    this.clearTimers();
    try {
      const res = engineAuctionPass(this.state, actorId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.finishDecisionStep(res.events);
    } catch (e) {
      this.busy = false;
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal pass lelang.');
      this.callbacks.onStateChange(this.state);
    }
  }

  public buildHouse(tileId: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineBuildHouse(this.state, activeId, tileId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal membangun rumah.');
    }
  }

  public buildGroup(groupId: string): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineBuildGroupHouse(this.state, activeId, groupId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal membangun 1 grup.');
    }
  }

  public sellHouse(tileId: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineSellHouse(this.state, activeId, tileId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal menjual rumah.');
    }
  }

  public mortgageProperty(tileId: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineMortgageProperty(this.state, activeId, tileId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal menggadaikan properti.');
    }
  }

  public unmortgageProperty(tileId: number): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineUnmortgageProperty(this.state, activeId, tileId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal menebus hipotek.');
    }
  }

  public payJailFine(): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = enginePayJailFine(this.state, activeId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal bayar denda penjara.');
    }
  }

  public useJailCard(): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    try {
      const res = engineUseJailCard(this.state, activeId);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state);
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal pakai Kartu Bebas.');
    }
  }

  public proposeTrade(proposal: TradeProposalInput): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    this.clearTimers();
    try {
      const res = engineProposeTrade(this.state, activeId, proposal, Date.now());
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state).then(() => {
        if (!this.disposed) this.scheduleMonopolyPhase();
      });
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal mengajukan trade.');
    }
  }

  public respondTrade(accept: boolean): void {
    if (this.disposed || this.busy || this.state.phase !== 'TRADE_OFFER' || !this.state.pendingTrade) return;
    const targetId = this.state.pendingTrade.targetId;
    const actor = this.state.players.find((p) => p.id === targetId);
    const responderId = actor && !actor.isBot ? targetId : this.state.pendingTrade.proposerId;
    this.clearTimers();
    try {
      const res = engineRespondTrade(this.state, responderId, accept);
      this.state = res.state;
      this.callbacks.onStateChange(this.state);
      void this.callbacks.onEvents(res.events, this.state).then(() => {
        if (!this.disposed && this.state.phase === 'TURN_BEGIN') {
          this.busy = false;
          const activeId = this.state.turnOrder[this.state.currentTurnIndex];
          const active = this.state.players.find((p) => p.id === activeId);
          if (active && !active.isBot) {
            this.turnTimerId = this.scheduleTimeout(() => {
              if (this.state.phase === 'TURN_BEGIN' && !this.busy) this.rollDice();
            }, 30_000);
          }
        }
      });
    } catch (e) {
      this.callbacks.onError(e instanceof Error ? e.message : 'Gagal merespons trade.');
    }
  }

  private async finishDecisionStep(events: Parameters<SessionCallbacks['onEvents']>[0]): Promise<void> {
    if (this.disposed) return;
    await this.callbacks.onEvents(events, this.state);
    if (this.disposed) return;
    if (this.state.phase === 'GAME_OVER') {
      this.busy = false;
      this.callbacks.onStateChange(this.state);
      return;
    }
    if (this.state.phase === 'TURN_END' || this.state.phase === 'EXTRA_ROLL') {
      await this.advanceToNextTurn();
      return;
    }
    this.busy = false;
    this.scheduleMonopolyPhase();
  }

  private scheduleMonopolyPhase(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.busy = false;
    this.callbacks.onStateChange(this.state);

    if (this.state.phase === 'TRADE_OFFER' && this.state.pendingTrade) {
      const tr = this.state.pendingTrade;
      const target = this.state.players.find((p) => p.id === tr.targetId);
      if (target?.isBot) {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.disposed || this.state.phase !== 'TRADE_OFFER' || !this.state.pendingTrade) return;
          const t = this.state.players.find((p) => p.id === this.state.pendingTrade!.targetId)!;
          const rng = new SeededRng(hashSeed(this.state.matchSeed, this.state.eventSeq + 1, 'loc_trade'));
          const accept = decideBotTradeResponse(this.state, t, this.state.pendingTrade, rng);
          const res = engineRespondTrade(this.state, t.id, accept);
          this.state = res.state;
          this.callbacks.onStateChange(this.state);
          void this.callbacks.onEvents(res.events, this.state);
        }, 1250);
      } else {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.state.phase === 'TRADE_OFFER') this.respondTrade(false);
        }, 28_000);
      }
      return;
    }

    if (this.state.phase === 'BUY_DECISION') {
      const activeId = this.state.turnOrder[this.state.currentTurnIndex];
      const active = this.state.players.find((p) => p.id === activeId)!;
      if (active.isBot) {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.disposed || this.state.phase !== 'BUY_DECISION') return;
          const rng = new SeededRng(hashSeed(this.state.matchSeed, this.state.eventSeq + 1, 'loc_buy'));
          const want = decideBotBuyProperty(this.state, active, active.position, rng);
          this.respondBuy(active.position, want);
        }, 1150);
      } else {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.state.phase === 'BUY_DECISION') this.respondBuy(active.position, false);
        }, 28_000);
      }
      return;
    }

    if (this.state.phase === 'AUCTION' && this.state.activeAuction) {
      const auc = this.state.activeAuction;
      const actor = this.state.players.find((p) => p.id === auc.nextActorId)!;
      if (actor.isBot) {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.disposed || this.state.phase !== 'AUCTION' || !this.state.activeAuction) return;
          const rng = new SeededRng(hashSeed(this.state.matchSeed, this.state.eventSeq + 1, 'loc_auc'));
          const bid = decideBotAuctionBid(this.state, actor, this.state.activeAuction, rng);
          if (bid !== null) this.auctionBid(bid);
          else this.auctionPass();
        }, 900);
      } else {
        this.turnTimerId = this.scheduleTimeout(() => {
          if (this.state.phase === 'AUCTION') this.auctionPass();
        }, 20_000);
      }
    }
  }

  public rollDice(forcedDice?: number | [number, number]): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    this.clearTimers();
    this.busy = true;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const active = this.state.players.find((p) => p.id === activeId)!;

    this.scene.startOptimisticDiceShake(activeId);

    this.scheduleTimeout(async () => {
      if (this.disposed) return;
      try {
        const rolled = rollDice(this.state, activeId, forcedDice);
        this.state = rolled.state;
        this.callbacks.onStateChange(this.state);
        await this.callbacks.onEvents(rolled.events, this.state);
        if (this.disposed) return;

        if (this.state.phase === 'ROLL') {
          this.busy = false;
          this.callbacks.onStateChange(this.state);
          if (active.isBot) {
            const vals = this.state.pendingRoll?.diceValues ?? [1, 1];
            const choiceIdx = chooseBotGoldenDiceIndex(this.state, active, vals);
            this.scheduleTimeout(() => {
              this.selectDice(choiceIdx);
            }, 1050);
          } else {
            this.turnTimerId = this.scheduleTimeout(() => {
              if (this.state.phase === 'ROLL') {
                this.selectDice(0);
              }
            }, 18_000);
          }
          return;
        }

        await this.proceedAfterRoll();
      } catch (err) {
        this.busy = false;
        this.scene.cancelOptimisticDiceShake();
        if (!this.disposed) {
          this.callbacks.onStateChange(this.state);
          this.callbacks.onError(err instanceof Error ? err.message : 'Failed to roll dice.');
        }
      }
    }, 360);
  }

  public selectDice(choiceIndex: 0 | 1): void {
    if (this.disposed || this.busy || this.state.phase !== 'ROLL') return;
    this.busy = true;
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    void (async () => {
      try {
        const chosen = chooseDice(this.state, activeId, choiceIndex);
        this.state = chosen.state;
        this.callbacks.onStateChange(this.state);
        await this.callbacks.onEvents(chosen.events, this.state);
        if (this.disposed) return;
        await this.proceedAfterRoll();
      } catch (err) {
        this.busy = false;
        if (!this.disposed) {
          this.callbacks.onStateChange(this.state);
          this.callbacks.onError(err instanceof Error ? err.message : 'Failed to choose dice.');
        }
      }
    })();
  }

  private async proceedAfterRoll(): Promise<void> {
    if (this.disposed) return;
    if (this.state.phase === 'GAME_OVER') {
      this.busy = false;
      this.callbacks.onStateChange(this.state);
      return;
    }
    if (this.state.phase === 'TURN_END' || this.state.phase === 'EXTRA_ROLL') {
      await this.advanceToNextTurn();
      return;
    }
    if (this.state.phase === 'TILE_CHECK') {
      await this.resolveLandedTile();
      return;
    }
    this.busy = false;
    this.callbacks.onStateChange(this.state);
  }

  private async resolveLandedTile(customTiles?: Tile[]): Promise<void> {
    if (this.disposed) return;
    const res = resolveTile(this.state, customTiles ?? TILES, Date.now());
    this.state = res.state;
    this.callbacks.onStateChange(this.state);
    await this.callbacks.onEvents(res.events, this.state);
    if (this.disposed) return;

    if (this.state.phase === 'CHALLENGE' && this.state.activeChallenge) {
      const ch = this.state.activeChallenge;
      this.scene.setCameraMode('challenge');
      this.scene.focusTile(ch.tileId);

      // Simulate bot participants
      for (const pid of ch.participantIds) {
        const p = this.state.players.find((x) => x.id === pid);
        if (p?.isBot) {
          const sub = simulateBotChallengeSubmission(
            ch,
            pid,
            p.botDifficulty,
            new SeededRng(hashSeed(ch.seed, pid, 'bot_loc')),
          );
          this.state = recordChallengeSubmission(this.state, sub);
        }
      }

      this.pendingLocalParticipants = ch.participantIds.filter((pid) => {
        const p = this.state.players.find((x) => x.id === pid);
        return p && !p.isBot;
      });
      this.hotSeatParticipantIdx = 0;

      if (this.pendingLocalParticipants.length === 0) {
        // Pure bot turn: show live watch banner briefly, then resolve once with the authoritative outcome
        this.scheduleTimeout(() => {
          void this.finishChallengeAndAdvance();
        }, 950);
      } else {
        this.busy = false;
        this.promptNextHumanParticipant();
      }
      return;
    }

    if (this.state.phase === 'GAME_OVER') {
      this.busy = false;
      this.callbacks.onStateChange(this.state);
      return;
    }

    if (this.state.phase === 'BUY_DECISION' || this.state.phase === 'AUCTION') {
      this.scheduleMonopolyPhase();
      return;
    }

    await this.advanceToNextTurn();
  }

  private promptNextHumanParticipant(): void {
    if (this.disposed) return;
    const ch = this.state.activeChallenge;
    if (!ch) return;
    const pid = this.pendingLocalParticipants[this.hotSeatParticipantIdx];
    this.callbacks.onStateChange(this.state);
    this.callbacks.onChallengePrompt(ch, pid);

    if (this.challengeTimerId !== null) {
      globalThis.clearTimeout(this.challengeTimerId);
      this.pendingTimers.delete(this.challengeTimerId);
      this.challengeTimerId = null;
    }
    if (ch.awaitingDuelPick) {
      return;
    }
    this.challengeTimerId = this.scheduleTimeout(() => {
      if (this.state.phase !== 'CHALLENGE') return;
      this.submitChallenge({
        playerId: pid,
        claimedSuccess: false,
        score: 0,
        inputLog: { startedAt: 0, completedAt: ch.durationMs },
      });
    }, ch.durationMs + 2500);
  }

  public chooseDuelOpponent(opponentId: string): void {
    if (this.disposed) return;
    const ch = this.state.activeChallenge;
    if (!ch || ch.mode !== 'duel') return;
    this.state = selectDuelOpponent(this.state, ch.ownerPlayerId, opponentId, Date.now());
    const updated = this.state.activeChallenge!;
    const opp = updated.opponentId
      ? this.state.players.find((p) => p.id === updated.opponentId)
      : undefined;
    if (opp?.isBot) {
      this.state = recordChallengeSubmission(
        this.state,
        simulateBotChallengeSubmission(
          updated,
          opp.id,
          opp.botDifficulty,
          new SeededRng(hashSeed(updated.seed, opp.id, 'bot_loc')),
        ),
      );
    }
    this.pendingLocalParticipants = updated.participantIds.filter((pid) => {
      const p = this.state.players.find((x) => x.id === pid);
      return p && !p.isBot;
    });
    this.hotSeatParticipantIdx = 0;
    this.promptNextHumanParticipant();
  }

  public submitChallenge(submission: ChallengeSubmission): void {
    if (this.disposed || this.state.phase !== 'CHALLENGE' || !this.state.activeChallenge) return;
    if (this.state.activeChallenge.submissions[submission.playerId]) return;
    if (this.challengeTimerId !== null) {
      globalThis.clearTimeout(this.challengeTimerId);
      this.pendingTimers.delete(this.challengeTimerId);
      this.challengeTimerId = null;
    }

    this.state = recordChallengeSubmission(this.state, submission);
    this.hotSeatParticipantIdx++;

    if (this.hotSeatParticipantIdx < this.pendingLocalParticipants.length) {
      this.promptNextHumanParticipant();
      return;
    }

    this.busy = true;
    void this.finishChallengeAndAdvance();
  }

  private async finishChallengeAndAdvance(): Promise<void> {
    if (this.disposed || this.state.phase !== 'CHALLENGE') return;
    const applied = applyChallengeResult(this.state);
    this.state = applied.state;

    const resolvedEv = applied.events.find((e) => e.type === 'ChallengeResolved');
    if (resolvedEv && resolvedEv.type === 'ChallengeResolved') {
      const singleHumanId =
        this.pendingLocalParticipants.length === 1 ? this.pendingLocalParticipants[0] : null;
      const focusOut = singleHumanId
        ? resolvedEv.outcomes.find((o) => o.playerId === singleHumanId)
        : resolvedEv.outcomes.find((o) => o.playerId === resolvedEv.ownerPlayerId);
      const ownerOut = resolvedEv.outcomes.find((o) => o.playerId === resolvedEv.ownerPlayerId);
      this.callbacks.onChallengeStamp(
        Boolean((focusOut ?? ownerOut)?.success),
        resolvedEv.serverSummaryText,
      );
      await this.waitDelay(1250);
      if (this.disposed) return;
    }

    this.callbacks.onChallengeClose();
    this.scene.setCameraMode(this.scene.getPreferredCameraMode());
    this.callbacks.onStateChange(this.state);
    await this.callbacks.onEvents(applied.events, this.state);
    if (this.disposed) return;

    if (this.state.phase === 'GAME_OVER') {
      this.busy = false;
      this.callbacks.onStateChange(this.state);
      return;
    }

    if (this.state.phase === 'BUY_DECISION' || this.state.phase === 'AUCTION') {
      this.scheduleMonopolyPhase();
      return;
    }

    await this.advanceToNextTurn();
  }

  private async advanceToNextTurn(): Promise<void> {
    if (this.disposed) return;
    await this.waitDelay(550);
    if (this.disposed) return;
    const nxt = nextTurn(this.state, Date.now() + 45_000);
    this.state = nxt.state;
    this.callbacks.onStateChange(this.state);
    await this.callbacks.onEvents(nxt.events, this.state);
    if (this.disposed) return;
    this.busy = false;
    void this.handleBeginTurn();
  }

  public sendEmote(emoteId: EmoteId): void {
    if (this.disposed) return;
    const pid = this.getLocalPlayerId() ?? this.state.turnOrder[this.state.currentTurnIndex];
    this.callbacks.onEmote(pid, emoteId);
  }

  public rematch(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.busy = false;
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const init = createInitialGameState({
      matchSeed: seed,
      board: BOARD_LAYOUT,
      players: this.initialPlayers,
      rulePreset: this.rulePreset,
    });
    const started = startGame(init, Date.now() + 30_000);
    this.state = started.state;
    this.scene.setCameraMode(this.scene.getPreferredCameraMode());
    this.scene.syncPlayersFromState(this.state);
    this.callbacks.onStateChange(this.state);
    void this.handleBeginTurn();
  }

  public leave(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimers();
    this.scene.cancelOptimisticDiceShake();
    this.callbacks.onExitToMenu();
  }

  public debugJumpToTile(tileId: number): void {
    if (this.disposed || this.busy) return;
    const clamped = Math.max(1, Math.min(40, tileId));
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const active = this.state.players.find((p) => p.id === activeId)!;
    active.position = clamped;
    this.scene.syncPlayersFromState(this.state);
    this.callbacks.onStateChange(this.state);
  }

  public debugTriggerArchetype(archetype: ChallengeArchetype): void {
    if (this.disposed || this.busy || this.state.phase !== 'TURN_BEGIN') return;
    this.busy = true;
    this.state.phase = 'TILE_CHECK';
    const activeId = this.state.turnOrder[this.state.currentTurnIndex];
    const active = this.state.players.find((p) => p.id === activeId)!;
    if (active.position === 1) active.position = 2;

    const spec = ARCHETYPE_REGISTRY[archetype];
    const fakeParams = spec.buildParams(new SeededRng(Date.now()), 2, active.position);
    const customTiles: Tile[] = TILES.map((t) =>
      t.id === active.position
        ? {
            ...t,
            kind: 'challenge',
            archetype,
            mode: archetype === 'quick_duel' ? 'duel' : 'solo',
            params: { ...fakeParams, __forceArchetype: true },
          }
        : t,
    );
    void this.resolveLandedTile(customTiles);
  }
}

export function buildBotPlayers(
  humanName: string,
  humanPawn: CreatePlayerInput['pawn'],
  humanColor: CreatePlayerInput['color'],
  botCount: number,
  difficulty: BotDifficulty,
  humanAccessory: CreatePlayerInput['accessory'] = 'none',
): CreatePlayerInput[] {
  const pawns = ['kucing', 'kodok', 'bebek', 'panda', 'dino', 'jamur'] as const;
  const colors = ['pink', 'kuning', 'mint', 'biru', 'oranye', 'ungu'] as const;
  const botAccessories = ['glasses', 'scarf', 'flower', 'backpack', 'headset', 'crown'] as const;
  const availPawns = pawns.filter((p) => p !== humanPawn);
  const availColors = colors.filter((c) => c !== humanColor);
  const diffLabel = difficulty === 'juara' ? 'Juara' : difficulty === 'santai' ? 'Santai' : 'Bot';

  const list: CreatePlayerInput[] = [
    {
      id: 'human_1',
      name: humanName,
      pawn: humanPawn,
      color: humanColor,
      accessory: humanAccessory,
      isBot: false,
    },
  ];
  for (let i = 0; i < botCount; i++) {
    const pawn = availPawns[i % availPawns.length];
    list.push({
      id: `bot_${i + 1}`,
      name: `${PAWN_META[pawn].shortName} (${diffLabel})`,
      pawn,
      color: availColors[i % availColors.length],
      accessory: botAccessories[i % botAccessories.length],
      isBot: true,
      botDifficulty: difficulty,
    });
  }
  return list;
}
