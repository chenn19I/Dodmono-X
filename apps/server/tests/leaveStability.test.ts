import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BOARD_LAYOUT,
  createInitialGameState,
  startGame,
  type CreatePlayerInput,
  type GameEvent,
  type GameState,
} from '@doodle-dash/shared';
import { LocalGameController } from '../../client/src/controllers/localGameController.js';
import { OnlineGameController } from '../../client/src/controllers/onlineGameController.js';
import { P2pRoomHost } from '../../client/src/controllers/p2pRoomHost.js';
import type { SessionCallbacks } from '../../client/src/controllers/gameTypes.js';
import type { DoodleSceneManager } from '../../client/src/scene/sceneManager.js';

type SocketListener = (...args: unknown[]) => void;

class MockSocket {
  public readonly emitted: Array<{ event: string; payload: unknown }> = [];
  public disconnected = false;
  public removedAllListeners = false;
  private readonly listeners = new Map<string, Set<SocketListener>>();

  public on(event: string, fn: SocketListener): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return this;
  }

  public emit(event: string, payload?: unknown): this {
    this.emitted.push({ event, payload });
    return this;
  }

  public trigger(event: string, ...args: unknown[]): void {
    for (const fn of this.listeners.get(event) ?? []) {
      fn(...args);
    }
  }

  public removeAllListeners(): this {
    this.removedAllListeners = true;
    this.listeners.clear();
    return this;
  }

  public disconnect(): this {
    this.disconnected = true;
    return this;
  }
}

const mockSockets: MockSocket[] = [];

vi.mock('socket.io-client', () => ({
  io: () => {
    const s = new MockSocket();
    mockSockets.push(s);
    return s;
  },
}));

function createMockScene(): DoodleSceneManager & {
  abortedCount: number;
  cancelledShakeCount: number;
} {
  const mock = {
    abortedCount: 0,
    cancelledShakeCount: 0,
    syncPlayersFromState: vi.fn(),
    startOptimisticDiceShake: vi.fn(),
    cancelOptimisticDiceShake: vi.fn(() => {
      mock.cancelledShakeCount += 1;
    }),
    setCameraMode: vi.fn(),
    focusTile: vi.fn(),
    abortAnimationsOnExit: vi.fn(() => {
      mock.abortedCount += 1;
    }),
    setShowcaseMode: vi.fn(),
    setExternalPause: vi.fn(),
    setPreferredCameraMode: vi.fn(),
    setSpeedChangeCallback: vi.fn(),
    setDebugStatsCallback: vi.fn(),
    hasActiveAnimation: vi.fn(() => false),
    skipCurrentAnimation: vi.fn(),
    enqueueEvents: vi.fn(async () => {}),
    toggleSpeedUp: vi.fn(),
  };
  return mock as unknown as DoodleSceneManager & {
    abortedCount: number;
    cancelledShakeCount: number;
  };
}

function makeDeferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function makeLocalPlayers(): CreatePlayerInput[] {
  return [
    { id: 'p1', name: 'Mochi', pawn: 'kucing', color: 'pink', accessory: 'none', isBot: false },
    { id: 'p2', name: 'Koko', pawn: 'kodok', color: 'mint', accessory: 'none', isBot: false },
  ];
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mockSockets.length = 0;
});

describe('Leave flow & double-leave stability', () => {
  it('LocalGameController ignores post-leave animation completion and challenge callbacks and handles double leave', async () => {
    vi.useFakeTimers();

    const deferredEvents = makeDeferred();
    let holdNextEvents = false;
    let exitedCount = 0;
    const postLeaveCallbacks: string[] = [];
    let left = false;

    const scene = createMockScene();
    const callbacks: SessionCallbacks = {
      onStateChange: () => {
        if (left) postLeaveCallbacks.push('onStateChange');
      },
      onEvents: async () => {
        if (holdNextEvents) {
          await deferredEvents.promise;
        }
      },
      onChallengePrompt: () => {
        if (left) postLeaveCallbacks.push('onChallengePrompt');
      },
      onChallengeStamp: () => {
        if (left) postLeaveCallbacks.push('onChallengeStamp');
      },
      onChallengeClose: () => {
        if (left) postLeaveCallbacks.push('onChallengeClose');
      },
      onEmote: () => {
        if (left) postLeaveCallbacks.push('onEmote');
      },
      onError: () => {
        if (left) postLeaveCallbacks.push('onError');
      },
      onTurnBanner: () => {
        if (left) postLeaveCallbacks.push('onTurnBanner');
      },
      onExitToMenu: () => {
        exitedCount += 1;
      },
    };

    const ctrl = new LocalGameController('local', makeLocalPlayers(), scene, callbacks, 'klasik');

    // Start rolling with held onEvents promise so resolveLandedTile is awaiting animation
    holdNextEvents = true;
    ctrl.rollDice(3);
    await vi.advanceTimersByTimeAsync(400);

    // First leave while animation is in flight
    left = true;
    ctrl.leave();
    // Second leave press must remain a safe idempotent no-op
    ctrl.leave();

    expect(exitedCount).toBe(1);
    expect(scene.cancelledShakeCount).toBeGreaterThanOrEqual(1);

    // Resolve stale animation & drain all timers (turn timer, challenge timer, stamp timer)
    deferredEvents.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(35_000);

    expect(postLeaveCallbacks).toEqual([]);
  });

  it('LocalGameController cancels challenge stamp delay cleanly when leaving mid-stamp', async () => {
    vi.useFakeTimers();

    let exited = false;
    let promptedChallengeId: string | null = null;
    const postLeaveCalls: string[] = [];

    const scene = createMockScene();
    const callbacks: SessionCallbacks = {
      onStateChange: () => {
        if (exited) postLeaveCalls.push('onStateChange');
      },
      onEvents: async () => {},
      onChallengePrompt: (_ch, pid) => {
        if (exited) {
          postLeaveCalls.push('onChallengePrompt');
          return;
        }
        promptedChallengeId = pid;
      },
      onChallengeStamp: () => {
        if (exited) postLeaveCalls.push('onChallengeStamp');
      },
      onChallengeClose: () => {
        if (exited) postLeaveCalls.push('onChallengeClose');
      },
      onEmote: () => {},
      onError: () => {
        if (exited) postLeaveCalls.push('onError');
      },
      onTurnBanner: () => {
        if (exited) postLeaveCalls.push('onTurnBanner');
      },
      onExitToMenu: () => {
        exited = true;
      },
    };

    const ctrl = new LocalGameController('local', makeLocalPlayers(), scene, callbacks, 'klasik');
    ctrl.debugTriggerArchetype('quick_quiz');
    await Promise.resolve();
    expect(promptedChallengeId).toBeTruthy();

    ctrl.submitChallenge({
      playerId: promptedChallengeId!,
      claimedSuccess: true,
      score: 100,
      inputLog: { startedAt: 0, completedAt: 500 },
    });

    // Leave mid-1250ms challenge stamp timer
    await vi.advanceTimersByTimeAsync(300);
    ctrl.leave();
    ctrl.leave();

    expect(exited).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(postLeaveCalls).toEqual([]);
  });

  it('OnlineGameController suppresses stale socket callbacks and double leave cleanly', async () => {
    vi.useFakeTimers();

    const deferredAnim = makeDeferred();
    let holdAnim = false;
    let exitedCount = 0;
    const postLeaveCalls: string[] = [];
    let left = false;

    const scene = createMockScene();
    const callbacks: SessionCallbacks = {
      onStateChange: () => {
        if (left) postLeaveCalls.push('onStateChange');
      },
      onRoomState: () => {
        if (left) postLeaveCalls.push('onRoomState');
      },
      onEvents: async () => {
        if (holdAnim) await deferredAnim.promise;
      },
      onChallengePrompt: () => {
        if (left) postLeaveCalls.push('onChallengePrompt');
      },
      onChallengeStamp: () => {
        if (left) postLeaveCalls.push('onChallengeStamp');
      },
      onChallengeClose: () => {
        if (left) postLeaveCalls.push('onChallengeClose');
      },
      onEmote: () => {
        if (left) postLeaveCalls.push('onEmote');
      },
      onError: () => {
        if (left) postLeaveCalls.push('onError');
      },
      onTurnBanner: () => {
        if (left) postLeaveCalls.push('onTurnBanner');
      },
      onExitToMenu: () => {
        exitedCount += 1;
      },
    };

    const ctrl = new OnlineGameController(scene, callbacks);
    vi.spyOn(ctrl as unknown as { resolvePreferredTransport: () => Promise<'socketio'> }, 'resolvePreferredTransport')
      .mockResolvedValue('socketio');

    ctrl.joinRoom('ABCD', 'Mochi', 'kucing', 'pink');
    await Promise.resolve();
    await Promise.resolve();

    const sock = mockSockets[0];
    expect(sock).toBeDefined();

    const sampleState = startGame(
      createInitialGameState({
        matchSeed: 1,
        board: BOARD_LAYOUT,
        players: [
          { id: 'p1', name: 'Mochi', pawn: 'kucing', color: 'pink' },
          { id: 'p2', name: 'Koko', pawn: 'kodok', color: 'mint', isBot: true },
        ],
      }),
    ).state;

    sock.trigger('room:joined', {
      roomCode: 'ABCD',
      playerId: 'p1',
      reconnectToken: 'tok1',
      reconnected: false,
      gameState: sampleState,
    });

    // Enqueue events containing ChallengeStarted while animation promise stays pending
    holdAnim = true;
    const challengeEv: GameEvent = {
      type: 'ChallengeStarted',
      seq: 2,
      challenge: {
        tileId: 7,
        archetype: 'quick_quiz',
        mode: 'solo',
        difficulty: 1,
        title: 'Quiz',
        flavorText: 'Test',
        seed: 9,
        params: {},
        reward: { money: 300, bonusType: 'none' },
        penalty: { type: 'none' },
        ownerPlayerId: 'p1',
        participantIds: ['p1'],
        submissions: {},
        deadlineAt: Date.now() + 8000,
        durationMs: 8000,
      },
    };
    sock.trigger('game:events', {
      turnNumber: 1,
      events: [challengeEv],
      activeChallenge: challengeEv.challenge,
      state: { ...sampleState, phase: 'CHALLENGE', activeChallenge: challengeEv.challenge },
    });

    // Leave while events batch is still awaiting onEvents
    left = true;
    ctrl.leave();
    ctrl.leave();

    expect(exitedCount).toBe(1);
    expect(sock.removedAllListeners).toBe(true);
    expect(sock.disconnected).toBe(true);
    expect(sock.emitted.filter((e) => e.event === 'room:leave')).toHaveLength(1);

    // Late server events and delayed animation completion must do nothing
    deferredAnim.resolve();
    await Promise.resolve();
    await Promise.resolve();
    sock.trigger('game:sync', { state: sampleState });
    sock.trigger('challenge:begin', { challenge: challengeEv.challenge });

    expect(postLeaveCalls).toEqual([]);
  });

  it('P2pRoomHost keeps turn progression alive when peer leaves during TILE_CHECK', async () => {
    vi.useFakeTimers();

    let latestState: GameState | null = null;
    const host = new P2pRoomHost({
      roomCode: 'LV99',
      hostPeerId: 'peer_host',
      hostCreate: {
        playerName: 'Host',
        pawn: 'kucing',
        color: 'pink',
        accessory: 'none',
      },
      delayScale: 0.01,
      allowDebugDice: true,
      emit: (event, payload) => {
        if (event === 'game:started') {
          latestState = (payload as { state: GameState }).state;
        }
        if (event === 'game:events') {
          const p = payload as { state?: GameState };
          if (p.state) latestState = p.state;
        }
        if (event === 'game:sync') {
          latestState = (payload as { state: GameState }).state;
        }
      },
    });

    host.handlePeerMessage('peer_guest', 'rpc:join', {
      roomCode: 'LV99',
      playerName: 'Guest',
      pawn: 'kodok',
      color: 'mint',
    });
    host.handlePeerMessage('peer_guest', 'player:ready', { ready: true });
    host.handlePeerMessage('peer_host', 'game:start', {});

    expect(latestState).not.toBeNull();
    const activeId = latestState!.turnOrder[latestState!.currentTurnIndex];
    const activePeer = activeId === host.hostPlayerId ? 'peer_host' : 'peer_guest';

    // Roll 4 -> lands host on tile 5 (Tax Rp1.000 -> deterministic TURN_END -> TILE_CHECK)
    host.handlePeerMessage(activePeer, 'turn:roll', { forcedDice: 4 });
    expect(latestState!.phase).toBe('TILE_CHECK');

    // Guest leaves right in the middle of TILE_CHECK before tile timer resolves!
    host.handlePeerMessage('peer_guest', 'rpc:leave', {});

    // Host must finish TILE_CHECK, resolve challenge/turn, and advance cleanly without freezing
    await vi.advanceTimersByTimeAsync(1500);
    expect(host.getGameState()!.phase).not.toBe('TILE_CHECK');
    expect(host.getGameState()!.turnNumber).toBeGreaterThanOrEqual(2);

    host.dispose();
  });

  it('OnlineGameController marks itself disposed on room:closed so late events or extra leave stay safe', async () => {
    vi.useFakeTimers();

    let exitCount = 0;
    const errors: string[] = [];
    let left = false;
    const postCloseCallbacks: string[] = [];

    const scene = createMockScene();
    const ctrl = new OnlineGameController(scene, {
      onStateChange: () => {
        if (left) postCloseCallbacks.push('onStateChange');
      },
      onRoomState: () => {
        if (left) postCloseCallbacks.push('onRoomState');
      },
      onEvents: async () => {},
      onChallengePrompt: () => {
        if (left) postCloseCallbacks.push('onChallengePrompt');
      },
      onChallengeStamp: () => {},
      onChallengeClose: () => {},
      onEmote: () => {},
      onError: (msg) => {
        if (left) postCloseCallbacks.push(`onError:${msg}`);
        errors.push(msg);
      },
      onTurnBanner: () => {},
      onExitToMenu: () => {
        exitCount += 1;
      },
    });

    vi.spyOn(
      ctrl as unknown as {
        resolvePreferredTransport: () => Promise<'relay'>;
      },
      'resolvePreferredTransport',
    ).mockResolvedValue('relay');

    // Simulate relay server broadcast of room:closed
    (
      ctrl as unknown as { handleServerBroadcast: (event: string, payload: unknown) => void }
    ).handleServerBroadcast('room:closed', { reason: 'Host menutup room.' });

    left = true;
    // Extra leave press or late broadcast must not re-fire callbacks
    ctrl.leave();
    (
      ctrl as unknown as { handleServerBroadcast: (event: string, payload: unknown) => void }
    ).handleServerBroadcast('room:state', { roomCode: 'ABCD', players: [], inGame: false, rulePreset: 'klasik', hostPlayerId: 'p1' });

    expect(errors).toEqual(['Host menutup room.']);
    expect(exitCount).toBe(1);
    expect(postCloseCallbacks).toEqual([]);
  });

  it('P2pRoomHost keeps turn progression alive when peer leaves during TURN_END', async () => {
    vi.useFakeTimers();

    const host = new P2pRoomHost({
      roomCode: 'LV88',
      hostPeerId: 'peer_host',
      hostCreate: {
        playerName: 'Host',
        pawn: 'kucing',
        color: 'pink',
        accessory: 'none',
      },
      delayScale: 1,
      allowDebugDice: true,
      emit: () => {},
    });

    host.handlePeerMessage('peer_guest', 'rpc:join', {
      roomCode: 'LV88',
      playerName: 'Guest',
      pawn: 'kodok',
      color: 'mint',
    });
    host.handlePeerMessage('peer_guest', 'player:ready', { ready: true });
    host.handlePeerMessage('peer_host', 'game:start', {});

    // Host rolls 3 -> lands on tile 4 (Gang Mawar -> TILE_CHECK)
    host.handlePeerMessage('peer_host', 'turn:roll', { forcedDice: 3 });
    expect(host.getGameState()!.phase).toBe('TILE_CHECK');

    // Advance past TILE_CHECK (520ms) into BUY_DECISION, then buy property so phase becomes TURN_END!
    await vi.advanceTimersByTimeAsync(530);
    expect(host.getGameState()!.phase).toBe('BUY_DECISION');
    host.handlePeerMessage('peer_host', 'property:respond_buy', {
      tileId: 4,
      buy: true,
    });
    expect(host.getGameState()!.phase).toBe('TURN_END');
    const turnBeforeLeave = host.getGameState()!.turnNumber;

    // Guest disconnects/leaves right during TURN_END
    host.handlePeerMessage('peer_guest', 'rpc:leave', {});

    // Must still advance cleanly to next turn instead of stalling in TURN_END!
    await vi.advanceTimersByTimeAsync(1500);
    expect(host.getGameState()!.turnNumber).toBeGreaterThan(turnBeforeLeave);

    host.dispose();
  });
});
