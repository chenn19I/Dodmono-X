import {
  ACCESSORY_META,
  ARCHETYPE_REGISTRY,
  BOARD_LAYOUT,
  ITEM_META,
  JAIL_FINE,
  MARKET_EVENT_META,
  PAWN_META,
  PLAYER_COLORS,
  PLAYABLE_TILE_ARCHETYPES,
  PROPERTIES,
  PROPERTY_GROUPS,
  SHOP_COST,
  SeededRng,
  TILES,
  ZAMA_VAULT_TILE_LABELS,
  computeNetWorth,
  formatMoneyShort,
  getActiveMarketEventId,
  getEffectiveHouseCost,
  getPlayerShopCost,
  getPropertiesInGroup,
  getPropertyAt,
  ownsFullGroup,
  previewDiceLanding,
  sanitizeUsernameOrFallback,
  validateUsername,
  type AccessoryId,
  type ActiveChallenge,
  type BotDifficulty,
  type ChallengeArchetype,
  type CreatePlayerInput,
  type EmoteId,
  type GameEvent,
  type GameModePreset,
  type GameState,
  type ItemType,
  type PawnId,
  type Player,
  type PlayerColorId,
  type RoomStatePayload,
} from '@doodle-dash/shared';
import {
  renderAuctionModal,
  renderBuyDecisionModal,
  renderIncomingTradeModal,
  renderPortfolioModal,
  renderTacticalShopModal,
  renderTileInspectorModal,
  renderTradeComposerModal,
  type TradeDraftState,
} from './monopolyModals.js';
import type { DoodleSceneManager, SceneDebugStats } from '../scene/sceneManager.js';
import { PawnPreviewStage } from '../scene/pawnPreview.js';
import type { DoodleSoundEngine } from '../audio/soundEngine.js';
import { CLIENT_CHALLENGE_RENDERERS } from '../challenges/challengeRenderer.js';
import {
  renderAccessorySvg,
  renderCountryFlagSvg,
  renderEmoteSvg,
  renderItemSvg,
  renderPawnAvatarSvg,
  renderUiIconSvg,
  type UiIconKind,
} from '../challenges/doodleIcons.js';
import { LocalGameController, buildBotPlayers } from '../controllers/localGameController.js';
import { OnlineGameController } from '../controllers/onlineGameController.js';
import type { GameSessionController, SessionCallbacks } from '../controllers/gameTypes.js';
import { ZamaUiController, renderZamaIconSvg } from './zamaPanels.js';
import {
  COLORBLIND_SHAPES,
  formatEventFeedText,
  formatMoney,
  formatMissionText,
  getAccessoryMeta,
  getArchetypeMeta,
  getBotDiffLabel,
  getColorName,
  getEmoteLabel,
  getItemMeta,
  getLocalizedCardText,
  getLocalizedGiftVariant,
  getModeMeta,
  getPawnMeta,
  getTileKindLabel,
  getZoneName,
  localizeText,
  tr,
  type AppLanguage,
  type UiKey,
} from '../i18n/translations.js';

type ScreenKind = 'splash' | 'menu' | 'online_setup' | 'local_setup' | 'bot_setup' | 'lobby' | 'game';

interface AccessibilitySettings {
  muted: boolean;
  musicEnabled: boolean;
  volume: number;
  colorblindMode: boolean;
  largeText: boolean;
  reducedMotion: boolean;
  language: AppLanguage;
}

interface CareerStats {
  matches: number;
  wins: number;
  moneyEarned: number;
  challengesWon: number;
  bestStreak: number;
  propertiesBought: number;
}

const SETTINGS_STORAGE_KEY = 'doodle_dash_settings_v3';
const CAREER_STORAGE_KEY = 'doodle_dash_career_v1';

const EMOTE_LIST: Array<{ id: EmoteId; label: string }> = [
  { id: 'jempol', label: 'Mantap!' },
  { id: 'ketawa', label: 'Wkwk!' },
  { id: 'kaget', label: 'Waduh!' },
  { id: 'nangis', label: 'Huwaa!' },
  { id: 'api', label: 'Gass!' },
  { id: 'mahkota', label: 'Juara!' },
];

interface ActivityEntry {
  icon: UiIconKind | { item: ItemType };
  text: string;
}

interface FloatingEmoteState {
  playerName: string;
  emoteId: EmoteId;
  label: string;
}

interface SuperlativeAward {
  icon: UiIconKind | { item: ItemType };
  label: string;
}

function escapeHtml(text: string): string {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function pawnSvg(
  pawnId: PawnId,
  colorId: PlayerColorId = 'kuning',
  size = 26,
  accessory: AccessoryId = 'none',
): string {
  return renderPawnAvatarSvg(pawnId, PLAYER_COLORS[colorId].hex, size, accessory);
}

export class DoodleAppShell {
  private readonly root: HTMLElement;
  private readonly scene: DoodleSceneManager;
  private readonly sound: DoodleSoundEngine;
  private readonly debugEnabled: boolean;

  private mainLayer!: HTMLElement;
  private overlayLayer!: HTMLElement;
  private notificationLayer!: HTMLElement;
  private hoverChipLayer!: HTMLElement;
  private challengeLayer!: HTMLElement;
  private modalLayer!: HTMLElement;

  private screen: ScreenKind = 'menu';
  private activeSessionSeq = 0;
  private controller: GameSessionController | null = null;
  private onlineController: OnlineGameController | null = null;
  private roomState: RoomStatePayload | null = null;
  private gameState: GameState | null = null;
  private showHowToPlay = false;
  private showSettings = false;
  private showSupportModal = false;
  private zama!: ZamaUiController;
  private activeSealedAuctionId: number | null = null;
  private practiceChallengeActive = false;
  private emoteTrayOpen = false;
  private feedOpen = false;
  private minimapOpen = false;
  private hudCompact = false;
  private isAnimating = false;
  private lastDiceChip: {
    playerName: string;
    d1: number;
    d2: number;
    total: number;
    isDoubles: boolean;
    colorHex: string;
  } | null = null;
  private lastDiceChipTimer: number | null = null;
  private nextToastId = 1;
  private toastStack: Array<{
    id: number;
    text: string;
    tone: 'info' | 'success' | 'fail' | 'gold';
    durationMs: number;
    remainingMs: number;
    startedAt: number;
    paused: boolean;
    timerId: number | null;
  }> = [];
  private turnBannerText: string | null = null;
  private turnBannerTimer: number | null = null;
  private floatingEmote: FloatingEmoteState | null = null;
  private floatingEmoteTimer: number | null = null;
  private lastHoveredTileId: number | null = null;
  private debugStats: SceneDebugStats = { fps: 60, drawCalls: 0, triangles: 0 };
  private activityFeed: ActivityEntry[] = [];
  private recentCashDeltas = new Map<string, number>();
  private cashDeltaTimer: number | null = null;
  private lastChallengeOutcomes = new Map<
    string,
    { success: boolean; archetype: ChallengeArchetype; tileId: number }
  >();

  private activeChallengeModal: {
    challenge: ActiveChallenge;
    localParticipantId: string;
    cleanup?: () => void;
    duelPicked?: boolean;
    stamp?: { success: boolean; summary: string };
  } | null = null;
  private renderedChallengeKey = 'none';
  private renderedModalKey = 'none';
  private challengeTimerRaf = 0;
  private animatingCount = 0;
  private rollRequestPending = false;
  private rollPendingTimer: number | null = null;
  private lastTurnAudioKey = '';
  private lastUrgentTickSec = -1;
  private showLegendPopover = false;
  private showPortfolio = false;
  private portfolioTab: 'mine' | 'board' = 'mine';
  private showShop = false;
  private inspectedTileId: number | null = null;
  private tradeDraft: TradeDraftState | null = null;
  private drawnCardBanner: {
    deck: 'chance' | 'chest';
    text: string;
    playerName: string;
    durationMs: number;
    remainingMs: number;
    startedAt: number;
    paused: boolean;
  } | null = null;
  private drawnCardTimer: number | null = null;

  // Player setup drafts (English default)
  private draftName = 'Player One';
  private draftPawn: PawnId = 'kucing';
  private draftColor: PlayerColorId = 'pink';
  private draftAccessory: AccessoryId = 'none';
  private draftRoomCode = '';
  private draftBotCount = 3;
  private draftBotDiff: BotDifficulty = 'pintar';
  private draftLobbyBotDiff: BotDifficulty = 'pintar';
  private draftRulePreset: GameModePreset = 'zama_vault';
  private draftLocalCount = 2;
  private draftLocalNames = ['Mochi', 'Koko', 'Wekwek', 'Boba', 'Roro', 'Toady'];
  private draftLocalPawns: PawnId[] = ['kucing', 'kodok', 'bebek', 'panda', 'dino', 'jamur'];
  private draftLocalColors: PlayerColorId[] = ['pink', 'kuning', 'mint', 'biru', 'oranye', 'ungu'];
  private draftLocalAccessories: AccessoryId[] = ['flower', 'scarf', 'headset', 'glasses', 'crown', 'backpack'];

  private studioContext: {
    mode: 'profile' | 'local' | 'lobby';
    localIndex?: number;
    name: string;
    pawn: PawnId;
    color: PlayerColorId;
    accessory: AccessoryId;
  } | null = null;
  private studioPreviewStage: PawnPreviewStage | null = null;

  private settings: AccessibilitySettings;
  private career: CareerStats;
  private recordedMatchKey: string | null = null;
  private turnCountdownInterval: number | null = null;
  private displayedMoney = new Map<string, number>();
  private moneyTickerId: number | null = null;
  private readonly colorShapes = COLORBLIND_SHAPES;

  private get lang(): AppLanguage {
    return this.settings.language;
  }

  private t(key: UiKey, vars?: Record<string, string | number>): string {
    return tr(this.settings.language, key, vars);
  }

  constructor(root: HTMLElement, scene: DoodleSceneManager, sound: DoodleSoundEngine) {
    this.root = root;
    this.scene = scene;
    this.sound = sound;

    const search = new URLSearchParams(window.location.search);
    this.debugEnabled = search.get('debug') === '1';
    const inviteCode = search.get('room')?.trim().toUpperCase() ?? '';
    if (/^[A-Z]{4}$/.test(inviteCode)) {
      this.draftRoomCode = inviteCode;
      this.screen = 'online_setup';
    }

    this.settings = this.loadSettings();
    this.career = this.loadCareer();
    this.applyAccessibilitySettings();

    // Persistent multi-layer DOM prevents unrelated HUD refreshes from resetting notifications or mini-games
    this.root.innerHTML = `
      <div id="layer-main"></div>
      <div id="overlay-slot"></div>
      <div id="layer-notifications" class="notification-stack" aria-live="polite"></div>
      <div id="layer-hover-chip"></div>
      <div id="layer-challenge"></div>
      <div id="layer-modals"></div>
    `;
    this.mainLayer = this.root.querySelector<HTMLElement>('#layer-main')!;
    this.overlayLayer = this.root.querySelector<HTMLElement>('#overlay-slot')!;
    this.notificationLayer = this.root.querySelector<HTMLElement>('#layer-notifications')!;
    this.hoverChipLayer = this.root.querySelector<HTMLElement>('#layer-hover-chip')!;
    this.challengeLayer = this.root.querySelector<HTMLElement>('#layer-challenge')!;
    this.modalLayer = this.root.querySelector<HTMLElement>('#layer-modals')!;

    this.setupResilientTurnHandlers();

    this.zama = new ZamaUiController(this.root, {
      getLanguage: () => this.lang,
      onToggleLanguage: () => {
        this.settings.language = this.lang === 'en' ? 'id' : 'en';
        this.saveSettings();
        this.scene.setLanguage(this.settings.language);
        this.render();
      },
      onThemeChange: (theme) => {
        this.scene.setBoardTheme(theme);
      },
      onFheOperation: (op) => {
        const pulseColor = op.kmsVerified ? '#2DD4BF' : '#FFD208';
        this.scene.pulseCipherCore(pulseColor);
      },
      onToast: (message) => {
        this.showToast(message);
      },
      onPracticeChallenge: (archetype) => {
        this.launchPracticeFheChallenge(archetype);
      },
      getCurrentPlayerContext: () => {
        const localId = this.controller?.getLocalPlayerId() ?? 'p1';
        const me = this.gameState?.players.find((p) => p.id === localId);
        return {
          playerId: me?.id ?? 'p1',
          playerName: me?.name ?? this.draftName,
          money: me?.money ?? 18_000,
          inMatch: Boolean(this.gameState && this.screen === 'game'),
        };
      },
      playClick: () => this.sound.playUiClick(),
    });

    this.scene.setTileClickCallback((tileId) => {
      if (this.screen === 'game' && this.gameState) {
        this.inspectedTileId = tileId;
        this.updateHoverTileChip(null, 0, 0);
        this.renderModalsLayer();
      }
    });

    this.scene.setTileHoverCallback((tileId, clientX, clientY) => {
      this.updateHoverTileChip(tileId, clientX, clientY);
    });

    this.scene.setDebugStatsCallback((stats) => {
      this.debugStats = stats;
      const statsEl = this.mainLayer.querySelector<HTMLElement>('#debug-stats');
      if (statsEl) {
        statsEl.textContent = `FPS: ${stats.fps} | Draw: ${stats.drawCalls} | Tri: ${stats.triangles} | v${this.gameState?.stateVersion ?? 0}`;
      }
    });

    const unlockAudio = () => {
      this.sound.unlock();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    window.addEventListener('keydown', this.handleGlobalKeyDown);
    this.render();
  }

  private loadSettings(): AccessibilitySettings {
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const defaults: AccessibilitySettings = {
      muted: false,
      musicEnabled: true,
      volume: 0.72,
      colorblindMode: false,
      largeText: false,
      reducedMotion: prefersReduced,
      language: 'en',
    };
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      const parsed = raw ? { ...defaults, ...(JSON.parse(raw) as Partial<AccessibilitySettings>) } : defaults;
      parsed.language = parsed.language === 'id' ? 'id' : 'en';
      return parsed;
    } catch {
      return defaults;
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  private loadCareer(): CareerStats {
    const defaults: CareerStats = {
      matches: 0,
      wins: 0,
      moneyEarned: 0,
      challengesWon: 0,
      bestStreak: 0,
      propertiesBought: 0,
    };
    try {
      const raw = localStorage.getItem(CAREER_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<CareerStats>;
      return {
        matches: Math.max(0, Number(parsed.matches) || 0),
        wins: Math.max(0, Number(parsed.wins) || 0),
        moneyEarned: Math.max(0, Number(parsed.moneyEarned) || 0),
        challengesWon: Math.max(0, Number(parsed.challengesWon) || 0),
        bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
        propertiesBought: Math.max(0, Number(parsed.propertiesBought) || 0),
      };
    } catch {
      return defaults;
    }
  }

  private saveCareer(): void {
    try {
      localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(this.career));
    } catch {
      // Ignore storage quota errors
    }
  }

  private recordCareerIfFinished(state: GameState): void {
    if (state.phase !== 'GAME_OVER' || !state.winnerId) return;
    const key = `${state.matchSeed}:${state.turnNumber}:${state.eventSeq}:${state.winnerId}`;
    if (this.recordedMatchKey === key) return;
    this.recordedMatchKey = key;

    const myId = this.controller?.getLocalPlayerId();
    const myPlayer = myId ? state.players.find((p) => p.id === myId) : undefined;
    this.career.matches += 1;
    if (myPlayer && !this.controller?.isSpectator()) {
      if (state.winnerId === myPlayer.id) this.career.wins += 1;
      this.career.moneyEarned += Math.max(0, myPlayer.money);
      this.career.challengesWon += myPlayer.stats.challengesWon;
      this.career.propertiesBought += myPlayer.stats.propertiesBought;
      if ((myPlayer.challengeStreak ?? 0) > this.career.bestStreak) {
        this.career.bestStreak = myPlayer.challengeStreak;
      }
    }
    this.saveCareer();
  }

  private applyAccessibilitySettings(): void {
    this.sound.setMuted(this.settings.muted);
    this.sound.setVolume(this.settings.volume);
    this.sound.setMusicEnabled(this.settings.musicEnabled);
    this.scene.setReducedMotion(this.settings.reducedMotion);
    this.scene.setColorblindMode(this.settings.colorblindMode);
    this.scene.setLanguage(this.settings.language);
    document.documentElement.lang = this.settings.language;
    document.body.classList.toggle('large-text', this.settings.largeText);
    document.body.classList.toggle('reduced-motion', this.settings.reducedMotion);
    document.body.classList.toggle('colorblind-mode', this.settings.colorblindMode);
    this.saveSettings();
  }

  private pushActivity(icon: UiIconKind | { item: ItemType }, text: string): void {
    this.activityFeed.unshift({ icon, text });
    if (this.activityFeed.length > 10) {
      this.activityFeed.length = 10;
    }
  }

  private renderActivityIcon(icon: UiIconKind | { item: ItemType }, size = 14): string {
    return typeof icon === 'string' ? renderUiIconSvg(icon, size) : renderItemSvg(icon.item, size);
  }

  private ingestEventsIntoFeed(events: GameEvent[], state: GameState): void {
    const myId = this.controller?.getLocalPlayerId();
    if (myId && !this.controller?.isSpectator()) {
      const me = state.players.find((p) => p.id === myId);
      if (me && (me.challengeStreak ?? 0) > this.career.bestStreak) {
        this.career.bestStreak = me.challengeStreak;
        this.saveCareer();
      }
    }
    for (const ev of events) {
      if (ev.type === 'MoneyChanged' && ev.delta !== 0) {
        this.recentCashDeltas.set(ev.playerId, (this.recentCashDeltas.get(ev.playerId) ?? 0) + ev.delta);
        if (this.cashDeltaTimer) clearTimeout(this.cashDeltaTimer);
        this.cashDeltaTimer = window.setTimeout(() => {
          this.recentCashDeltas.clear();
          this.renderMainLayer();
        }, 2600);
      }
      if (ev.type === 'DiceRolled') {
        const roller = state.players.find((p) => p.id === ev.playerId);
        const pair = ev.dicePairs?.[0];
        if (roller && pair && pair.length >= 2 && pair[1] > 0) {
          this.lastDiceChip = {
            playerName: roller.name,
            d1: pair[0],
            d2: pair[1],
            total: pair[0] + pair[1],
            isDoubles: pair[0] === pair[1],
            colorHex: PLAYER_COLORS[roller.color]?.hex ?? '#FFD166',
          };
          if (this.lastDiceChipTimer) clearTimeout(this.lastDiceChipTimer);
          this.lastDiceChipTimer = window.setTimeout(() => {
            this.lastDiceChip = null;
            this.lastDiceChipTimer = null;
            this.renderOverlaysOnly();
          }, 5200);
          this.renderOverlaysOnly();
        }
      }
      if (ev.type === 'CardDrawn') {
        const drawerName = state.players.find((p) => p.id === ev.playerId)?.name ?? (this.lang === 'en' ? 'Player' : 'Pemain');
        const localizedCardBody = getLocalizedCardText(ev.cardId, ev.text, this.lang);
        this.showCardShowcase(ev.deck, localizedCardBody, drawerName);
      }

      if (ev.type === 'ChallengeResolved') {
        for (const out of ev.outcomes) {
          this.lastChallengeOutcomes.set(out.playerId, {
            success: out.success,
            archetype: ev.archetype,
            tileId: ev.tileId,
          });
        }
      }

      const formatted = formatEventFeedText(ev, state, this.lang);
      if (!formatted) continue;

      let icon: UiIconKind | { item: ItemType } = 'spark';
      if (ev.type === 'DiceRolled') icon = 'dice';
      else if (ev.type === 'PropertyBought' || ev.type === 'AuctionWon') icon = 'star';
      else if (ev.type === 'RentPaid') {
        icon = ev.blockedByInsurance ? { item: 'shield' } : 'spark';
      } else if (ev.type === 'CardDrawn') icon = 'dice';
      else if (ev.type === 'WentToJail') icon = 'snake';
      else if (ev.type === 'ItemUsed' || ev.type === 'ItemGained') {
        icon = { item: ev.item };
      } else if (ev.type === 'ChallengeResolved') {
        const ownerOut = ev.outcomes.find((o) => o.playerId === ev.ownerPlayerId);
        icon = ownerOut?.success ? 'spark' : 'flame';
      } else if (ev.type === 'PlayerBankrupt') {
        icon = 'flame';
      } else if (ev.type === 'ParkingPotCollected') {
        icon = 'star';
      } else if (ev.type === 'GroupMonopolyCompleted') {
        icon = 'trophy';
      } else if (ev.type === 'MarketEventChanged') {
        icon = 'spark';
      } else if (ev.type === 'HouseBuilt' || ev.type === 'HouseSold' || ev.type === 'PropertyMortgaged' || ev.type === 'PropertyUnmortgaged') {
        icon = 'star';
      } else if (ev.type === 'TradeProposed' || ev.type === 'TradeResolved') {
        icon = 'spark';
      } else if (ev.type === 'MissionCompleted') {
        icon = 'mission';
      } else if (ev.type === 'TurnSkipped') {
        icon = 'skip';
      } else if (ev.type === 'GameWon') {
        icon = 'trophy';
      }

      this.pushActivity(icon, formatted.text);
      if (formatted.toast) {
        this.showToast(formatted.toast);
      }
    }
  }

  private showCardShowcase(deck: 'chance' | 'chest', text: string, playerName: string): void {
    const durationMs = Math.min(13_500, Math.max(8_500, 6_500 + text.length * 65));
    this.drawnCardBanner = {
      deck,
      text,
      playerName,
      durationMs,
      remainingMs: durationMs,
      startedAt: Date.now(),
      paused: false,
    };
    this.scheduleDrawnCardDismiss();
    this.renderOverlaysOnly();
  }

  private scheduleDrawnCardDismiss(): void {
    if (this.drawnCardTimer) {
      clearTimeout(this.drawnCardTimer);
      this.drawnCardTimer = null;
    }
    const card = this.drawnCardBanner;
    if (!card || card.paused) return;
    card.startedAt = Date.now();
    this.drawnCardTimer = window.setTimeout(() => {
      this.drawnCardBanner = null;
      this.drawnCardTimer = null;
      this.renderOverlaysOnly();
    }, Math.max(400, card.remainingMs));
  }

  private showToast(msg: string): void {
    const trimmed = msg.trim();
    if (!trimmed) return;
    const tone: 'info' | 'success' | 'fail' | 'gold' =
      trimmed.startsWith('✅') || /bought|beli|free from|bebas|saved|selamatkan/i.test(trimmed)
        ? 'success'
        : trimmed.startsWith('❌') || /jail|penjara|bankrupt|bangkrut|gagal|failed|skipped|lewat/i.test(trimmed)
          ? 'fail'
          : trimmed.startsWith('👑') || trimmed.startsWith('📰') || /monopoly|monopoli|auction|lelang|pot/i.test(trimmed)
            ? 'gold'
            : 'info';

    const durationMs = Math.min(12_000, Math.max(7_000, 5_000 + trimmed.length * 68));
    const entry = {
      id: this.nextToastId++,
      text: trimmed,
      tone,
      durationMs,
      remainingMs: durationMs,
      startedAt: Date.now(),
      paused: false,
      timerId: null as number | null,
    };

    // Keep up to 3 stacked readable notifications without abruptly dropping unread ones
    while (this.toastStack.length >= 3) {
      const oldest = this.toastStack.shift();
      if (oldest?.timerId) clearTimeout(oldest.timerId);
    }
    this.toastStack.push(entry);
    this.scheduleToastDismiss(entry);
    this.renderNotificationStack();
  }

  private scheduleToastDismiss(entry: DoodleAppShell['toastStack'][number]): void {
    if (entry.timerId) {
      clearTimeout(entry.timerId);
      entry.timerId = null;
    }
    if (entry.paused) return;
    entry.startedAt = Date.now();
    entry.timerId = window.setTimeout(() => {
      this.dismissToast(entry.id);
    }, Math.max(400, entry.remainingMs));
  }

  private dismissToast(id: number): void {
    const idx = this.toastStack.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const [removed] = this.toastStack.splice(idx, 1);
    if (removed?.timerId) clearTimeout(removed.timerId);
    this.renderNotificationStack();
  }

  private clearAllToasts(): void {
    for (const item of this.toastStack) {
      if (item.timerId) clearTimeout(item.timerId);
    }
    this.toastStack = [];
    this.renderNotificationStack();
  }

  private renderNotificationStack(): void {
    if (!this.notificationLayer) return;
    const en = this.lang === 'en';
    const dismissHint = en ? 'Hover to pause • Click × to close' : 'Arahkan kursor untuk jeda • Klik × untuk tutup';
    this.notificationLayer.innerHTML = this.toastStack
      .map((item) => {
        const badgeIcon =
          item.tone === 'success'
            ? renderUiIconSvg('spark', 15)
            : item.tone === 'fail'
              ? renderUiIconSvg('snake', 15)
              : item.tone === 'gold'
                ? renderUiIconSvg('trophy', 15)
                : renderUiIconSvg('dice', 15);
        return `
          <div class="notif-card is-${item.tone} ${item.paused ? 'is-paused' : ''}" data-toast-id="${item.id}" role="status" title="${dismissHint}">
            <span class="notif-icon">${badgeIcon}</span>
            <span class="notif-text">${escapeHtml(item.text)}</span>
            <button type="button" class="notif-close" data-dismiss-toast="${item.id}" aria-label="${en ? 'Dismiss' : 'Tutup'}">×</button>
            <span class="notif-life" style="animation-duration:${item.durationMs}ms"></span>
          </div>
        `;
      })
      .join('');

    this.notificationLayer.querySelectorAll<HTMLElement>('.notif-card').forEach((cardEl) => {
      const id = Number(cardEl.dataset.toastId);
      cardEl.addEventListener('mouseenter', () => {
        const item = this.toastStack.find((t) => t.id === id);
        if (!item || item.paused) return;
        item.paused = true;
        item.remainingMs = Math.max(800, item.remainingMs - (Date.now() - item.startedAt));
        if (item.timerId) {
          clearTimeout(item.timerId);
          item.timerId = null;
        }
        cardEl.classList.add('is-paused');
      });
      cardEl.addEventListener('mouseleave', () => {
        const item = this.toastStack.find((t) => t.id === id);
        if (!item || !item.paused) return;
        item.paused = false;
        cardEl.classList.remove('is-paused');
        this.scheduleToastDismiss(item);
      });
      cardEl.addEventListener('click', () => {
        this.dismissToast(id);
      });
    });
  }

  private updateHoverTileChip(tileId: number | null, clientX: number, clientY: number): void {
    if (!this.hoverChipLayer) return;
    const modalOpen = Boolean(
      this.activeChallengeModal ||
        this.showPortfolio ||
        this.showShop ||
        this.inspectedTileId !== null ||
        this.tradeDraft !== null ||
        this.showSettings ||
        this.showHowToPlay ||
        this.showSupportModal ||
        this.studioContext,
    );
    if (tileId === null || this.screen !== 'game' || !this.gameState || modalOpen) {
      if (this.lastHoveredTileId !== null) {
        this.lastHoveredTileId = null;
        this.hoverChipLayer.innerHTML = '';
      }
      return;
    }
    const state = this.gameState;
    const tile = TILES[tileId - 1];
    if (!tile) return;
    const prop = getPropertyAt(tileId);
    const ps = state.properties[tileId];
    const owner = ps ? state.players.find((p) => p.id === ps.ownerId) : null;
    const activeId = state.turnOrder[state.currentTurnIndex];
    const activePlayer = state.players.find((p) => p.id === activeId);
    const activeHex = activePlayer ? PLAYER_COLORS[activePlayer.color].hex : '#FFD166';
    const en = this.lang === 'en';

    const title = prop ? prop.name : getTileKindLabel(tile.kind, this.lang);
    const flagHtml = prop?.countryCode ? renderCountryFlagSvg(prop.countryCode, 20, 14) : '';
    let subLine = prop?.country ? `${prop.country} • ` : '';
    if (prop) {
      if (owner) {
        const lvl = ps?.mortgaged
          ? (en ? 'Mortgaged' : 'Hipotek')
          : ps && ps.houses >= 5
            ? 'HOTEL'
            : ps && ps.houses > 0
              ? `Lv.${ps.houses}`
              : (en ? 'Owned' : 'Dimiliki');
        subLine += `${owner.name} (${lvl})`;
      } else {
        subLine += `${en ? 'For Sale' : 'Dijual'} ${formatMoneyShort(prop.price)}`;
      }
    } else if (tile.kind === 'free_parking') {
      subLine = `${en ? 'Pot' : 'Pot'}: ${formatMoneyShort(state.parkingPot)}`;
    } else if (tile.kind === 'start') {
      subLine = en ? 'Collect +$2,000 Salary' : 'Terima Gaji +$2.000';
    } else {
      subLine = getTileKindLabel(tile.kind, this.lang);
    }

    const left = Math.min(window.innerWidth - 230, Math.max(12, clientX + 18));
    const top = Math.min(window.innerHeight - 110, Math.max(66, clientY - 14));

    if (this.lastHoveredTileId !== tileId) {
      this.lastHoveredTileId = tileId;
      this.hoverChipLayer.innerHTML = `
        <div class="board-hover-chip" id="board-hover-chip" style="left:${left}px;top:${top}px;--hover-accent:${activeHex}">
          <div class="hover-chip-top">
            ${flagHtml}
            <b>#${tileId} ${escapeHtml(title)}</b>
          </div>
          <div class="hover-chip-sub">${escapeHtml(subLine)}</div>
          <div class="hover-chip-hint">${en ? 'Click tile to inspect' : 'Klik petak untuk detail'}</div>
        </div>
      `;
    } else {
      const chip = this.hoverChipLayer.querySelector<HTMLElement>('#board-hover-chip');
      if (chip) {
        chip.style.left = `${left}px`;
        chip.style.top = `${top}px`;
      }
    }
  }

  private startSessionCallbacks(): SessionCallbacks {
    this.resetSessionState();
    return this.createSessionCallbacks(this.activeSessionSeq);
  }

  private resetSessionState(): void {
    this.activeSessionSeq += 1;

    const ctrl = this.controller;
    const online = this.onlineController;
    this.controller = null;
    this.onlineController = null;

    if (ctrl) {
      ctrl.leave();
    }
    if (online && online !== ctrl) {
      online.leave();
    }

    if (this.turnCountdownInterval) {
      clearInterval(this.turnCountdownInterval);
      this.turnCountdownInterval = null;
    }
    if (this.moneyTickerId !== null) {
      clearInterval(this.moneyTickerId);
      this.moneyTickerId = null;
    }
    if (this.turnBannerTimer) {
      clearTimeout(this.turnBannerTimer);
      this.turnBannerTimer = null;
    }
    if (this.floatingEmoteTimer) {
      clearTimeout(this.floatingEmoteTimer);
      this.floatingEmoteTimer = null;
    }
    if (this.drawnCardTimer) {
      clearTimeout(this.drawnCardTimer);
      this.drawnCardTimer = null;
    }
    if (this.lastDiceChipTimer) {
      clearTimeout(this.lastDiceChipTimer);
      this.lastDiceChipTimer = null;
    }
    this.lastDiceChip = null;
    this.minimapOpen = false;
    if (this.cashDeltaTimer) {
      clearTimeout(this.cashDeltaTimer);
      this.cashDeltaTimer = null;
    }
    this.clearRollPending();
    this.displayedMoney.clear();
    this.recentCashDeltas.clear();

    this.activeChallengeModal?.cleanup?.();
    cancelAnimationFrame(this.challengeTimerRaf);
    this.activeChallengeModal = null;
    this.renderedChallengeKey = 'none';
    if (this.challengeLayer) {
      this.challengeLayer.innerHTML = '';
    }

    this.studioPreviewStage?.dispose();
    this.studioPreviewStage = null;
    this.studioContext = null;

    this.animatingCount = 0;
    this.isAnimating = false;
    this.scene.abortAnimationsOnExit();
    this.scene.setExternalPause(false);
    this.scene.setPreferredCameraMode('follow');

    this.roomState = null;
    this.gameState = null;
    this.activityFeed = [];
    this.lastChallengeOutcomes.clear();
    this.turnBannerText = null;
    this.floatingEmote = null;
    this.drawnCardBanner = null;
    this.clearAllToasts();
    this.updateHoverTileChip(null, 0, 0);
    this.recordedMatchKey = null;
    this.hudCompact = false;
    this.feedOpen = false;
    this.emoteTrayOpen = false;
    this.showLegendPopover = false;
    this.showPortfolio = false;
    this.portfolioTab = 'mine';
    this.showShop = false;
    this.inspectedTileId = null;
    this.tradeDraft = null;
    this.showSettings = false;
    this.showHowToPlay = false;
    this.showSupportModal = false;
    this.lastTurnAudioKey = '';
    this.lastUrgentTickSec = -1;
  }

  private exitActiveSession(targetScreen: ScreenKind = 'menu'): void {
    this.resetSessionState();
    this.screen = targetScreen;
    this.render();
  }

  /** Mirrors live Monopoly events into Zama FHEVM ciphertext handles, ACL proofs, & Fog-of-War Shadow Traps. */
  private syncZamaConfidentialEvents(events: GameEvent[], state: GameState): void {
    if (!this.zama) return;
    const fhe = this.zama.coprocessor;
    const findName = (pid: string) => state.players.find((p) => p.id === pid)?.name ?? pid;

    for (const ev of events) {
      if (ev.type === 'GameStarted') {
        fhe.reset();
        this.activeSealedAuctionId = null;
        state.players.forEach((p, idx) => {
          fhe.syncPlayerBalance(p.id, p.name, p.money);
          fhe.assignSecretMission(p.id, p.name, idx % 4);
        });
      } else if (ev.type === 'DiceRolled') {
        const pair = ev.dicePairs[0];
        if (pair && pair.length >= 2) {
          fhe.recordEncryptedDiceRoll(ev.playerId, findName(ev.playerId), pair[0], pair[1]);
        }
      } else if (ev.type === 'MoneyChanged') {
        const pl = state.players.find((p) => p.id === ev.playerId);
        if (pl) {
          fhe.syncPlayerBalance(pl.id, pl.name, ev.balance);
        }
      } else if (ev.type === 'PawnMoved') {
        const hits = fhe.probeTrapsAtTile(ev.playerId, findName(ev.playerId), ev.to);
        for (const res of hits) {
          if (res.hit) {
            this.showToast(
              this.lang === 'en'
                ? `SHADOW TRAP #${res.trapId} SPRUNG on Tile #${ev.to}! ${findName(ev.playerId)} hit an encrypted trap ($${res.bountyPaid.toLocaleString()} cDOD)!`
                : `JEBAKAN BAYANGAN #${res.trapId} MELEDAK di Petak #${ev.to}! ${findName(ev.playerId)} kena jebakan rahasia ($${res.bountyPaid.toLocaleString()} cDOD)!`,
            );
          }
        }
      } else if (ev.type === 'AuctionStarted') {
        const label = ZAMA_VAULT_TILE_LABELS[ev.tileId]?.name ?? getPropertyAt(ev.tileId)?.name ?? `Tile #${ev.tileId}`;
        this.activeSealedAuctionId = fhe.openSealedAuction(ev.tileId, label, Math.max(100, ev.startingBid));
      } else if (ev.type === 'AuctionBid' && this.activeSealedAuctionId !== null) {
        const bidder = state.players.find((p) => p.id === ev.playerId);
        try {
          fhe.submitSealedBid(
            this.activeSealedAuctionId,
            ev.playerId,
            bidder?.name ?? ev.playerId,
            ev.amount,
            bidder?.money ?? 15_000,
          );
        } catch {
          // Player already sealed initial commitment in this auction round
        }
      } else if (ev.type === 'AuctionWon' && this.activeSealedAuctionId !== null) {
        fhe.finalizeAndSettleAuction(this.activeSealedAuctionId);
        this.activeSealedAuctionId = null;
      } else if (ev.type === 'CardDrawn' && state.rulePreset === 'zama_vault') {
        fhe.drawMysteryVaultCard(ev.playerId, findName(ev.playerId));
      }
    }
    this.zama.syncAllViews();
  }

  /** Launches a standalone interactive practice session for the 2 Zama FHE mini-games from FHE Lab. */
  private launchPracticeFheChallenge(archetype: 'cipher_auction' | 'acl_keymaster'): void {
    const seed = (Date.now() & 0x7fffffff) || 2026;
    const spec = ARCHETYPE_REGISTRY[archetype];
    const params = spec.buildParams(new SeededRng(seed), 2, archetype === 'cipher_auction' ? 7 : 9);
    const localId = this.controller?.getLocalPlayerId() ?? 'practice_player';
    const challenge: ActiveChallenge = {
      tileId: archetype === 'cipher_auction' ? 7 : 9,
      archetype,
      mode: 'solo',
      difficulty: 2,
      title: spec.displayName,
      flavorText: spec.instruction,
      seed,
      params,
      reward: { money: 800, bonusType: 'none' },
      penalty: { type: 'none' },
      ownerPlayerId: localId,
      participantIds: [localId],
      submissions: {},
      deadlineAt: Date.now() + spec.baseDurationMs + 4000,
      durationMs: spec.baseDurationMs + 4000,
    };
    this.practiceChallengeActive = true;
    this.activeChallengeModal?.cleanup?.();
    this.activeChallengeModal = {
      challenge,
      localParticipantId: localId,
      duelPicked: true,
    };
    this.renderChallengeLayerIfNeeded();
  }

  private createSessionCallbacks(sessionId: number): SessionCallbacks {
    return {
      onStateChange: (state) => {
        if (sessionId !== this.activeSessionSeq) return;
        this.gameState = state;
        this.syncTurnAudioCue(state);
        if (state && this.screen !== 'game') {
          this.studioPreviewStage?.dispose();
          this.studioPreviewStage = null;
          this.studioContext = null;
          this.scene.setExternalPause(false);
          this.screen = 'game';
          this.activityFeed = [];
          this.lastChallengeOutcomes.clear();
        }
        if (state) {
          this.recordCareerIfFinished(state);
        }
        this.render();
      },
      onEvents: async (events, finalState) => {
        if (sessionId !== this.activeSessionSeq) return;
        this.ingestEventsIntoFeed(events, finalState);
        this.syncZamaConfidentialEvents(events, finalState);
        if (events.some((e) => e.type === 'DiceRolled' || e.type === 'TurnStarted' || e.type === 'GameWon')) {
          this.clearRollPending();
          this.scene.cancelOptimisticDiceShake();
        }
        this.gameState = finalState;
        this.syncTurnAudioCue(finalState);
        this.animatingCount += 1;
        this.isAnimating = this.animatingCount > 0;
        this.render();
        try {
          await this.scene.enqueueEvents(events, finalState);
        } finally {
          if (sessionId === this.activeSessionSeq) {
            this.animatingCount = Math.max(0, this.animatingCount - 1);
            this.isAnimating = this.animatingCount > 0;
            this.gameState = finalState;
            this.syncTurnAudioCue(finalState);
            this.recordCareerIfFinished(finalState);
            this.render();
          }
        }
      },
      onChallengePrompt: (challenge, localParticipantId) => {
        if (sessionId !== this.activeSessionSeq) return;
        const isAllowedParticipant =
          localParticipantId === challenge.ownerPlayerId ||
          (challenge.mode === 'duel' &&
            !challenge.awaitingDuelPick &&
            challenge.opponentId === localParticipantId);
        if (!isAllowedParticipant) {
          return;
        }
        const duelReady = challenge.mode !== 'duel' || !challenge.awaitingDuelPick;
        const sameDuel =
          this.activeChallengeModal &&
          this.activeChallengeModal.challenge.tileId === challenge.tileId &&
          this.activeChallengeModal.challenge.seed === challenge.seed &&
          this.activeChallengeModal.duelPicked === duelReady;
        if (sameDuel) {
          this.activeChallengeModal!.challenge = challenge;
          this.renderChallengeLayerIfNeeded();
          return;
        }
        this.activeChallengeModal?.cleanup?.();
        const isOwner = challenge.ownerPlayerId === localParticipantId;
        this.activeChallengeModal = {
          challenge,
          localParticipantId,
          duelPicked: challenge.mode !== 'duel' || !isOwner || !challenge.awaitingDuelPick,
        };
        this.renderChallengeLayerIfNeeded();
      },
      onChallengeStamp: (success, summary) => {
        if (sessionId !== this.activeSessionSeq) return;
        this.activeChallengeModal?.cleanup?.();
        cancelAnimationFrame(this.challengeTimerRaf);
        const localizedSummary = localizeText(summary, this.lang);
        if (this.activeChallengeModal) {
          this.activeChallengeModal.stamp = { success, summary: localizedSummary };
        } else {
          this.activeChallengeModal = {
            challenge: this.gameState?.activeChallenge ?? {
              tileId: 1,
              archetype: 'gift_trap',
              mode: 'solo',
              difficulty: 1,
              title: this.lang === 'en' ? 'Bot Turn' : 'Giliran Bot',
              flavorText: localizedSummary,
              seed: 1,
              params: {},
              reward: { money: 0, bonusType: 'none' },
              penalty: { type: 'none' },
              ownerPlayerId: '',
              participantIds: [],
              submissions: {},
              deadlineAt: Date.now() + 2000,
              durationMs: 2000,
            },
            localParticipantId: '',
            duelPicked: true,
            stamp: { success, summary: localizedSummary },
          };
        }
        if (success) this.sound.playChallengeSuccess();
        else this.sound.playChallengeFail();
        this.renderChallengeLayerIfNeeded();
      },
      onChallengeClose: () => {
        if (sessionId !== this.activeSessionSeq) return;
        this.activeChallengeModal?.cleanup?.();
        cancelAnimationFrame(this.challengeTimerRaf);
        this.activeChallengeModal = null;
        this.renderChallengeLayerIfNeeded();
      },
      onRoomState: (room) => {
        if (sessionId !== this.activeSessionSeq) return;
        this.roomState = room;
        this.draftRulePreset = room.rulePreset;
        if (!room.inGame && this.screen !== 'lobby' && this.onlineController) {
          this.screen = 'lobby';
          this.gameState = null;
        }
        this.render();
      },
      onEmote: (playerId, emoteId) => {
        if (sessionId !== this.activeSessionSeq) return;
        const player = this.gameState?.players.find((p) => p.id === playerId);
        this.floatingEmote = {
          playerName: player?.name ?? (this.lang === 'en' ? 'Player' : 'Pemain'),
          emoteId,
          label: getEmoteLabel(emoteId, this.lang),
        };
        this.sound.playUiClick();
        if (this.floatingEmoteTimer) clearTimeout(this.floatingEmoteTimer);
        this.renderOverlaysOnly();
        this.floatingEmoteTimer = window.setTimeout(() => {
          if (sessionId !== this.activeSessionSeq) return;
          this.floatingEmote = null;
          this.renderOverlaysOnly();
        }, 2200);
      },
      onError: (msg) => {
        if (sessionId !== this.activeSessionSeq) return;
        const localized = localizeText(msg, this.lang);
        if (this.screen === 'lobby' && !this.roomState) {
          this.exitActiveSession('online_setup');
          this.showToast(localized);
        } else {
          this.showToast(localized);
        }
      },
      onTurnBanner: (playerName) => {
        if (sessionId !== this.activeSessionSeq) return;
        this.turnBannerText = this.lang === 'en' ? `${playerName}'s Turn!` : `Giliran ${playerName}!`;
        if (this.turnBannerTimer) clearTimeout(this.turnBannerTimer);
        this.renderOverlaysOnly();
        this.turnBannerTimer = window.setTimeout(() => {
          if (sessionId !== this.activeSessionSeq) return;
          this.turnBannerText = null;
          this.renderOverlaysOnly();
        }, 2100);
      },
      onExitToMenu: () => {
        if (sessionId !== this.activeSessionSeq) return;
        this.exitActiveSession('menu');
      },
    };
  }

  private readonly handleGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && (this.showSupportModal || this.showHowToPlay || this.showSettings || this.showLegendPopover || this.minimapOpen || this.showPortfolio || this.showShop || this.inspectedTileId !== null || this.tradeDraft !== null)) {
      this.showSupportModal = false;
      this.showHowToPlay = false;
      this.showSettings = false;
      this.showLegendPopover = false;
      this.minimapOpen = false;
      this.showPortfolio = false;
      this.showShop = false;
      this.inspectedTileId = null;
      this.scene.setSelectedTile(null);
      this.tradeDraft = null;
      this.renderModalsLayer();
      this.renderMainLayer();
      return;
    }
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;

    if (
      this.screen === 'game' &&
      this.activeChallengeModal &&
      !this.activeChallengeModal.duelPicked
    ) {
      const idx = Number(e.key) - 1;
      const duelBtns = Array.from(
        this.challengeLayer.querySelectorAll<HTMLButtonElement>('[data-duel-opp]'),
      );
      if (Number.isInteger(idx) && idx >= 0 && idx < duelBtns.length) {
        e.preventDefault();
        duelBtns[idx]?.click();
      }
      return;
    }

    if (
      this.screen !== 'game' ||
      this.activeChallengeModal ||
      this.showHowToPlay ||
      this.showSettings ||
      this.showSupportModal ||
      this.showPortfolio ||
      this.showShop ||
      this.inspectedTileId !== null ||
      this.tradeDraft !== null ||
      !this.gameState
    ) {
      return;
    }

    if (this.isAnimating) {
      return;
    }

    if (e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      this.sound.playUiClick();
      const next = this.scene.getPreferredCameraMode() === 'overview' ? 'follow' : 'overview';
      this.scene.resetCameraOrbit();
      this.scene.setPreferredCameraMode(next);
      this.renderMainLayer();
      return;
    }
    if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      this.sound.playUiClick();
      this.showLegendPopover = !this.showLegendPopover;
      this.renderMainLayer();
      return;
    }
    if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      this.sound.playUiClick();
      this.minimapOpen = !this.minimapOpen;
      this.renderMainLayer();
      return;
    }
    if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      this.sound.playUiClick();
      this.showPortfolio = !this.showPortfolio;
      this.renderModalsLayer();
      return;
    }

    const activeId = this.gameState.turnOrder[this.gameState.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId();
    const isMyTurn = !this.controller?.isSpectator() && activeId === localId;
    if (!isMyTurn) return;

    const me = this.gameState.players.find((p) => p.id === localId);
    if (this.gameState.phase === 'TURN_BEGIN') {
      if (e.code === 'Space') {
        e.preventDefault();
        this.sound.playUiClick();
        this.controller?.rollDice();
      } else if ((e.key === 'q' || e.key === 'Q') && me?.items[0]) {
        e.preventDefault();
        this.sound.playUiClick();
        this.controller?.useItem(0);
      } else if ((e.key === 'w' || e.key === 'W') && me?.items[1]) {
        e.preventDefault();
        this.sound.playUiClick();
        this.controller?.useItem(1);
      } else if (
        (e.key === 'b' || e.key === 'B') &&
        me &&
        me.items.length < 2 &&
        me.money >= getPlayerShopCost(me.pawn, this.gameState.rulePreset)
      ) {
        e.preventDefault();
        this.sound.playUiClick();
        this.showShop = true;
        this.renderModalsLayer();
      }
    } else if (this.gameState.phase === 'ROLL' && this.gameState.pendingRoll) {
      if (e.key === '1') {
        e.preventDefault();
        this.sound.playUiClick();
        this.controller?.selectDice(0);
      } else if (e.key === '2' && this.gameState.pendingRoll.diceValues.length > 1) {
        e.preventDefault();
        this.sound.playUiClick();
        this.controller?.selectDice(1);
      }
    }
  };

  private renderOverlaysOnly(): void {
    if (!this.overlayLayer) return;
    this.overlayLayer.innerHTML = this.renderTransientOverlaysHtml();
    this.bindTransientEvents();
  }

  private renderTransientOverlaysHtml(): string {
    const localId = this.controller?.getLocalPlayerId() ?? null;
    const rawCh =
      this.screen === 'game' &&
      !this.activeChallengeModal &&
      this.gameState?.phase === 'CHALLENGE'
        ? this.gameState.activeChallenge
        : null;
    const isMyPromptedChallenge =
      Boolean(rawCh && localId) &&
      (rawCh!.mode === 'duel' && rawCh!.awaitingDuelPick
        ? rawCh!.ownerPlayerId === localId
        : rawCh!.participantIds.includes(localId!));
    const ch = isMyPromptedChallenge ? null : rawCh;
    let watchBanner = '';
    if (ch && this.gameState) {
      const ownerName = this.gameState.players.find((p) => p.id === ch.ownerPlayerId)?.name ?? '';
      if (ch.mode === 'duel' && ch.awaitingDuelPick) {
        watchBanner = this.t('duelPickWait', { name: ownerName });
      } else if (ch.mode === 'duel' && ch.opponentId) {
        const oppName = this.gameState.players.find((p) => p.id === ch.opponentId)?.name ?? '';
        watchBanner = this.t('spectatingDuel', { a: ownerName, b: oppName, tile: ch.tileId });
      } else {
        const archName = getArchetypeMeta(ch.archetype, this.lang).name;
        watchBanner = this.t('spectatingChallenge', {
          name: ownerName,
          challenge: archName,
          tile: ch.tileId,
        });
      }
    }

    return `
      ${this.turnBannerText ? `<div class="turn-banner">${escapeHtml(this.turnBannerText)}</div>` : ''}
      ${watchBanner ? `<div class="challenge-watch-pill">${renderUiIconSvg('timer', 14)}<span>${escapeHtml(watchBanner)}</span></div>` : ''}
      ${
        this.drawnCardBanner
          ? (() => {
              const card = this.drawnCardBanner;
              const isChance = card.deck === 'chance';
              const deckIcon = isChance ? '?' : '▣';
              const deckLabel = isChance
                ? (this.lang === 'en' ? 'CHANCE' : 'KESEMPATAN')
                : (this.lang === 'en' ? 'COMMUNITY CHEST' : 'PETI KAS');
              const dismissLabel = this.lang === 'en' ? 'Hover to pause • Click to close' : 'Arahkan untuk jeda • Klik untuk tutup';
              return `<div class="card-drawn-banner ${isChance ? 'is-chance' : 'is-chest'} ${card.paused ? 'is-paused' : ''}" id="card-drawn-banner" role="status" aria-live="assertive" title="${dismissLabel}">
                <span class="card-drawn-shine"></span>
                <span class="card-drawn-corner card-drawn-corner-tl">${deckIcon}</span>
                <span class="card-drawn-corner card-drawn-corner-tr">${deckIcon}</span>
                <button type="button" class="card-drawn-close" id="btn-close-drawn-card" aria-label="${this.lang === 'en' ? 'Close' : 'Tutup'}">×</button>
                <div class="card-drawn-band">
                  <span class="card-drawn-medallion">${deckIcon}</span>
                  <span class="card-drawn-tag">${deckLabel}</span>
                  <span class="card-drawn-player">${escapeHtml(card.playerName)}</span>
                </div>
                <div class="card-drawn-text">${escapeHtml(card.text)}</div>
                <div class="card-drawn-foot">
                  <span>${renderUiIconSvg('spark', 11)}</span>
                  <span>${dismissLabel}</span>
                  <span>${renderUiIconSvg('spark', 11)}</span>
                </div>
                <span class="card-drawn-progress" style="animation-duration:${card.durationMs}ms"></span>
              </div>`;
            })()
          : ''
      }
      ${
        this.floatingEmote
          ? `<div class="floating-emote">
               <span class="floating-emote-ico">${renderEmoteSvg(this.floatingEmote.emoteId, 20)}</span>
               <span><strong>${escapeHtml(this.floatingEmote.playerName)}:</strong> ${escapeHtml(this.floatingEmote.label)}</span>
             </div>`
          : ''
      }
      ${
        this.lastDiceChip
          ? (() => {
              const dc = this.lastDiceChip;
              const pipFace = (n: number) => {
                const map: Record<number, Array<[number, number]>> = {
                  1: [[12, 12]],
                  2: [[7, 7], [17, 17]],
                  3: [[7, 7], [12, 12], [17, 17]],
                  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
                  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
                  6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]],
                };
                const dots = (map[n] ?? map[1])
                  .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${n === 1 ? 2.7 : 2.0}" fill="${n === 1 || n === 6 ? '#E63946' : '#24222D'}"/>`)
                  .join('');
                return `<svg class="mini-die-svg" viewBox="0 0 24 24" width="24" height="24"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#FFFDF7" stroke="#24222D" stroke-width="2.2"/>${dots}</svg>`;
              };
              return `<div class="dice-result-chip ${dc.isDoubles ? 'is-doubles' : ''}" style="--dcol:${dc.colorHex}">
                <span class="dice-chip-name">${escapeHtml(dc.playerName)}</span>
                ${pipFace(dc.d1)}
                <span class="dice-chip-op">+</span>
                ${pipFace(dc.d2)}
                <span class="dice-chip-total tabular-num">= ${dc.total}</span>
                ${dc.isDoubles ? `<span class="dice-chip-dbl">${this.lang === 'en' ? 'DOUBLES!' : 'KEMBAR!'}</span>` : ''}
              </div>`;
            })()
          : ''
      }
    `;
  }

  public render(): void {
    this.scene.setShowcaseMode(this.screen !== 'game');
    this.renderMainLayer();
    this.renderOverlaysOnly();
    this.renderChallengeLayerIfNeeded();
    this.renderModalsLayer();
  }

  private renderMainLayer(): void {
    if (this.turnCountdownInterval) {
      clearInterval(this.turnCountdownInterval);
      this.turnCountdownInterval = null;
    }

    let mainHtml = '';
    if (this.screen === 'splash') mainHtml = this.renderSplash();
    else if (this.screen === 'menu') mainHtml = this.renderMenu();
    else if (this.screen === 'online_setup') mainHtml = this.renderOnlineSetup();
    else if (this.screen === 'local_setup') mainHtml = this.renderLocalSetup();
    else if (this.screen === 'bot_setup') mainHtml = this.renderBotSetup();
    else if (this.screen === 'lobby') mainHtml = this.renderLobby();
    else if (this.screen === 'game') mainHtml = this.renderGameHud();

    this.mainLayer.innerHTML = `
      ${mainHtml}
      ${this.debugEnabled && this.screen === 'game' ? this.renderDebugPanel() : ''}
    `;

    this.bindMainEvents();

    if (this.screen === 'game') {
      this.startTurnCountdown();
      this.syncMoneyCounters();
    }
  }

  private renderModalsLayer(): void {
    const st = this.gameState;
    const localId = this.controller?.getLocalPlayerId() ?? null;
    const isSpec = Boolean(this.controller?.isSpectator());
    const activeId = st ? st.turnOrder[st.currentTurnIndex] : '';
    const isMyTurnBegin = Boolean(st && !isSpec && localId === activeId && st.phase === 'TURN_BEGIN' && !this.isAnimating);
    const activePlayer = st?.players.find((p) => p.id === activeId);

    const studioKey = this.studioContext
      ? `studio:${this.studioContext.mode}:${this.studioContext.localIndex ?? ''}`
      : 'no-studio';
    const buyKey =
      st && st.phase === 'BUY_DECISION' && !isSpec && localId === activeId && !activePlayer?.isBot
        ? `buy:${activePlayer?.position}:${activePlayer?.money}`
        : '';
    const aucKey =
      st && st.phase === 'AUCTION' && st.activeAuction
        ? `auc:${st.activeAuction.tileId}:${st.activeAuction.currentBid}:${st.activeAuction.currentLeaderId ?? ''}:${st.activeAuction.nextActorId}:${st.activeAuction.passedIds.join(',')}`
        : '';
    const tradeIncomingKey =
      st && st.phase === 'TRADE_OFFER' && st.pendingTrade
        ? `trin:${st.pendingTrade.id}:${localId}`
        : '';
    const tradeCompKey = this.tradeDraft
      ? `trd:${this.tradeDraft.targetId}:${this.tradeDraft.offerCash}:${this.tradeDraft.offerTiles.join(',')}:${this.tradeDraft.offerJailCards}:${this.tradeDraft.requestCash}:${this.tradeDraft.requestTiles.join(',')}:${this.tradeDraft.requestJailCards}`
      : '';
    const portfolioKey = this.showPortfolio && st ? `port:${this.portfolioTab}:${st.stateVersion}:${isMyTurnBegin}:${localId}` : '';
    const shopKey = this.showShop && st ? `shop:${st.stateVersion}:${isMyTurnBegin}:${localId}` : '';
    const inspKey = this.inspectedTileId !== null && st ? `insp:${this.inspectedTileId}:${st.stateVersion}:${isMyTurnBegin}` : '';

    const key = [
      this.settings.language,
      studioKey,
      st?.phase === 'GAME_OVER' ? `podium:${st.winnerId}` : 'no-pod',
      buyKey,
      aucKey,
      tradeIncomingKey,
      tradeCompKey,
      portfolioKey,
      shopKey,
      inspKey,
      this.showHowToPlay ? 'howto' : '',
      this.showSettings ? `set:${this.settings.muted}:${this.settings.musicEnabled}:${Math.round(this.settings.volume * 100)}:${this.settings.colorblindMode}:${this.settings.largeText}:${this.settings.reducedMotion}` : '',
      this.showSupportModal ? 'support' : '',
    ].join('|');
    if (key === this.renderedModalKey) return;
    this.renderedModalKey = key;

    if (!this.studioContext && this.studioPreviewStage) {
      this.studioPreviewStage.dispose();
      this.studioPreviewStage = null;
    }

    const mePlayer = st && localId ? st.players.find((p) => p.id === localId) ?? null : null;

    this.modalLayer.innerHTML = `
      ${this.studioContext ? this.renderCharacterStudioModal() : ''}
      ${!this.studioContext && st?.phase === 'GAME_OVER' ? this.renderPodiumModal() : ''}
      ${!this.studioContext && st ? renderBuyDecisionModal(st, localId, isSpec, this.lang) : ''}
      ${!this.studioContext && st ? renderAuctionModal(st, localId, isSpec, this.lang) : ''}
      ${!this.studioContext && st && st.phase === 'TRADE_OFFER' && st.pendingTrade ? renderIncomingTradeModal(st, st.pendingTrade, localId, this.lang) : ''}
      ${!this.studioContext && st && this.tradeDraft && mePlayer && isMyTurnBegin ? renderTradeComposerModal(st, mePlayer, this.tradeDraft, this.lang) : ''}
      ${!this.studioContext && st && this.showPortfolio ? renderPortfolioModal(st, localId, isMyTurnBegin, this.lang, this.portfolioTab) : ''}
      ${!this.studioContext && st && this.showShop ? renderTacticalShopModal(st, mePlayer, isMyTurnBegin, this.lang) : ''}
      ${!this.studioContext && st && this.inspectedTileId !== null ? renderTileInspectorModal(st, this.inspectedTileId, localId, isMyTurnBegin, this.lang) : ''}
      ${this.showHowToPlay ? this.renderHowToPlayModal() : ''}
      ${this.showSettings ? this.renderSettingsModal() : ''}
      ${this.showSupportModal ? this.renderSupportModal() : ''}
    `;
    this.bindModalEvents();
  }

  private renderChallengeLayerIfNeeded(): void {
    const modal = this.activeChallengeModal;
    const key = modal
      ? `${modal.challenge.tileId}:${modal.challenge.seed}:${modal.localParticipantId}:${modal.challenge.opponentId ?? ''}:${modal.challenge.awaitingDuelPick ? 1 : 0}:${modal.duelPicked ? 1 : 0}:${modal.stamp ? modal.stamp.summary : ''}`
      : 'none';

    if (key === this.renderedChallengeKey) return;
    this.renderedChallengeKey = key;
    this.renderOverlaysOnly();

    if (!modal) {
      this.challengeLayer.innerHTML = '';
      return;
    }

    this.challengeLayer.innerHTML = this.renderChallengeModalShell();
    this.challengeLayer.querySelectorAll<HTMLElement>('[data-duel-opp]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        if (this.activeChallengeModal) {
          this.activeChallengeModal.duelPicked = true;
        }
        this.controller?.chooseDuelOpponent(el.dataset.duelOpp!);
        this.renderChallengeLayerIfNeeded();
      };
    });

    if (!modal.stamp && modal.duelPicked) {
      const body = this.challengeLayer.querySelector<HTMLElement>('#challenge-mg-body');
      if (body) {
        const ch = modal.challenge;
        const renderer = CLIENT_CHALLENGE_RENDERERS[ch.archetype];
        if (renderer) {
          modal.cleanup?.();
          modal.cleanup = renderer({
            challenge: ch,
            playerId: modal.localParticipantId,
            container: body,
            colorblindMode: this.settings.colorblindMode,
            language: this.settings.language,
            sound: this.sound,
            onSubmit: (sub) => {
              if (this.practiceChallengeActive && this.activeChallengeModal) {
                const ch = this.activeChallengeModal.challenge;
                const spec = ARCHETYPE_REGISTRY[ch.archetype];
                const outcome = spec.validate(ch.params, sub, ch.seed);
                this.activeChallengeModal.cleanup?.();
                cancelAnimationFrame(this.challengeTimerRaf);
                this.activeChallengeModal.stamp = {
                  success: outcome.success,
                  summary: outcome.reason ?? (outcome.success ? 'Verified!' : 'Try again!'),
                };
                this.renderChallengeLayerIfNeeded();
                window.setTimeout(() => {
                  this.practiceChallengeActive = false;
                  this.activeChallengeModal = null;
                  this.renderChallengeLayerIfNeeded();
                }, 2000);
                return;
              }
              this.controller?.submitChallenge(sub);
            },
          });
        }
        this.startChallengeTimerRing();
      }
    }
  }

  private startChallengeTimerRing(): void {
    cancelAnimationFrame(this.challengeTimerRaf);
    const modal = this.activeChallengeModal;
    if (!modal) return;
    const totalMs = Math.max(2500, modal.challenge.durationMs);
    const startMs = performance.now();

    const tick = () => {
      const circle = this.challengeLayer.querySelector<SVGCircleElement>('#timer-circle-prog');
      const numEl = this.challengeLayer.querySelector<HTMLElement>('#timer-sec-text');
      if (!circle || !numEl || !this.activeChallengeModal || this.activeChallengeModal.stamp) return;
      const elapsed = performance.now() - startMs;
      const rem = Math.max(0, totalMs - elapsed);
      const frac = rem / totalMs;
      const circum = 2 * Math.PI * 21;
      circle.style.strokeDasharray = `${circum}`;
      circle.style.strokeDashoffset = `${circum * (1 - frac)}`;
      numEl.textContent = String(Math.ceil(rem / 1000));
      if (rem > 0) {
        this.challengeTimerRaf = requestAnimationFrame(tick);
      }
    };
    this.challengeTimerRaf = requestAnimationFrame(tick);
  }

  private getDisplayedMoney(playerId: string, actualMoney: number): number {
    const cur = this.displayedMoney.get(playerId);
    if (cur === undefined || actualMoney < cur) {
      this.displayedMoney.set(playerId, actualMoney);
      return actualMoney;
    }
    return cur;
  }

  private syncMoneyCounters(): void {
    if (this.moneyTickerId !== null) {
      clearInterval(this.moneyTickerId);
      this.moneyTickerId = null;
    }
    const players = this.gameState?.players ?? [];
    const hasPending = players.some(
      (p) => (this.displayedMoney.get(p.id) ?? p.money) < p.money,
    );
    if (!hasPending) return;

    this.moneyTickerId = window.setInterval(() => {
      const currentPlayers = this.gameState?.players ?? [];
      let remaining = false;
      for (const p of currentPlayers) {
        const cur = this.displayedMoney.get(p.id) ?? p.money;
        if (cur < p.money) {
          const step = Math.max(1, Math.ceil((p.money - cur) / 5));
          const next = Math.min(p.money, cur + step);
          this.displayedMoney.set(p.id, next);
          const el = this.mainLayer.querySelector<HTMLElement>(`[data-money-pid="${p.id}"]`);
          if (el) {
            el.textContent = formatMoney(next);
            el.classList.add('star-pop');
          }
          if (next < p.money) remaining = true;
        } else {
          const el = this.mainLayer.querySelector<HTMLElement>(`[data-money-pid="${p.id}"]`);
          el?.classList.remove('star-pop');
        }
      }
      if (!remaining && this.moneyTickerId !== null) {
        clearInterval(this.moneyTickerId);
        this.moneyTickerId = null;
        window.setTimeout(() => {
          this.mainLayer.querySelectorAll<HTMLElement>('[data-money-pid].star-pop').forEach((el) => {
            el.classList.remove('star-pop');
          });
        }, 180);
      }
    }, 45);
  }

  private computeTurnSecondsLeft(): number | null {
    const st = this.gameState;
    if (!st || st.phase === 'GAME_OVER' || st.phase === 'CHALLENGE' || st.phase === 'STARTING') {
      return null;
    }
    if (!st.turnDeadlineAt) return null;
    return Math.max(0, Math.ceil((st.turnDeadlineAt - Date.now()) / 1000));
  }

  private setupResilientTurnHandlers(): void {
    // Capture-phase delegation prevents DOM rebuilds or lingering animations from dropping taps
    this.mainLayer.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('#btn-hud-leave') || target.closest('#btn-leave-lobby')) {
          e.preventDefault();
          e.stopPropagation();
          this.sound.playUiClick();
          this.exitActiveSession('menu');
          return;
        }
        if (target.closest('#btn-roll-dice')) {
          e.preventDefault();
          e.stopPropagation();
          this.triggerLocalRoll();
          return;
        }
        if (target.closest('#btn-hud-legend')) {
          e.preventDefault();
          e.stopPropagation();
          this.sound.playUiClick();
          this.showLegendPopover = !this.showLegendPopover;
          this.render();
          return;
        }
        if (target.closest('#btn-close-legend')) {
          e.preventDefault();
          e.stopPropagation();
          this.sound.playUiClick();
          this.showLegendPopover = false;
          this.render();
        }
      },
      true,
    );

    this.modalLayer.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('#btn-podium-menu')) {
          e.preventDefault();
          e.stopPropagation();
          this.sound.playUiClick();
          this.exitActiveSession('menu');
        }
      },
      true,
    );

    // Capture Space so leftover animations never lock keyboard dice rolling
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'Space' || e.repeat) return;
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName ?? '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        if (
          this.screen !== 'game' ||
          this.showSettings ||
          this.showHowToPlay ||
          this.showSupportModal ||
          this.studioContext ||
          this.activeChallengeModal
        ) {
          return;
        }
        if (this.canLocalRollNow()) {
          e.preventDefault();
          e.stopPropagation();
          this.triggerLocalRoll();
        }
      },
      true,
    );

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.screen === 'game') {
        if (this.scene.hasActiveAnimation()) {
          this.scene.skipCurrentAnimation(true);
        }
        this.animatingCount = 0;
        this.isAnimating = false;
        this.clearRollPending();
        this.render();
      }
    });
  }

  private clearRollPending(): void {
    if (this.rollPendingTimer !== null) {
      clearTimeout(this.rollPendingTimer);
      this.rollPendingTimer = null;
    }
    this.rollRequestPending = false;
  }

  private armRollPending(): void {
    this.clearRollPending();
    this.rollRequestPending = true;
    this.render();
    this.rollPendingTimer = window.setTimeout(() => {
      this.rollPendingTimer = null;
      this.rollRequestPending = false;
      this.scene.cancelOptimisticDiceShake();
      this.render();
    }, 1800);
  }

  private canLocalRollNow(state: GameState | null = this.gameState): boolean {
    if (!state || state.phase !== 'TURN_BEGIN' || this.rollRequestPending) return false;
    if (this.controller?.isSpectator()) return false;
    const activeId = state.turnOrder[state.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId();
    return Boolean(localId && activeId === localId);
  }

  private triggerLocalRoll(): void {
    if (!this.canLocalRollNow()) return;
    if (this.scene.hasActiveAnimation()) {
      this.scene.skipCurrentAnimation(true);
    }
    this.animatingCount = 0;
    this.isAnimating = false;
    this.showLegendPopover = false;
    this.armRollPending();
    this.controller?.rollDice();
  }

  private syncTurnAudioCue(state: GameState | null): void {
    if (!state) {
      this.clearRollPending();
      this.scene.cancelOptimisticDiceShake();
      return;
    }
    if (
      state.phase !== 'CHALLENGE' &&
      !state.activeChallenge &&
      this.activeChallengeModal &&
      !this.activeChallengeModal.stamp
    ) {
      this.activeChallengeModal.cleanup?.();
      this.activeChallengeModal = null;
      this.renderChallengeLayerIfNeeded();
    }
    if (state.phase !== 'TURN_BEGIN') {
      this.clearRollPending();
      if (state.phase !== 'MOVE' && state.phase !== 'ROLL') {
        this.scene.cancelOptimisticDiceShake();
      }
      return;
    }
    const activeId = state.turnOrder[state.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId();
    if (!this.controller?.isSpectator() && localId && activeId === localId) {
      const turnKey = `${state.turnNumber}:${activeId}:${state.turnDeadlineAt ?? 0}`;
      if (turnKey !== this.lastTurnAudioKey) {
        this.lastTurnAudioKey = turnKey;
        this.lastUrgentTickSec = -1;
        this.clearRollPending();
        this.sound.playTurnReady();
      }
    }
  }

  private computeTurnForecastHint(state: GameState, player: Player): string | null {
    const en = this.lang === 'en';
    if (player.jailTurns > 0) {
      return en
        ? `Roll doubles to break free (${player.jailTurns} tries left)`
        : `Lempar kembar untuk keluar (sisa ${player.jailTurns}x)`;
    }
    const maxDie = player.activeBrake ? 3 : 6;
    const jailHits: string[] = [];
    const cardHits: string[] = [];
    const rentHits: string[] = [];
    let canSalary = false;
    for (let die = 1; die <= maxDie; die++) {
      const prev = previewDiceLanding(
        BOARD_LAYOUT,
        player.position,
        die,
        player.activeTurbo,
        player.pawn,
      );
      if (prev.to === 1) canSalary = true;
      const landed = TILES[prev.to - 1];
      if (!landed) continue;
      if (landed.kind === 'goto_jail') jailHits.push(`+${die}`);
      else if (landed.kind === 'chance' || landed.kind === 'chest') cardHits.push(`+${die}`);
      else if (landed.kind === 'street' || landed.kind === 'rail' || landed.kind === 'utility') {
        const ps = state.properties[prev.to];
        if (ps && !ps.mortgaged && ps.ownerId !== player.id) rentHits.push(`+${die}`);
      }
    }
    if (jailHits.length > 0) {
      return `${en ? 'Jail risk' : 'Risiko penjara'}: ${jailHits.slice(0, 2).join('/')}`;
    }
    if (rentHits.length > 0) {
      return `${en ? 'Rent due' : 'Bayar sewa'}: ${rentHits.slice(0, 2).join('/')}`;
    }
    if (cardHits.length > 0) {
      return `${en ? 'Card draw' : 'Ambil kartu'}: ${cardHits.slice(0, 2).join('/')}`;
    }
    if (canSalary) return en ? 'Salary ahead!' : 'Gaji di depan!';
    if (player.items.length > 0) {
      return en ? `${player.items.length} item ready` : `${player.items.length} item siap`;
    }
    return null;
  }

  private renderLegendPopoverHtml(state: GameState): string {
    const en = this.lang === 'en';
    const modeInfo = getModeMeta(state.rulePreset, this.lang);
    const focusId = this.controller?.getLocalPlayerId() || state.turnOrder[state.currentTurnIndex];
    const focusPos = state.players.find((p) => p.id === focusId)?.position ?? 1;
    const curZone =
      state.board.zones.find((z) => focusPos >= z.startTile && focusPos <= z.endTile) ?? state.board.zones[0];
    return `
      <div class="doodle-card legend-popover" role="dialog" aria-label="${en ? 'Board Guide' : 'Panduan Papan'}">
        <div class="legend-head">
          <b>${escapeHtml(modeInfo.name)}</b>
          <button class="doodle-btn" id="btn-close-legend" style="min-height:24px;padding:1px 7px;font-size:0.74rem">x</button>
        </div>
        <p style="margin:3px 0 6px;font-size:0.76rem;opacity:0.85">${escapeHtml(modeInfo.description)}</p>
        ${
          curZone
            ? `<div class="legend-zone-pill"><span>${escapeHtml(getZoneName(curZone.id, this.lang))} (${curZone.startTile}-${curZone.endTile})</span><span>${PLAYABLE_TILE_ARCHETYPES.length} ${en ? 'Mini-Games' : 'Mini-Game'}</span></div>`
            : ''
        }
        <div class="legend-grid">
          <span class="legend-chip">${renderUiIconSvg('star', 13)} ${en ? 'Buy properties, collect full color groups' : 'Beli properti, kumpulkan satu grup warna'}</span>
          <span class="legend-chip">${renderUiIconSvg('dice', 13)} ${en ? 'Rent is paid to owners when you land' : 'Sewa dibayar saat mendarat di milik lawan'}</span>
          <span class="legend-chip">${renderUiIconSvg('snake', 13)} ${en ? 'Go to Jail: roll doubles / fine / card to leave' : 'Penjara: dadu kembar / denda / kartu untuk keluar'}</span>
          <span class="legend-chip">${renderUiIconSvg('book', 13)} ${en ? 'Chance & Chest cards twist your luck' : 'Kartu Kesempatan & Peti Kas mengubah nasib'}</span>
          <span class="legend-chip">${renderUiIconSvg('trophy', 13)} ${en ? 'Richest net worth at the limit wins' : 'Kekayaan bersih terbesar menang di batas giliran'}</span>
        </div>
      </div>
    `;
  }

  private startTurnCountdown(): void {
    const updateBadge = () => {
      const el = this.mainLayer.querySelector<HTMLElement>('#hud-turn-timer');
      if (!el) return;
      const sec = this.computeTurnSecondsLeft();
      if (sec === null) {
        el.style.display = 'none';
        el.classList.remove('is-urgent');
        return;
      }
      el.style.display = 'flex';
      el.classList.toggle('is-urgent', sec <= 8);
      el.innerHTML = `<span class="ui-ico-row">${renderUiIconSvg('timer', 14)}<span>${sec}s</span></span>`;
      el.style.background = sec <= 8 ? 'var(--pink)' : 'rgba(255, 246, 229, 0.95)';

      const st = this.gameState;
      const activeId = st?.turnOrder[st.currentTurnIndex];
      const localId = this.controller?.getLocalPlayerId();
      if (
        st?.phase === 'TURN_BEGIN' &&
        !this.controller?.isSpectator() &&
        localId &&
        activeId === localId &&
        sec <= 5 &&
        sec >= 1 &&
        sec !== this.lastUrgentTickSec
      ) {
        this.lastUrgentTickSec = sec;
        this.sound.playTimerTick();
      }
    };

    updateBadge();
    this.turnCountdownInterval = window.setInterval(updateBadge, 250);
  }

  private renderLangToggleBtnHtml(): string {
    return `<button class="lang-toggle-btn" id="btn-toggle-lang" title="${this.t('languageSettingLabel')}">${renderUiIconSvg('globe', 13)}<span>${this.settings.language === 'en' ? 'EN' : 'ID'}</span></button>`;
  }

  private renderSplash(): string {
    const saved = OnlineGameController.getSavedSession();
    const en = this.lang === 'en';
    const featuredFlags = ['ID', 'JP', 'FR', 'GB', 'US', 'SG'];
    const paradePawns: Array<{ pawn: PawnId; color: PlayerColorId; acc: AccessoryId }> = [
      { pawn: 'kucing', color: 'pink', acc: 'flower' },
      { pawn: 'kodok', color: 'mint', acc: 'scarf' },
      { pawn: 'bebek', color: 'kuning', acc: 'headset' },
      { pawn: 'panda', color: 'biru', acc: 'glasses' },
      { pawn: 'dino', color: 'oranye', acc: 'crown' },
      { pawn: 'jamur', color: 'ungu', acc: 'backpack' },
    ];
    return `
      <div class="screen-showcase">
        <div class="doodle-card sketchbook-panel menu-box stagger-item">
          ${this.renderLangToggleBtnHtml()}
          <div class="showcase-badge">${renderUiIconSvg('dice', 18)} ${en ? 'Classic World Monopoly 3D' : 'Monopoli Dunia Klasik 3D'}</div>
          <h1 class="game-logo monopoly-crest-logo">DODMONO</h1>
          <p class="subtitle">${this.t('tagline')}</p>
          <div class="splash-flag-strip" aria-hidden="true">
            ${featuredFlags.map((c) => `<span class="splash-flag-pill">${renderCountryFlagSvg(c, 22, 15)}</span>`).join('')}
          </div>
          <div class="splash-parade" aria-hidden="true">
            ${paradePawns
              .map(
                (item, idx) =>
                  `<span class="splash-parade-pawn" style="animation-delay:${idx * 0.16}s">${pawnSvg(item.pawn, item.color, 36, item.acc)}</span>`,
              )
              .join('')}
          </div>
          <button class="doodle-btn doodle-btn-primary stagger-item stagger-1" id="btn-splash-play">
            ${renderUiIconSvg('dice', 22)} ${en ? 'Play Now!' : 'Ayo Main!'}
          </button>
          ${
            saved
              ? `<button class="doodle-btn doodle-btn-mint stagger-item stagger-2" id="btn-splash-reconnect">${this.t('rejoinRoom')} (${escapeHtml(saved.roomCode)})</button>`
              : ''
          }
          <div class="showcase-hint">${en ? 'Drag the 3D board to orbit • Scroll to zoom' : 'Tarik papan 3D untuk mengintip sudut lain • Scroll untuk zoom'}</div>
        </div>
      </div>
    `;
  }

  private renderMenu(): string {
    const activeMeta = getPawnMeta(this.draftPawn, this.lang);
    const accMeta = getAccessoryMeta(this.draftAccessory, this.lang);
    const en = this.lang === 'en';
    const isZama = this.zama?.getTheme() === 'zama';
    return `
      <div class="screen-showcase">
        <div class="doodle-card sketchbook-panel menu-box">
          ${this.renderLangToggleBtnHtml()}
          <div class="zama-menu-kicker">${renderZamaIconSvg('lock', 13)} ${isZama ? 'ZAMA FHEVM • CONFIDENTIAL GAMING' : en ? 'Classic 3D Edition' : 'Edisi Klasik 3D'}</div>
          <h1 class="game-logo monopoly-crest-logo">${isZama ? 'DODMONO X' : 'DODMONO'}</h1>
          <p class="subtitle">${
            en
              ? 'Confidential 3D Monopoly — ERC-7984 bankrolls, Sealed Vickrey auctions & zero wallet wall!'
              : 'Monopoly 3D Rahasia — Saldo ERC-7984, lelang tertutup Vickrey & langsung main 1 klik!'
          }</p>
          <button class="doodle-btn menu-profile-card stagger-item" id="btn-menu-studio" title="${this.t('studioTitle')}">
            <span class="menu-profile-avatar">${pawnSvg(this.draftPawn, this.draftColor, 38, this.draftAccessory)}</span>
            <span class="menu-profile-meta">
              <b>${escapeHtml(this.draftName)} • ${escapeHtml(activeMeta.shortName)}</b>
              <small>${escapeHtml(accMeta.name)} • ${escapeHtml(activeMeta.perkTitle)}</small>
            </span>
            <span class="menu-profile-cta">${en ? '3D Studio' : 'Studio 3D'}</span>
          </button>
          ${
            this.career.matches > 0
              ? `<div class="career-banner tabular-num">
                   <span>${en ? 'Matches' : 'Main'}: <b>${this.career.matches}</b></span>
                   <span>${en ? 'Wins' : 'Menang'}: <b>${this.career.wins}</b> (${Math.round((this.career.wins / Math.max(1, this.career.matches)) * 100)}%)</span>
                   <span>${en ? 'Wealth' : 'Kekayaan'}: <b>${formatMoney(this.career.moneyEarned)}</b></span>
                   <span>${en ? 'Bought' : 'Beli'}: <b>${this.career.propertiesBought}</b></span>
                   <span>${en ? 'Challenges' : 'Tantangan'}: <b>${this.career.challengesWon}</b></span>
                   ${this.career.bestStreak >= 2 ? `<span>${renderUiIconSvg('flame', 13)} <b>x${this.career.bestStreak}</b></span>` : ''}
                 </div>`
              : ''
          }
          <button class="doodle-btn doodle-btn-yellow quick-match-btn stagger-item" id="btn-menu-quick-bot">
            ${renderUiIconSvg('play', 18)} <span>${en ? 'Quick Play — Zama FHE Mode (vs 3 Bots)' : 'Main Cepat — Mode Zama FHE (vs 3 Bot)'}</span>
          </button>
          <button class="doodle-btn doodle-btn-primary stagger-item stagger-1" id="btn-menu-online">
            ${renderUiIconSvg('globe', 18)} ${this.t('playOnline')} (2-6)
          </button>
          <button class="doodle-btn doodle-btn-mint stagger-item stagger-2" id="btn-menu-local">
            ${renderUiIconSvg('users', 18)} ${this.t('playLocal')}
          </button>
          <button class="doodle-btn doodle-btn-blue stagger-item stagger-3" id="btn-menu-bot">
            ${renderUiIconSvg('bot', 18)} ${this.t('playBot')}
          </button>
          <div class="zama-quick-tools-row stagger-item stagger-4">
            <button class="doodle-btn" id="btn-menu-fhe-lab" style="font-size:0.78rem;padding:6px;">${renderZamaIconSvg('lab', 14)} FHE Lab</button>
            <button class="doodle-btn" id="btn-menu-traps" style="font-size:0.78rem;padding:6px;">${renderZamaIconSvg('trap', 14)} ${en ? 'Vault & Traps' : 'Brankas'}</button>
            <button class="doodle-btn" id="btn-menu-sepolia" style="font-size:0.78rem;padding:6px;">${renderZamaIconSvg('wallet', 14)} Sepolia</button>
          </div>
          <div class="menu-util-row stagger-item stagger-4">
            <button class="doodle-btn" id="btn-menu-howto">${renderUiIconSvg('help', 15)} ${this.t('howToPlay')}</button>
            <button class="doodle-btn" id="btn-menu-settings">${renderUiIconSvg('settings', 15)} ${this.t('settings')}</button>
            <button class="doodle-btn" id="btn-menu-support">${renderZamaIconSvg('shield', 15)} ${this.t('supportBtn')}</button>
          </div>
          <div class="showcase-hint">${en ? 'Drag the 3D board to orbit the Zama Cipher Vault' : 'Tarik papan 3D untuk mengintip Zama Cipher Vault'}</div>
          <div class="zama-menu-disclaimer">This project is not audited, endorsed or operated by Zama. Use at your own risk.</div>
        </div>
      </div>
    `;
  }

  private renderRulePresetPickerHtml(canEdit: boolean): string {
    const presets: GameModePreset[] = ['zama_vault', 'klasik', 'kilat', 'pesta_item'];
    const currentMeta = getModeMeta(this.draftRulePreset, this.lang);
    return `
      <label><b>${this.t('modeRules')}</b></label>
      <div style="display:flex;gap:5px">
        ${presets
          .map((id) => {
            const m = getModeMeta(id, this.lang);
            return `
          <button class="doodle-btn ${this.draftRulePreset === id ? 'doodle-btn-blue' : ''}" style="flex:1;min-height:36px;font-size:0.84rem;padding:4px 6px" data-rule-preset="${id}" ${canEdit ? '' : 'disabled'} title="${escapeHtml(m.description)}">
            ${escapeHtml(m.shortLabel)}
          </button>`;
          })
          .join('')}
      </div>
      <div style="font-size:0.78rem;opacity:0.82;text-align:center;line-height:1.25">${escapeHtml(currentMeta.description)}</div>
    `;
  }

  private getLiveNameError(name: string): string | null {
    if (name.trim().length === 0) return null;
    const res = validateUsername(name);
    return res.ok ? null : localizeText(res.error ?? 'Nama pemain tidak diizinkan.', this.lang);
  }

  private renderCustomizationDraftHtml(): string {
    const pawns = Object.keys(PAWN_META) as PawnId[];
    const accessories = Object.keys(ACCESSORY_META) as AccessoryId[];
    const colors = Object.keys(PLAYER_COLORS) as PlayerColorId[];
    const selectedMeta = getPawnMeta(this.draftPawn, this.lang);
    const selectedAcc = getAccessoryMeta(this.draftAccessory, this.lang);
    const nameErr = this.getLiveNameError(this.draftName);
    return `
      <div class="setup-name-row">
        <input class="doodle-input ${nameErr ? 'is-invalid' : ''}" id="inp-name" maxlength="18" value="${escapeHtml(this.draftName)}" placeholder="${this.t('yourName')}" />
        <button class="doodle-btn doodle-btn-blue" id="btn-open-studio-profile" style="white-space:nowrap;padding:6px 10px" title="${this.t('studioTitle')}">${this.t('studio3dBtn')}</button>
      </div>
      <div class="name-error-hint" id="draft-name-error" style="${nameErr ? '' : 'display:none'}">${escapeHtml(nameErr ?? '')}</div>
      <div class="picker-grid">
        ${pawns
          .map((p) => {
            const pm = getPawnMeta(p, this.lang);
            return `
          <button class="doodle-btn pawn-chip ${this.draftPawn === p ? 'selected' : ''}" data-pick-pawn="${p}" title="${escapeHtml(pm.name)} (${escapeHtml(pm.perkTitle)})">
            <span>${pawnSvg(p, this.draftColor, 24, p === this.draftPawn ? this.draftAccessory : 'none')}</span>
            <span>${escapeHtml(pm.shortName)}</span>
          </button>`;
          })
          .join('')}
      </div>
      <div class="char-bio-card">
        <div class="char-bio-top">
          <b>${escapeHtml(selectedMeta.name)}</b>
          <span class="char-role-tag">${escapeHtml(selectedMeta.title)}</span>
        </div>
        <div class="char-perk-pill"><b>${escapeHtml(selectedMeta.perkTitle)}:</b> ${escapeHtml(selectedMeta.perkDesc)}</div>
      </div>
      <div class="acc-strip-header">
        <b>${this.t('accessories')}</b>
        <span>${escapeHtml(selectedAcc.name)}</span>
      </div>
      <div class="acc-strip">
        ${accessories
          .map((acc) => {
            const am = getAccessoryMeta(acc, this.lang);
            return `
          <button class="doodle-btn acc-chip ${this.draftAccessory === acc ? 'selected' : ''}" data-pick-acc="${acc}" title="${escapeHtml(am.name)}: ${escapeHtml(am.description)}">
            ${renderAccessorySvg(acc, PLAYER_COLORS[this.draftColor].hex, 22)}
          </button>`;
          })
          .join('')}
      </div>
      <div class="color-row">
        ${colors
          .map((c) => {
            const cname = getColorName(c, this.lang);
            return `
          <button class="color-dot ${this.draftColor === c ? 'selected' : ''}" data-pick-color="${c}" style="background:${PLAYER_COLORS[c].hex}" title="${escapeHtml(cname)}">
            ${this.settings.colorblindMode ? this.colorShapes[c] : ''}
          </button>`;
          })
          .join('')}
      </div>
    `;
  }

  private renderOnlineSetup(): string {
    const hasServer = OnlineGameController.hasConfiguredServer();
    return `
      <div class="screen-center">
        <div class="doodle-card menu-box setup-card stagger-item">
          <h2 class="modal-heading">${renderUiIconSvg('globe', 20)} <span>${this.t('playOnline')}</span></h2>
          <div class="online-info-note is-ready">
            <span class="ui-ico-row">${renderUiIconSvg('globe', 15)}<span>${escapeHtml(hasServer ? this.t('serverConnectedNote') : this.t('relayNote'))}</span></span>
          </div>
          <div class="setup-grid">
            <div class="setup-col">${this.renderCustomizationDraftHtml()}</div>
            <div class="setup-col setup-col-actions">
              <div class="setup-action-card">
                <button class="doodle-btn doodle-btn-primary" id="btn-create-room">${renderUiIconSvg('play', 18)} ${this.t('createRoom')}</button>
                <div style="display:flex;gap:8px;align-items:center">
                  <input class="doodle-input" id="inp-room-code" maxlength="4" placeholder="${this.t('roomCodePlaceholder')}" value="${escapeHtml(this.draftRoomCode)}" style="text-transform:uppercase;flex:1" />
                  <button class="doodle-btn doodle-btn-mint" id="btn-join-room">${this.t('join')}</button>
                </div>
                <button class="doodle-btn doodle-btn-blue" id="btn-join-spectator">${renderUiIconSvg('eye', 18)} ${this.t('joinSpectator')}</button>
              </div>
              <button class="doodle-btn" id="btn-back-menu">${renderUiIconSvg('back', 16)} ${this.t('back')}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderLocalSetup(): string {
    return `
      <div class="screen-center">
        <div class="doodle-card menu-box setup-card-compact stagger-item">
          <h2 class="modal-heading">${renderUiIconSvg('users', 20)} <span>${this.t('localHotSeat')}</span></h2>
          <div class="setup-inline-bar">
            <div class="setup-inline-group">
              <label><b>${this.t('playersCount')} (${this.draftLocalCount}):</b></label>
              <div style="display:flex;gap:5px">
                ${[2, 3, 4, 5, 6]
                  .map(
                    (n) => `<button class="doodle-btn ${this.draftLocalCount === n ? 'doodle-btn-primary' : ''}" style="flex:1;min-height:36px;padding:4px 6px" data-local-count="${n}">${n}</button>`,
                  )
                  .join('')}
              </div>
            </div>
            <div class="setup-inline-group">
              ${this.renderRulePresetPickerHtml(true)}
            </div>
          </div>
          <div class="lobby-list">
            ${Array.from({ length: this.draftLocalCount }, (_, i) => {
              const p = this.draftLocalPawns[i];
              const c = this.draftLocalColors[i];
              const acc = this.draftLocalAccessories[i];
              const meta = getPawnMeta(p, this.lang);
              const accMeta = getAccessoryMeta(acc, this.lang);
              const err = this.getLiveNameError(this.draftLocalNames[i]);
              return `<div class="lobby-row" style="gap:6px;flex-wrap:wrap">
                <button class="doodle-btn" style="min-height:34px;padding:3px 7px" data-local-pawn="${i}" title="${escapeHtml(meta.name)}">${pawnSvg(p, c, 24, acc)}</button>
                <button class="doodle-btn" style="min-height:34px;width:34px;padding:0;background:${PLAYER_COLORS[c].hex}" data-local-color="${i}" title="${escapeHtml(getColorName(c, this.lang))}">${this.settings.colorblindMode ? this.colorShapes[c] : ''}</button>
                <input class="doodle-input ${err ? 'is-invalid' : ''}" style="min-height:34px;padding:4px 10px;flex:1;min-width:95px" data-local-name="${i}" value="${escapeHtml(this.draftLocalNames[i])}" maxlength="18" />
                <button class="doodle-btn doodle-btn-blue" style="min-height:34px;padding:3px 10px;font-size:0.8rem" data-local-studio="${i}" title="${this.t('studioTitle')}">${this.t('styleBtn')}</button>
                <div class="lobby-submeta"><b>${escapeHtml(meta.shortName)}</b> • ${escapeHtml(accMeta.shortName)} • ${escapeHtml(meta.perkTitle)}</div>
              </div>`;
            }).join('')}
          </div>
          ${(() => {
            const firstErrIdx = Array.from({ length: this.draftLocalCount }, (_, i) => i).find(
              (i) => this.getLiveNameError(this.draftLocalNames[i]) !== null,
            );
            const firstErr =
              firstErrIdx !== undefined ? this.getLiveNameError(this.draftLocalNames[firstErrIdx]) : null;
            return `<div class="name-error-hint" id="local-name-error" style="${firstErr ? '' : 'display:none'}">${firstErr ? `${this.lang === 'en' ? 'Player' : 'Pemain'} ${firstErrIdx! + 1}: ${escapeHtml(firstErr)}` : ''}</div>`;
          })()}
          <div class="setup-footer-row">
            <button class="doodle-btn" id="btn-back-menu">${renderUiIconSvg('back', 16)} ${this.t('back')}</button>
            <button class="doodle-btn doodle-btn-primary" style="flex:2" id="btn-start-local">${renderUiIconSvg('dice', 18)} ${this.t('startGame')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderBotSetup(): string {
    return `
      <div class="screen-center">
        <div class="doodle-card menu-box setup-card stagger-item">
          <h2 class="modal-heading">${renderUiIconSvg('bot', 20)} <span>${this.t('vsBotTitle')}</span></h2>
          <div class="setup-grid">
            <div class="setup-col">${this.renderCustomizationDraftHtml()}</div>
            <div class="setup-col setup-col-actions">
              <div class="setup-action-card">
                <label><b>${this.t('botCount')}</b></label>
                <div style="display:flex;gap:5px">
                  ${[1, 2, 3, 4, 5]
                    .map((n) => `<button class="doodle-btn ${this.draftBotCount === n ? 'doodle-btn-primary' : ''}" style="flex:1;min-height:36px;padding:4px" data-bot-count="${n}">${n}</button>`)
                    .join('')}
                </div>
                <label><b>${this.t('botDiff')}</b></label>
                <div style="display:flex;gap:5px">
                  ${(['santai', 'pintar', 'juara'] as BotDifficulty[])
                    .map((d) => `<button class="doodle-btn ${this.draftBotDiff === d ? 'doodle-btn-mint' : ''}" style="flex:1;min-height:36px;padding:4px 6px;font-size:0.82rem" data-bot-diff="${d}">${getBotDiffLabel(d, this.lang).toUpperCase()}</button>`)
                    .join('')}
                </div>
                ${this.renderRulePresetPickerHtml(true)}
              </div>
              <div class="setup-footer-row">
                <button class="doodle-btn" id="btn-back-menu">${renderUiIconSvg('back', 16)} ${this.t('back')}</button>
                <button class="doodle-btn doodle-btn-primary" style="flex:2" id="btn-start-bot">${renderUiIconSvg('play', 18)} ${this.t('startMatch')}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderLobby(): string {
    const room = this.roomState;
    if (!room) {
      return `<div class="screen-center"><div class="doodle-card menu-box"><p>${this.t('connectingRoom')}</p><button class="doodle-btn" id="btn-leave-lobby">${this.t('cancel')}</button></div></div>`;
    }
    const myId = this.onlineController?.getLocalPlayerId();
    const isHost = myId === room.hostId;
    const me = room.players.find((p) => p.id === myId);

    return `
      <div class="screen-center">
        <div class="doodle-card menu-box setup-card-compact stagger-item">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h2 style="margin:0">${this.t('lobbyTitle')}</h2>
            <span class="ui-ico-row" style="font-size:0.88rem">${renderUiIconSvg('eye', 16)} <span>${this.t('spectators')} ${room.spectatorCount}</span></span>
          </div>
          <div style="display:flex;gap:8px;align-items:center;justify-content:center">
            <div class="room-badge" style="margin:0">${escapeHtml(room.roomCode)}</div>
            <button class="doodle-btn doodle-btn-mint" id="btn-copy-invite" title="${this.t('copyInvite')}">${renderUiIconSvg('link', 16)} ${this.t('copyInvite')}</button>
          </div>
          ${this.renderRulePresetPickerHtml(isHost)}
          <div class="lobby-list">
            ${room.players
              .map((p) => {
                const pMeta = getPawnMeta(p.pawn, this.lang);
                const accMeta = p.accessory && p.accessory !== 'none' ? getAccessoryMeta(p.accessory, this.lang) : null;
                return `
              <div class="lobby-row">
                <div style="display:flex;align-items:center;gap:6px">
                  <span style="width:12px;height:12px;border-radius:50%;background:${PLAYER_COLORS[p.color].hex};border:2px solid var(--ink);display:inline-block"></span>
                  ${this.settings.colorblindMode ? `<span class="cb-shape">${this.colorShapes[p.color]}</span>` : ''}
                  <span>${pawnSvg(p.pawn, p.color, 24, p.accessory ?? 'none')}</span>
                  <b>${escapeHtml(p.name)}</b>
                  <span style="font-size:0.74rem;opacity:0.72">(${escapeHtml(pMeta.shortName)}${accMeta ? ` • ${escapeHtml(accMeta.shortName)}` : ''})</span>
                  ${p.id === room.hostId ? renderUiIconSvg('trophy', 14) : ''}
                  ${p.isBot ? '<span style="font-size:0.72rem;padding:0 5px;border:1.5px solid var(--ink);border-radius:6px;background:var(--blue)">BOT</span>' : ''}
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  ${p.id === myId ? `<button class="doodle-btn doodle-btn-blue" style="min-height:30px;padding:3px 9px;font-size:0.78rem" id="btn-lobby-studio" title="${this.t('studioTitle')}">${this.t('styleBtn')}</button>` : ''}
                  ${isHost && p.isBot ? `<button class="doodle-btn doodle-btn-pink" style="min-height:28px;padding:2px 8px;font-size:0.78rem" data-remove-bot="${p.id}" title="Remove Bot">✕</button>` : ''}
                  <span class="lobby-ready-pill ${p.ready ? 'is-ready' : 'is-wait'}">
                    ${p.ready ? this.t('readyTag') : this.t('notReadyTag')}
                  </span>
                </div>
              </div>`;
              })
              .join('')}
          </div>
          ${
            me
              ? `<div style="display:flex;flex-direction:column;gap:8px">
                  ${
                    isHost
                      ? `<div style="display:flex;gap:6px;align-items:center">
                           <select class="doodle-input" id="sel-lobby-bot-diff" style="min-height:38px;padding:4px 8px;width:118px">
                             <option value="santai" ${this.draftLobbyBotDiff === 'santai' ? 'selected' : ''}>Bot ${getBotDiffLabel('santai', this.lang)}</option>
                             <option value="pintar" ${this.draftLobbyBotDiff === 'pintar' ? 'selected' : ''}>Bot ${getBotDiffLabel('pintar', this.lang)}</option>
                             <option value="juara" ${this.draftLobbyBotDiff === 'juara' ? 'selected' : ''}>Bot ${getBotDiffLabel('juara', this.lang)}</option>
                           </select>
                           <button class="doodle-btn doodle-btn-blue" style="flex:1" id="btn-lobby-add-bot" ${room.players.length >= 6 ? 'disabled' : ''}>${this.t('hostAddBot')}</button>
                           <button class="doodle-btn doodle-btn-primary" style="flex:1" id="btn-lobby-start" ${room.players.length < 2 ? 'disabled' : ''}>${this.t('startMatch')}</button>
                         </div>`
                      : `<button class="doodle-btn ${me.ready ? 'doodle-btn-mint' : 'doodle-btn-primary'}" style="flex:1" id="btn-lobby-ready">${me.ready ? `${renderUiIconSvg('check', 16)} ${this.t('readyDone')}` : `${renderUiIconSvg('play', 16)} ${this.t('pressReady')}`}</button>`
                  }
                 </div>`
              : `<div class="subtitle">${this.t('spectatorWait')}</div>`
          }
          <button class="doodle-btn" id="btn-leave-lobby">${this.t('leaveRoom')}</button>
        </div>
      </div>
    `;
  }

  private countOwnedProps(state: GameState, playerId: string): number {
    let count = 0;
    for (const ps of Object.values(state.properties)) {
      if (ps.ownerId === playerId) count += 1;
    }
    return count;
  }

  private renderPlayerDeedSwatches(state: GameState, playerId: string): string {
    const chips: string[] = [];
    for (const g of Object.values(PROPERTY_GROUPS)) {
      const members = getPropertiesInGroup(g.id);
      const count = members.filter((m) => state.properties[m.tileId]?.ownerId === playerId).length;
      if (count <= 0) continue;
      const isMono = ownsFullGroup(state, playerId, g.id);
      chips.push(
        `<span class="ledger-swatch-dot ${isMono ? 'is-monopoly' : ''}" style="background:${g.hex}" title="${escapeHtml(g.name)} (${count}/${members.length})"></span>`,
      );
    }
    let rails = 0;
    let utils = 0;
    for (const [tid, ps] of Object.entries(state.properties)) {
      if (ps.ownerId !== playerId) continue;
      const prop = getPropertyAt(Number(tid));
      if (prop?.kind === 'rail') rails += 1;
      else if (prop?.kind === 'utility') utils += 1;
    }
    const en = this.lang === 'en';
    if (rails > 0) {
      chips.push(`<span class="ledger-swatch-dot" style="background:#7CC6FE" title="${en ? 'Stations' : 'Stasiun'} (${rails}/4)"></span>`);
    }
    if (utils > 0) {
      chips.push(`<span class="ledger-swatch-dot" style="background:#FFD166" title="${en ? 'Utilities' : 'Utilitas'} (${utils}/2)"></span>`);
    }
    return chips.length > 0 ? `<div class="ledger-deed-swatches">${chips.join('')}</div>` : '';
  }

  private hasBuildableProperty(state: GameState, player: Player): boolean {
    if (player.bankrupt) return false;
    for (const [tileStr, ps] of Object.entries(state.properties)) {
      if (ps.ownerId !== player.id || ps.houses >= 5) continue;
      const prop = getPropertyAt(Number(tileStr));
      if (!prop || prop.kind !== 'street' || !prop.groupId) continue;
      if (!ownsFullGroup(state, player.id, prop.groupId)) continue;
      const effCost = getEffectiveHouseCost(state, prop.houseCost ?? 0);
      if (player.money >= effCost) return true;
    }
    return false;
  }

  /** Renders an interactive 11x11 2D Monopoly perimeter radar map for quick overview & tile jump. */
  private renderMiniMapHtml(state: GameState): string {
    const en = this.lang === 'en';
    const activeId = state.turnOrder[state.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId() ?? activeId;

    const tileGridPos = (tileId: number): { col: number; row: number } => {
      if (tileId >= 1 && tileId <= 11) return { col: 12 - tileId, row: 11 };
      if (tileId >= 12 && tileId <= 21) return { col: 1, row: 11 - (tileId - 11) };
      if (tileId >= 22 && tileId <= 31) return { col: 1 + (tileId - 21), row: 1 };
      return { col: 11, row: 1 + (tileId - 31) };
    };

    const cells: string[] = [];
    for (let tid = 1; tid <= 40; tid++) {
      const { col, row } = tileGridPos(tid);
      const tile = TILES[tid - 1];
      const prop = getPropertyAt(tid);
      const ps = state.properties[tid];
      const owner = ps ? state.players.find((p) => p.id === ps.ownerId) : null;
      const occupants = state.players.filter((p) => !p.bankrupt && p.position === tid);

      let bg = '#FFFDF7';
      let glyph = '';
      if (tile?.kind === 'start') { bg = '#C8F3DC'; glyph = 'GO'; }
      else if (tile?.kind === 'jail') { bg = '#FFE4CE'; glyph = 'J'; }
      else if (tile?.kind === 'free_parking') { bg = '#FFF0B3'; glyph = 'P'; }
      else if (tile?.kind === 'goto_jail') { bg = '#FFD4DE'; glyph = '!'; }
      else if (tile?.kind === 'chance') { bg = '#FFE3EC'; glyph = '?'; }
      else if (tile?.kind === 'chest') { bg = '#DFF1FF'; glyph = '★'; }
      else if (tile?.kind === 'tax') { bg = '#FFE0E0'; glyph = '$'; }
      else if (tile?.kind === 'challenge') { bg = '#EFE6FF'; glyph = '⚔'; }
      else if (prop?.kind === 'rail') { bg = '#D9EEFF'; glyph = '⇥'; }
      else if (prop?.kind === 'utility') { bg = '#FFF3C4'; glyph = '⚡'; }
      else if (prop?.groupId) { bg = PROPERTY_GROUPS[prop.groupId]?.hex ?? '#FFFDF7'; }

      const ownerStyle = owner
        ? `box-shadow:inset 0 0 0 2px ${PLAYER_COLORS[owner.color].hex};`
        : '';
      const houseTag =
        ps && ps.houses > 0
          ? `<span class="mm-house-tag ${ps.houses >= 5 ? 'is-hotel' : ''}">${ps.houses >= 5 ? 'H' : ps.houses}</span>`
          : '';
      const pawnDots = occupants
        .map(
          (p) =>
            `<span class="mm-pawn-dot ${p.id === activeId ? 'is-active' : ''}" style="background:${PLAYER_COLORS[p.color].hex}" title="${escapeHtml(p.name)}"></span>`,
        )
        .join('');
      const label = prop ? `${prop.name}${prop.country ? ` (${prop.country})` : ''}` : getTileKindLabel(tile?.kind ?? 'start', this.lang);

      cells.push(`
        <button type="button" class="mm-cell ${ps?.mortgaged ? 'is-mortgaged' : ''}" data-mm-tile="${tid}" style="grid-column:${col};grid-row:${row};background:${bg};${ownerStyle}" title="#${tid} ${escapeHtml(label)}${owner ? ` • ${escapeHtml(owner.name)}` : ''}">
          ${glyph ? `<span class="mm-glyph">${glyph}</span>` : ''}
          ${houseTag}
          ${pawnDots ? `<span class="mm-pawns">${pawnDots}</span>` : ''}
        </button>
      `);
    }

    return `
      <div class="doodle-card minimap-drawer" role="dialog" aria-label="${en ? 'Board Radar Mini-Map' : 'Mini-Map Papan'}">
        <div class="minimap-head">
          <b>${renderUiIconSvg('globe', 14)} ${en ? 'World Board Radar' : 'Radar Papan Dunia'}</b>
          <button type="button" class="doodle-btn" id="btn-close-minimap" style="min-height:24px;padding:1px 7px;font-size:0.74rem">×</button>
        </div>
        <div class="minimap-grid">
          ${cells.join('')}
          <div class="mm-center-card">
            <div class="mm-center-title">DODMONO</div>
            <div class="mm-center-pot tabular-num">${en ? 'Pot' : 'Pot'}: <b>${formatMoneyShort(state.parkingPot)}</b></div>
            <button type="button" class="doodle-btn doodle-btn-mint mm-focus-btn" data-focus-player="${localId}">${en ? 'Focus Me' : 'Fokus Saya'}</button>
          </div>
        </div>
        <div class="minimap-foot">${en ? 'Click any space to inspect & jump camera' : 'Klik petak mana saja untuk detail & fokus kamera'}</div>
      </div>
    `;
  }

  private renderRaceProgressBarHtml(state: GameState, activeBuffs: string[] = [], mePlayer: Player | null = null): string {
    const en = this.lang === 'en';
    const activeId = state.turnOrder[state.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId();
    const me = mePlayer ?? state.players.find((p) => p.id === (localId ?? activeId));
    const curPos = me?.position ?? 1;
    const curProp = getPropertyAt(curPos);
    const curTile = TILES[curPos - 1];
    const standingLabel = curProp
      ? `#${curPos} ${curProp.name}`
      : `#${curPos} ${curTile ? curTile.kind.toUpperCase() : ''}`;

    const marketId = getActiveMarketEventId(state);
    const marketMeta = MARKET_EVENT_META[marketId];
    const marketTurns = state.marketEvent?.turnsRemaining ?? 0;
    const marketSeg =
      marketId !== 'normal' && marketTurns > 0
        ? `<span class="ribbon-seg is-market" style="--mkt:${marketMeta.color}" title="${escapeHtml(en ? marketMeta.descEn : marketMeta.descId)}">
             ${renderUiIconSvg('spark', 13)} <b>${escapeHtml(en ? marketMeta.nameEn : marketMeta.nameId)} (${marketTurns}x)</b>
           </span>`
        : '';
    const missionSeg = me?.mission
      ? `<span class="ribbon-seg is-mission ${me.mission.completed ? 'is-done' : ''}" title="${escapeHtml(formatMissionText(me.mission, this.lang))}">
           ${renderUiIconSvg('mission', 13)} <span>${escapeHtml(formatMissionText(me.mission, this.lang))}</span>
         </span>`
      : '';
    const buffSeg =
      activeBuffs.length > 0
        ? `<span class="ribbon-seg is-buff">${renderUiIconSvg('spark', 12)} <span>${escapeHtml(activeBuffs.join(' • '))}</span></span>`
        : '';

    return `
      <div class="hud-unified-ribbon tabular-num" aria-label="${en ? 'Match Status Ribbon' : 'Status Permainan'}">
        <span class="ribbon-seg" title="${en ? 'Turn Progress' : 'Giliran Berjalan'}">
          ${renderUiIconSvg('timer', 13)} <span>${en ? 'Turn' : 'Giliran'} <b>${state.turnNumber}/${state.turnLimit}</b></span>
        </span>
        <button type="button" class="ribbon-seg ribbon-btn ${state.parkingPot > 0 ? 'has-pot' : ''}" data-inspect-tile="21" title="${en ? 'Free Parking Pot (Tile 21)' : 'Pot Parkir Bebas (Petak 21)'}">
          <span>${en ? 'Parking' : 'Parkir'} <b>${formatMoneyShort(state.parkingPot)}</b></span>
        </button>
        <button type="button" class="ribbon-seg ribbon-btn monopoly-tile-pill" data-inspect-tile="${curPos}" title="${en ? 'Inspect current tile deed' : 'Lihat detail petak ini'}">
          ${renderUiIconSvg('home', 13)} <span>${escapeHtml(standingLabel)}</span>
        </button>
        <button type="button" class="ribbon-seg ribbon-btn is-map-btn" data-open-board-tab="1" title="${en ? 'Open Board Map & Tycoon Ranking' : 'Buka Peta & Peringkat Taipan'}">
          ${renderUiIconSvg('trophy', 13)} <span>${en ? 'Tycoons' : 'Taipan'}</span>
        </button>
        ${marketSeg}
        ${buffSeg}
        ${missionSeg}
      </div>
    `;
  }

  private renderGameHud(): string {
    const state = this.gameState;
    if (!state) return '';
    const activeId = state.turnOrder[state.currentTurnIndex];
    const localId = this.controller?.getLocalPlayerId();
    const isTurnOwner = !this.controller?.isSpectator() && activeId === localId;
    const isMyTurn = isTurnOwner && !this.isAnimating;
    const canRollNow = isTurnOwner && state.phase === 'TURN_BEGIN' && !this.rollRequestPending;
    const me = state.players.find((p) => p.id === (localId ?? activeId));
    const camOverview = this.scene.getPreferredCameraMode() === 'overview';
    const myShopCost = me ? getPlayerShopCost(me.pawn, state.rulePreset) : SHOP_COST;
    const canBuyStarItem = Boolean(
      me &&
        isMyTurn &&
        state.phase === 'TURN_BEGIN' &&
        !me.bankrupt &&
        me.money >= myShopCost &&
        me.items.length < 2,
    );
    const hasTradableRivals = Boolean(
      me &&
        isMyTurn &&
        state.phase === 'TURN_BEGIN' &&
        !me.bankrupt &&
        state.players.some((p) => p.id !== me.id && !p.bankrupt),
    );

    const en = this.lang === 'en';
    const activeBuffs: string[] = [];
    if (me?.activeGoldenDice) activeBuffs.push(en ? 'Golden Die' : 'Dadu Emas');
    if (me?.activeBrake) activeBuffs.push(en ? 'Brake ≤3' : 'Rem ≤3');
    if (me?.activeTurbo) activeBuffs.push('Turbo +2');
    if (me?.activeDoubleMoney) activeBuffs.push(en ? '2x Cash' : '2x Uang');

    return `
      <div class="hud-top">
        <div class="turn-strip">
          ${state.turnOrder
            .map((pid) => {
              const p = state.players.find((x) => x.id === pid)!;
              const isAct = pid === activeId;
              const streak = p.challengeStreak ?? 0;
              const meta = getPawnMeta(p.pawn, this.lang);
              const cname = getColorName(p.color, this.lang);
              const ownedCount = this.countOwnedProps(state, p.id);
              const netWorth = computeNetWorth(state, p);
              const lastOut = this.lastChallengeOutcomes.get(p.id);
              const lastArchName = lastOut ? getArchetypeMeta(lastOut.archetype, this.lang).name : '';
              const lastBadgeTitle = lastOut
                ? en
                  ? `Last challenge (${lastArchName} @ Tile ${lastOut.tileId}): ${lastOut.success ? 'Succeeded' : 'Failed'}`
                  : `Tantangan terakhir (${lastArchName} @ Pt.${lastOut.tileId}): ${lastOut.success ? 'Berhasil' : 'Gagal'}`
                : '';
              const cashDelta = this.recentCashDeltas.get(p.id) ?? 0;
              const deltaChip =
                cashDelta !== 0
                  ? `<span class="ledger-cash-delta tabular-num ${cashDelta > 0 ? 'is-gain' : 'is-loss'}">${cashDelta > 0 ? '+' : '-'}${formatMoneyShort(Math.abs(cashDelta))}</span>`
                  : '';
              return `
                <div class="player-pill player-pill-clickable ${isAct ? 'active' : ''} ${!p.connected ? 'disconnected' : ''} ${p.bankrupt ? 'is-bankrupt' : ''}" data-focus-player="${p.id}" style="--pcol:${PLAYER_COLORS[p.color].hex}" title="${escapeHtml(meta.name)} (${escapeHtml(meta.perkTitle)}: ${escapeHtml(meta.perkDesc)}) • Net: ${formatMoney(netWorth)}">
                  ${this.settings.colorblindMode ? `<span class="cb-shape" title="${escapeHtml(cname)}">${this.colorShapes[p.color]}</span>` : ''}
                  <span>${pawnSvg(p.pawn, p.color, 26, p.accessory ?? 'none')}</span>
                  <div class="ledger-card-body">
                    <div class="ledger-name-row">
                      <b>${escapeHtml(p.name)}</b>
                      ${deltaChip}
                      ${p.bankrupt ? `<span class="bankrupt-pill">${en ? 'BANKRUPT' : 'BANGKRUT'}</span>` : ''}
                      ${p.jailTurns > 0 ? `<span class="jail-pill" title="${en ? 'In Jail' : 'Di Penjara'}">${en ? 'JAIL' : 'PENJARA'} ${p.jailTurns}</span>` : ''}
                      ${p.jailFreeCards > 0 ? `<span class="key-pill" title="${en ? 'Jail Free Card' : 'Kartu Bebas Penjara'}">${en ? 'FREE' : 'BEBAS'}×${p.jailFreeCards}</span>` : ''}
                      ${p.shields > 0 ? renderItemSvg('shield', 14) : ''}
                      ${streak >= 2 ? `<span class="streak-badge" title="${en ? 'Challenge Streak!' : 'Kombo Tantangan!'}">${renderUiIconSvg('flame', 12)}x${streak}</span>` : ''}
                      ${
                        lastOut && !p.bankrupt
                          ? `<span class="challenge-status-chip ${lastOut.success ? 'is-win' : 'is-fail'}" title="${escapeHtml(lastBadgeTitle)}">${lastOut.success ? '✓' : '✗'}</span>`
                          : ''
                      }
                    </div>
                    <div class="tabular-num ledger-meta-line">
                      ${
                        state.rulePreset === 'zama_vault' && p.id !== localId && !p.bankrupt
                          ? `<span class="cdod-encrypted-pill" title="ERC-7984 Confidential Balance — Rival ACL Denied">🔒 cDOD ••••</span>`
                          : state.rulePreset === 'zama_vault' && p.id === localId && !this.zama?.isSelfBalanceRevealed()
                            ? `<span class="cdod-encrypted-pill" title="Masked — open Vault tab to userDecrypt">🔒 cDOD ••••</span>`
                            : `<span class="ledger-cash-text" data-money-pid="${p.id}">${formatMoney(this.getDisplayedMoney(p.id, p.money))}</span>${
                                state.rulePreset === 'zama_vault' && p.id === localId
                                  ? `<span class="cdod-decrypted-pill" title="Decrypted via EIP-712 userDecrypt">cDOD 🔓</span>`
                                  : ''
                              }`
                      }
                      <span class="ledger-tile-sub">${ownedCount} ${en ? 'deeds' : 'akta'} · ${this.t('tileShort')}${p.position}</span>
                    </div>
                    ${this.renderPlayerDeedSwatches(state, p.id)}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="hud-actions-top">
          <div class="player-pill tabular-num" id="hud-turn-timer" style="display:none;font-weight:700"></div>
          <div class="hud-utility-dock">
            <button class="doodle-btn hud-icon-btn ${this.minimapOpen ? 'is-on' : ''}" id="btn-hud-minimap" title="${en ? 'World Board Mini-Map [M]' : 'Mini-Map Papan Dunia [M]'}">${renderUiIconSvg('globe', 16)}</button>
            <button class="doodle-btn hud-icon-btn" id="btn-hud-cam" title="${camOverview ? (en ? 'Follow Pawn [C]' : 'Mode Ikuti Pion [C]') : (en ? 'Overview Camera [C]' : 'Mode Lihat Penuh [C]')}">${renderUiIconSvg('camera', 16)}</button>
            <button class="doodle-btn hud-icon-btn" id="btn-hud-reset-cam" title="${en ? 'Reset Camera' : 'Kembalikan Sudut Kamera'}">${renderUiIconSvg('reset', 16)}</button>
            <button class="doodle-btn hud-icon-btn ${this.hudCompact ? 'is-on' : ''}" id="btn-hud-peek" title="${this.hudCompact ? (en ? 'Show HUD Overlay' : 'Tampilkan Overlay HUD') : (en ? 'Peek Board' : 'Intip Papan Penuh')}">${renderUiIconSvg('eye', 16)}</button>
            <button class="doodle-btn hud-icon-btn ${!this.settings.musicEnabled ? 'hud-btn-off' : ''}" id="btn-hud-music" title="${this.t('musicLabel')}">${renderUiIconSvg('music', 16)}</button>
            <button class="doodle-btn hud-icon-btn ${this.settings.muted ? 'hud-btn-off' : ''}" id="btn-hud-mute" title="${this.t('muteLabel')}">${renderUiIconSvg(this.settings.muted ? 'muted' : 'sound', 16)}</button>
            <button class="doodle-btn hud-icon-btn ${this.showLegendPopover ? 'is-on' : ''}" id="btn-hud-legend" title="${en ? 'Board Guide & Rules [G]' : 'Panduan Papan & Aturan [G]'}">${renderUiIconSvg('book', 16)}</button>
            <button class="doodle-btn hud-icon-btn" id="btn-hud-settings" title="${this.t('settingsTitle')}">${renderUiIconSvg('settings', 16)}</button>
          </div>
          <button class="doodle-btn doodle-btn-pink hud-leave-btn" id="btn-hud-leave" title="${this.t('leaveRoom')}">${renderUiIconSvg('leave', 15)}<span class="hud-btn-label">${en ? 'Leave' : 'Keluar'}</span></button>
        </div>
        ${this.showLegendPopover ? this.renderLegendPopoverHtml(state) : ''}
        ${this.minimapOpen ? this.renderMiniMapHtml(state) : ''}
      </div>

      ${
        !this.hudCompact && this.activityFeed.length > 0
          ? `<div class="activity-feed-dock">
               <button class="doodle-btn" style="min-height:30px;padding:3px 9px;font-size:0.75rem" id="btn-toggle-feed">${this.feedOpen ? this.t('hideLog') : `${this.t('logCount')} (${this.activityFeed.length})`}</button>
               ${
                 this.feedOpen
                   ? `<div class="activity-feed" aria-label="Activity Feed">
                        ${this.activityFeed
                          .slice(0, 5)
                          .map(
                            (entry) =>
                              `<div class="activity-feed-item"><span class="hud-feed-icon">${this.renderActivityIcon(entry.icon, 13)}</span><span>${escapeHtml(entry.text)}</span></div>`,
                          )
                          .join('')}
                      </div>`
                   : ''
               }
             </div>`
          : ''
      }

      ${
        !this.hudCompact
          ? `<div class="emote-dock">
               ${
                 this.emoteTrayOpen
                   ? `<div class="doodle-card emote-tray">
                       ${EMOTE_LIST.map((em) => `<button class="doodle-btn emote-choice-btn" data-send-emote="${em.id}" title="${escapeHtml(getEmoteLabel(em.id, this.lang))}">${renderEmoteSvg(em.id, 22)}</button>`).join('')}
                      </div>`
                   : ''
               }
               <button class="doodle-btn doodle-btn-blue" id="btn-toggle-emote">
                 <span class="ui-ico-row">${renderUiIconSvg('sticker', 16)}<span>${this.t('sticker')}</span></span>
               </button>
             </div>`
          : ''
      }

      <div class="hud-bottom">
        ${
          !this.hudCompact && canRollNow && me && me.jailTurns === 0
            ? `<div class="your-turn-spotlight">
                 <span class="spotlight-dot" style="background:${PLAYER_COLORS[me.color].hex}"></span>
                 <b>${en ? 'YOUR TURN' : 'GILIRANMU'}</b>
                 <span class="spotlight-keys">[Space] ${en ? 'Roll' : 'Lempar'} · [P] ${en ? 'Deeds' : 'Properti'} · [M] ${en ? 'Map' : 'Peta'} · [C] ${en ? 'Cam' : 'Kamera'}</span>
               </div>`
            : ''
        }
        ${!this.hudCompact ? this.renderRaceProgressBarHtml(state, activeBuffs, me ?? null) : ''}
        ${
          !this.hudCompact && isMyTurn && state.phase === 'TURN_BEGIN' && me && me.jailTurns > 0
            ? `<div class="hud-jail-bar">
                 <span>${en ? `In Jail (${me.jailTurns} tries)` : `Di Penjara (sisa ${me.jailTurns}x)`}</span>
                 ${me.jailFreeCards > 0 ? `<button class="doodle-btn doodle-btn-mint" id="btn-jail-card">${en ? 'Use Free Card' : 'Pakai Kartu Bebas'}</button>` : ''}
                 <button class="doodle-btn doodle-btn-yellow" id="btn-jail-pay" ${me.money < JAIL_FINE ? 'disabled' : ''}>${en ? `Pay ${formatMoneyShort(JAIL_FINE)}` : `Bayar ${formatMoneyShort(JAIL_FINE)}`}</button>
               </div>`
            : ''
        }
        <div class="hud-bottom-bar">
          <div class="item-slots">
            <button class="doodle-btn doodle-btn-blue portfolio-open-btn" id="btn-open-portfolio" title="${en ? 'Manage Properties, Houses & Mortgage' : 'Kelola Properti, Rumah & Hipotek'}">
              ${renderUiIconSvg('home', 16)}
              <span>${this.t('propertiesBtn')}${me ? ` (${this.countOwnedProps(state, me.id)})` : ''}</span>
              ${me && isMyTurn && state.phase === 'TURN_BEGIN' && this.hasBuildableProperty(state, me) ? `<span class="hud-build-badge">${this.t('buildableHint')}</span>` : ''}
            </button>
            ${
              hasTradableRivals
                ? `<button class="doodle-btn doodle-btn-yellow portfolio-open-btn" id="btn-open-trade" title="${en ? 'Propose Trade Deal' : 'Ajukan Trade'}">
                     ${renderUiIconSvg('users', 16)}
                     <span>${this.t('tradeBtn')}</span>
                   </button>`
                : ''
            }
            ${[0, 1]
              .map((idx) => {
                const item = me?.items[idx];
                const keyHint = idx === 0 ? '[Q]' : '[W]';
                if (!item) {
                  return `<button class="doodle-btn item-slot-btn" disabled title="${this.t('empty')} ${keyHint}">-</button>`;
                }
                const im = getItemMeta(item, this.lang);
                return `<button class="doodle-btn doodle-btn-mint item-slot-btn" data-use-item="${idx}" ${!isMyTurn || state.phase !== 'TURN_BEGIN' ? 'disabled' : ''} title="${escapeHtml(im.name)} ${keyHint}: ${escapeHtml(im.description)}">
                  ${renderItemSvg(item, 22)}
                  <span>${escapeHtml(im.name.split(' ')[0])}</span>
                </button>`;
              })
              .join('')}
            ${
              me && !this.controller?.isSpectator()
                ? `<button class="doodle-btn shop-buy-btn" id="btn-buy-star-item" ${!canBuyStarItem ? 'disabled' : ''} title="${escapeHtml(this.t('buyTooltip'))} (${formatMoney(myShopCost)}) [B]">
                     ${renderUiIconSvg('shop', 18)}
                     <span class="tabular-num">${me.items.length >= 2 ? this.t('bagFull') : `${this.t('shopCost')} ${formatMoneyShort(myShopCost)}`}</span>
                   </button>`
                : ''
            }
          </div>

          ${
            state.phase === 'ROLL' && state.pendingRoll && isMyTurn && me
              ? `<div style="display:flex;gap:8px;flex:1">
                  ${state.pendingRoll.diceValues
                    .map((val, idx) => {
                      const prev = previewDiceLanding(
                        BOARD_LAYOUT,
                        me.position,
                        val,
                        Boolean(state.pendingRoll?.usedTurbo),
                        me.pawn,
                      );
                      const destTile = TILES[prev.to - 1];
                      const destProp = getPropertyAt(prev.to);
                      const destPs = state.properties[prev.to];
                      const isDanger = destTile?.kind === 'goto_jail' || destTile?.kind === 'tax' || (destPs && !destPs.mortgaged && destPs.ownerId !== me.id);
                      const isOpportunity = prev.to === 1 || destTile?.kind === 'free_parking' || (destProp && !destPs);
                      const hintCls = isOpportunity ? 'is-ladder' : isDanger ? 'is-snake' : '';
                      const hintTxt = destProp
                        ? `${this.t('tileShort')}${prev.to} • ${destProp.name}${destPs ? (destPs.ownerId === me.id ? (en ? ' (Yours)' : ' (Milikmu)') : (en ? ' (Rent!)' : ' (Sewa!)')) : ` (${formatMoneyShort(destProp.price)})`}`
                        : `→ ${this.t('tileShort')}${prev.to} • ${destTile ? destTile.kind.toUpperCase() : ''}`;
                      return `<button class="doodle-btn dice-pick-btn" data-pick-dice="${idx}" title="[${idx + 1}]">
                        <span>[${idx + 1}] ${en ? 'Pick' : 'Pilih'} ${val}</span>
                        <span class="dice-pick-hint ${hintCls} tabular-num">${escapeHtml(hintTxt)}</span>
                      </button>`;
                    })
                    .join('')}
                 </div>`
              : (() => {
                  const localPlayer = state.players.find((p) => p.id === localId) ?? null;
                  const forecastHint =
                    canRollNow && localPlayer ? this.computeTurnForecastHint(state, localPlayer) : null;
                  return `<button class="doodle-btn roll-btn roll-btn-classic ${canRollNow ? 'is-your-turn' : ''}" id="btn-roll-dice" ${!canRollNow ? 'disabled' : ''}>
                  ${
                    this.controller?.isSpectator()
                      ? `<span class="roll-main-row">${this.t('spectatorMode')}</span>`
                      : canRollNow
                        ? `<span class="roll-main-row">${renderUiIconSvg('dice', 22)} <span>${localPlayer && localPlayer.jailTurns > 0 ? (en ? 'Try Doubles (Jail)' : 'Lempar Kembar (Penjara)') : `${this.t('rollDice')}!`}</span></span>${forecastHint ? `<span class="roll-sub-hint">${escapeHtml(forecastHint)}</span>` : ''}`
                        : this.rollRequestPending
                          ? `<span class="roll-main-row">${en ? 'Rolling...' : 'Melempar...'}</span>`
                          : `<span class="roll-main-row">${this.t('turnOther')} ${escapeHtml(state.players.find((p) => p.id === activeId)?.name ?? '')}</span>`
                  }
                 </button>`;
                })()
          }
        </div>
      </div>
    `;
  }

  private renderChallengeModalShell(): string {
    const modal = this.activeChallengeModal;
    if (!modal) return '';
    const ch = modal.challenge;
    const en = this.lang === 'en';
    const archMeta = getArchetypeMeta(ch.archetype, this.lang);
    const giftVariantId =
      (ch.params?.variant as { id?: string } | undefined)?.id ??
      String(ch.params?.variantId ?? '');
    const giftLoc =
      ch.archetype === 'gift_trap'
        ? getLocalizedGiftVariant(
            giftVariantId,
            ch.title,
            ch.flavorText,
            this.lang,
          )
        : null;
    const displayTitle = giftLoc ? giftLoc.title : archMeta.name;
    const displayFlavor = giftLoc ? giftLoc.flavorText : archMeta.instruction;
    const owner = this.gameState?.players.find((p) => p.id === modal.localParticipantId);
    const challenger = this.gameState?.players.find((p) => p.id === ch.ownerPlayerId);
    const rival = ch.opponentId ? this.gameState?.players.find((p) => p.id === ch.opponentId) : undefined;
    const others = (this.gameState?.players ?? []).filter((p) => p.id !== ch.ownerPlayerId && !p.bankrupt);

    return `
      <div class="challenge-backdrop">
        <div class="doodle-card challenge-modal">
          <div class="challenge-header">
            <div>
              <div style="font-size:0.82rem;opacity:0.8">${this.t('tileLabel')} ${ch.tileId} • ${escapeHtml(archMeta.name)} ${ch.mode === 'duel' ? '• DUEL 1v1' : ''}</div>
              <h3 style="margin:2px 0">${escapeHtml(displayTitle)}</h3>
              ${
                ch.mode === 'duel' && challenger && rival && modal.duelPicked
                  ? `<div style="font-size:0.85rem;display:inline-flex;align-items:center;gap:5px">${pawnSvg(challenger.pawn, challenger.color, 18, challenger.accessory ?? 'none')} <b>${escapeHtml(challenger.name)}</b> <span style="opacity:0.75">vs</span> ${pawnSvg(rival.pawn, rival.color, 18, rival.accessory ?? 'none')} <b>${escapeHtml(rival.name)}</b></div>`
                  : owner
                    ? `<div style="font-size:0.85rem;display:inline-flex;align-items:center;gap:5px">${pawnSvg(owner.pawn, owner.color, 20, owner.accessory ?? 'none')} <b>${escapeHtml(owner.name)}</b> <span style="opacity:0.75">• ${escapeHtml(getPawnMeta(owner.pawn, this.lang).shortName)}</span></div>`
                    : ''
              }
            </div>
            <div class="challenge-timer-ring">
              <svg width="52" height="52">
                <circle cx="26" cy="26" r="21" fill="none" stroke="#E5DAC5" stroke-width="5"/>
                <circle id="timer-circle-prog" cx="26" cy="26" r="21" fill="none" stroke="#2B2A33" stroke-width="5" stroke-linecap="round"/>
              </svg>
              <span id="timer-sec-text">${Math.ceil(ch.durationMs / 1000)}</span>
            </div>
          </div>
          <p style="margin:6px 0 12px;font-size:0.95rem">${escapeHtml(displayFlavor)}</p>
          ${
            !modal.duelPicked
              ? `<div class="mg-wrap">
                  <div class="mg-sub">${this.t('pickDuelRival')}</div>
                  ${others
                    .map(
                      (o, idx) => `<button class="doodle-btn doodle-btn-primary" style="width:100%" data-duel-opp="${o.id}"><span class="mg-key-pill">${idx + 1}</span> ${pawnSvg(o.pawn, o.color, 24, o.accessory ?? 'none')} ${en ? 'Challenge' : 'Tantang'} ${escapeHtml(o.name)} (${this.t('tileShort')}${o.position} • ${formatMoneyShort(o.money)})</button>`,
                    )
                    .join('')}
                 </div>`
              : `<div id="challenge-mg-body"></div>`
          }
          ${
            modal.stamp
              ? `<div class="stamp-overlay">
                  <div class="stamp-badge ${modal.stamp.success ? 'stamp-win' : 'stamp-lose'}">
                    ${escapeHtml(
                      modal.stamp.success
                        ? challenger && challenger.id !== this.controller?.getLocalPlayerId()
                          ? en
                            ? `✅ ${challenger.name} SUCCEEDED!`
                            : `✅ ${challenger.name} BERHASIL!`
                          : `✅ ${this.t('youWinChallenge')}`
                        : challenger && challenger.id !== this.controller?.getLocalPlayerId()
                          ? en
                            ? `❌ ${challenger.name} FAILED!`
                            : `❌ ${challenger.name} GAGAL!`
                          : en
                            ? '❌ CHALLENGE FAILED!'
                            : '❌ YAAH... GAGAL!',
                    )}
                  </div>
                  <p style="margin-top:14px;font-size:1.05rem">${escapeHtml(modal.stamp.summary)}</p>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  private computeSuperlatives(state: GameState): SuperlativeAward[] {
    const players = state.players;
    if (players.length === 0) return [];
    const pickBest = (scoreFn: (p: Player) => number): Player | null => {
      const sorted = [...players].sort((a, b) => scoreFn(b) - scoreFn(a));
      return scoreFn(sorted[0]) > 0 ? sorted[0] : null;
    };

    const en = this.lang === 'en';
    const awards: SuperlativeAward[] = [];
    const tycoon = pickBest((p) => computeNetWorth(state, p));
    if (tycoon) awards.push({ icon: 'trophy', label: `${en ? 'Property Mogul' : 'Sultan Tajir'}: ${tycoon.name} (${formatMoneyShort(computeNetWorth(state, tycoon))})` });
    const landlord = pickBest((p) => p.stats.propertiesBought);
    if (landlord) awards.push({ icon: 'star', label: `${en ? 'Deed Collector' : 'Juragan Properti'}: ${landlord.name} (${landlord.stats.propertiesBought})` });
    const rentKing = pickBest((p) => p.stats.rentCollected);
    if (rentKing) awards.push({ icon: 'spark', label: `${en ? 'Rent Magnet' : 'Raja Sewa'}: ${rentKing.name} (${formatMoneyShort(rentKing.stats.rentCollected)})` });
    const challengeAce = pickBest((p) => p.stats.challengesWon);
    if (challengeAce) awards.push({ icon: 'brain', label: `${en ? 'Arena Ace' : 'Jagoan Mini-Game'}: ${challengeAce.name} (${challengeAce.stats.challengesWon}x)` });
    const jailBird = pickBest((p) => p.stats.jailTrips);
    if (jailBird) awards.push({ icon: 'snake', label: `${en ? 'Frequent Flyer (Jail)' : 'Langganan Penjara'}: ${jailBird.name} (${jailBird.stats.jailTrips}x)` });
    const itemPro = pickBest((p) => p.stats.itemsUsed);
    if (itemPro) awards.push({ icon: { item: 'surprise' }, label: `${en ? 'Tactical Master' : 'Ahli Item'}: ${itemPro.name} (${itemPro.stats.itemsUsed}x)` });
    return awards.slice(0, 4);
  }

  private renderPodiumModal(): string {
    const state = this.gameState;
    const podium = state?.podium ?? [];
    if (!state || podium.length === 0) return '';
    const isHost = this.modeIsHostOrLocal();
    const awards = this.computeSuperlatives(state);
    const en = this.lang === 'en';

    return `
      <div class="challenge-backdrop">
        <div class="doodle-card menu-box setup-card-compact stagger-item" style="max-width:520px">
          <h1 class="game-logo modal-heading">${renderUiIconSvg('trophy', 24)} <span>${en ? 'Tycoon Podium!' : 'Podium Taipan!'}</span></h1>
          <div class="podium-stage">
            ${podium
              .slice(0, 3)
              .map(
                (entry) => `
              <div class="podium-col podium-rank-${entry.rank}">
                <div class="tabular-num" style="font-size:1.25rem;font-weight:700">#${entry.rank}</div>
                <div>${pawnSvg(entry.pawn, entry.color, 36, entry.accessory ?? 'none')}</div>
                <div>${this.settings.colorblindMode ? `<span class="cb-shape">${this.colorShapes[entry.color]}</span> ` : ''}<b>${escapeHtml(entry.name)}</b></div>
                <div style="font-size:0.74rem;opacity:0.78">${escapeHtml(getPawnMeta(entry.pawn, this.lang).shortName)}</div>
                <div class="tabular-num" style="font-size:0.84rem">${formatMoney(entry.netWorth)}</div>
              </div>`,
              )
              .join('')}
          </div>
          <div class="lobby-list">
            ${podium
              .map((e) => {
                const pl = state.players.find((p) => p.id === e.playerId);
                const propsN = this.countOwnedProps(state, e.playerId);
                const sub = pl?.bankrupt
                  ? (en ? 'Bankrupt' : 'Bangkrut')
                  : `${propsN} 🏠 • ${formatMoney(e.netWorth)}`;
                return `<div class="lobby-row"><span style="display:inline-flex;align-items:center;gap:6px">#${e.rank} ${this.settings.colorblindMode ? `<span class="cb-shape">${this.colorShapes[e.color]}</span>` : ''}${pawnSvg(e.pawn, e.color, 22, e.accessory ?? 'none')} <b>${escapeHtml(e.name)}</b></span><span class="tabular-num">${sub}</span></div>`;
              })
              .join('')}
          </div>
          ${
            awards.length > 0
              ? `<div class="podium-awards">
                   ${awards.map((a) => `<span class="award-chip"><span class="ui-ico-row">${this.renderActivityIcon(a.icon, 14)}<span>${escapeHtml(a.label)}</span></span></span>`).join('')}
                 </div>`
              : ''
          }
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
            ${isHost ? `<button class="doodle-btn doodle-btn-primary" style="flex:1" id="btn-podium-rematch">${renderUiIconSvg('reset', 16)} ${this.t('playAgain')}</button>` : ''}
            <button class="doodle-btn" style="flex:1" id="btn-podium-menu">${renderUiIconSvg('home', 16)} ${this.t('mainMenu')}</button>
            <button class="doodle-btn doodle-btn-pink" id="btn-podium-support">${renderUiIconSvg('heart', 16)} ${this.t('supportBtn')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private modeIsHostOrLocal(): boolean {
    if (!this.controller) return false;
    if (this.controller.mode !== 'online') return true;
    const myId = this.onlineController?.getLocalPlayerId();
    return Boolean(myId && this.roomState?.hostId === myId);
  }

  private openCharacterStudio(mode: 'profile' | 'local' | 'lobby', localIndex = 0): void {
    if (mode === 'local') {
      this.studioContext = {
        mode: 'local',
        localIndex,
        name: this.draftLocalNames[localIndex] || PAWN_META[this.draftLocalPawns[localIndex]].shortName,
        pawn: this.draftLocalPawns[localIndex],
        color: this.draftLocalColors[localIndex],
        accessory: this.draftLocalAccessories[localIndex],
      };
    } else if (mode === 'lobby' && this.roomState) {
      const myId = this.onlineController?.getLocalPlayerId();
      const me = this.roomState.players.find((p) => p.id === myId);
      this.studioContext = {
        mode: 'lobby',
        name: me?.name ?? this.draftName,
        pawn: me?.pawn ?? this.draftPawn,
        color: me?.color ?? this.draftColor,
        accessory: me?.accessory ?? this.draftAccessory,
      };
    } else {
      this.studioContext = {
        mode: 'profile',
        name: this.draftName,
        pawn: this.draftPawn,
        color: this.draftColor,
        accessory: this.draftAccessory,
      };
    }
    this.scene.setExternalPause(true);
    this.renderModalsLayer();
  }

  private closeCharacterStudio(applyChanges: boolean): void {
    const ctx = this.studioContext;
    if (applyChanges && ctx) {
      const candidate =
        ctx.name.trim() ||
        (ctx.mode === 'local' ? PAWN_META[ctx.pawn].shortName : sanitizeUsernameOrFallback(this.draftName, 'Pemain'));
      const nameCheck = validateUsername(candidate);
      if (!nameCheck.ok) {
        const errText = localizeText(nameCheck.error ?? 'Username tidak diizinkan.', this.lang);
        const errEl = this.modalLayer.querySelector<HTMLElement>('#studio-name-error');
        const inpEl = this.modalLayer.querySelector<HTMLInputElement>('#inp-studio-name');
        if (errEl) {
          errEl.textContent = errText;
          errEl.style.display = 'block';
        }
        inpEl?.classList.add('is-invalid');
        inpEl?.focus();
        this.showToast(errText);
        return;
      }

      const cleanName = nameCheck.sanitized;
      if (ctx.mode === 'local' && ctx.localIndex !== undefined) {
        const idx = ctx.localIndex;
        const prevShort = PAWN_META[this.draftLocalPawns[idx]].shortName;
        this.draftLocalPawns[idx] = ctx.pawn;
        this.draftLocalColors[idx] = ctx.color;
        this.draftLocalAccessories[idx] = ctx.accessory;
        if (cleanName && cleanName !== prevShort) {
          this.draftLocalNames[idx] = cleanName;
        } else if (cleanName === prevShort || !cleanName) {
          this.draftLocalNames[idx] = PAWN_META[ctx.pawn].shortName;
        }
      } else if (ctx.mode === 'lobby') {
        this.onlineController?.customize({
          playerName: cleanName,
          pawn: ctx.pawn,
          color: ctx.color,
          accessory: ctx.accessory,
        });
      } else {
        this.draftName = cleanName;
        this.draftPawn = ctx.pawn;
        this.draftColor = ctx.color;
        this.draftAccessory = ctx.accessory;
      }
    }

    this.studioPreviewStage?.dispose();
    this.studioPreviewStage = null;
    this.studioContext = null;
    this.scene.setExternalPause(false);
    this.renderModalsLayer();
    this.renderMainLayer();
  }

  private renderStudioBioCardHtml(pawn: PawnId, color: PlayerColorId, accessory: AccessoryId): string {
    const meta = getPawnMeta(pawn, this.lang);
    const acc = getAccessoryMeta(accessory, this.lang);
    const colName = getColorName(color, this.lang);
    return `
      <div class="char-bio-card studio-bio-box">
        <div class="char-bio-top">
          <b>${escapeHtml(meta.name)}</b>
          <span class="char-role-tag">${escapeHtml(meta.title)}</span>
        </div>
        <div style="font-size:0.82rem;opacity:0.82">${escapeHtml(colName)} • ${escapeHtml(acc.name)}</div>
        <div class="char-perk-pill"><b>${escapeHtml(meta.perkTitle)}:</b> ${escapeHtml(meta.perkDesc)}</div>
      </div>
    `;
  }

  private renderCharacterStudioModal(): string {
    const ctx = this.studioContext;
    if (!ctx) return '';
    const pawns = Object.keys(PAWN_META) as PawnId[];
    const accessories = Object.keys(ACCESSORY_META) as AccessoryId[];
    const colors = Object.keys(PLAYER_COLORS) as PlayerColorId[];
    const titleLabel =
      ctx.mode === 'local' && ctx.localIndex !== undefined
        ? `${this.t('studioPlayerTitle')} ${ctx.localIndex + 1}`
        : this.t('studioTitle');

    return `
      <div class="challenge-backdrop">
        <div class="doodle-card studio-modal stagger-item">
          <div class="studio-header">
            <div>
              <h2 style="margin:0">${titleLabel}</h2>
              <small style="opacity:0.75">${this.t('studioSubtitle')}</small>
            </div>
            <button class="doodle-btn" id="btn-studio-cancel" style="min-height:40px;padding:6px 12px" aria-label="${this.t('close')}">✕</button>
          </div>
          <div class="studio-layout">
            <div class="studio-stage-col">
              <div class="studio-preview-box">
                <div id="studio-preview-stage" class="studio-preview-stage">
                  ${pawnSvg(ctx.pawn, ctx.color, 130, ctx.accessory)}
                </div>
                <div class="studio-drag-hint">${this.t('dragHint3d')}</div>
              </div>
              <input class="doodle-input ${this.getLiveNameError(ctx.name) ? 'is-invalid' : ''}" id="inp-studio-name" maxlength="18" value="${escapeHtml(ctx.name)}" placeholder="${this.t('charNamePlaceholder')}" />
              <div class="name-error-hint" id="studio-name-error" style="${this.getLiveNameError(ctx.name) ? '' : 'display:none'}">${escapeHtml(this.getLiveNameError(ctx.name) ?? '')}</div>
              <div class="color-row" id="studio-color-row">
                ${colors
                  .map(
                    (c) => `
                  <button class="color-dot ${ctx.color === c ? 'selected' : ''}" data-studio-color="${c}" style="background:${PLAYER_COLORS[c].hex}" title="${escapeHtml(getColorName(c, this.lang))}">
                    ${this.settings.colorblindMode ? this.colorShapes[c] : ''}
                  </button>`,
                  )
                  .join('')}
              </div>
              <div id="studio-bio-slot">${this.renderStudioBioCardHtml(ctx.pawn, ctx.color, ctx.accessory)}</div>
            </div>
            <div class="studio-picker-col">
              <div class="studio-section-label"><b>${this.t('pickCharStep')}</b></div>
              <div class="studio-char-grid" id="studio-char-grid">
                ${pawns
                  .map((p) => {
                    const m = getPawnMeta(p, this.lang);
                    return `
                      <button class="doodle-btn studio-char-card ${ctx.pawn === p ? 'selected' : ''}" data-studio-pawn="${p}" title="${escapeHtml(m.name)}: ${escapeHtml(m.perkDesc)}">
                        <span>${pawnSvg(p, ctx.color, 36, ctx.accessory)}</span>
                        <span class="studio-char-name">${escapeHtml(m.shortName)}</span>
                        <small class="studio-char-role">${escapeHtml(m.title)}</small>
                      </button>`;
                  })
                  .join('')}
              </div>
              <div class="studio-section-label" style="margin-top:4px">
                <b>${this.t('pickAccStep')}</b>
                <span id="studio-acc-active" style="font-size:0.84rem;opacity:0.8">${escapeHtml(getAccessoryMeta(ctx.accessory, this.lang).name)}</span>
              </div>
              <div class="studio-acc-grid" id="studio-acc-grid">
                ${accessories
                  .map((accId) => {
                    const acc = getAccessoryMeta(accId, this.lang);
                    return `
                      <button class="doodle-btn studio-acc-card ${ctx.accessory === accId ? 'selected' : ''}" data-studio-acc="${accId}" title="${escapeHtml(acc.description)}">
                        <span>${renderAccessorySvg(accId, PLAYER_COLORS[ctx.color].hex, 28)}</span>
                        <small>${escapeHtml(acc.shortName)}</small>
                      </button>`;
                  })
                  .join('')}
              </div>
              <div id="studio-acc-desc" class="studio-acc-desc">${escapeHtml(getAccessoryMeta(ctx.accessory, this.lang).description)}</div>
              <div class="studio-footer-actions">
                <button class="doodle-btn doodle-btn-yellow" id="btn-studio-random" style="flex:1" title="${this.lang === 'en' ? 'Spin a random character look!' : 'Acak gaya karakter!'}">${renderUiIconSvg('dice', 16)} ${this.lang === 'en' ? 'Random' : 'Acak'}</button>
                <button class="doodle-btn" id="btn-studio-close" style="flex:0.9">${this.t('cancel')}</button>
                <button class="doodle-btn doodle-btn-primary" id="btn-studio-save" style="flex:1.6">${this.lang === 'en' ? 'Save & Equip' : 'Simpan & Pakai'}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private syncStudioLiveUi(): void {
    const ctx = this.studioContext;
    if (!ctx) return;

    this.studioPreviewStage?.setSelection(ctx.pawn, ctx.color, ctx.accessory);
    if (!this.studioPreviewStage?.isActive()) {
      const stageEl = this.modalLayer.querySelector<HTMLElement>('#studio-preview-stage');
      if (stageEl) stageEl.innerHTML = pawnSvg(ctx.pawn, ctx.color, 130, ctx.accessory);
    }

    const bioSlot = this.modalLayer.querySelector<HTMLElement>('#studio-bio-slot');
    if (bioSlot) {
      bioSlot.innerHTML = this.renderStudioBioCardHtml(ctx.pawn, ctx.color, ctx.accessory);
    }
    const accMeta = getAccessoryMeta(ctx.accessory, this.lang);
    const accActive = this.modalLayer.querySelector<HTMLElement>('#studio-acc-active');
    if (accActive) accActive.textContent = accMeta.name;
    const accDesc = this.modalLayer.querySelector<HTMLElement>('#studio-acc-desc');
    if (accDesc) accDesc.textContent = accMeta.description;

    this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-pawn]').forEach((btn) => {
      const p = btn.dataset.studioPawn as PawnId;
      btn.classList.toggle('selected', p === ctx.pawn);
      const iconSpan = btn.querySelector('span');
      if (iconSpan) iconSpan.innerHTML = pawnSvg(p, ctx.color, 36, ctx.accessory);
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-acc]').forEach((btn) => {
      const a = btn.dataset.studioAcc as AccessoryId;
      btn.classList.toggle('selected', a === ctx.accessory);
      const iconSpan = btn.querySelector('span');
      if (iconSpan) iconSpan.innerHTML = renderAccessorySvg(a, PLAYER_COLORS[ctx.color].hex, 28);
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-color]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.studioColor === ctx.color);
    });
  }

  private renderHowToPlayModal(): string {
    const items: ItemType[] = [
      'shield',
      'golden_dice',
      'brake',
      'surprise',
      'magnet_star',
      'swap_turbo',
      'star_multiplier',
      'rival_brake',
    ];
    return `
      <div class="challenge-backdrop">
        <div class="doodle-card menu-box setup-card-compact stagger-item">
          <h2 class="modal-heading">${renderUiIconSvg('book', 20)} <span>${this.t('howtoTitle')}</span></h2>
          <ul class="howto-list">
            <li><b>${escapeHtml(this.t('howtoTurnTitle'))}:</b> ${escapeHtml(this.t('howtoTurnDesc'))}</li>
            <li><b>${escapeHtml(this.t('howtoTileTitle'))}:</b> ${escapeHtml(this.t('howtoTileDesc'))}</li>
            <li><b>${escapeHtml(this.t('howtoSnakeTitle'))}:</b> ${escapeHtml(this.t('howtoSnakeDesc'))}</li>
            <li><b>${escapeHtml(this.t('howtoShopTitle'))}:</b> ${escapeHtml(this.t('howtoShopDesc'))}</li>
            <li><b>${escapeHtml(this.t('howtoSpecialTitle'))}:</b> ${escapeHtml(this.t('howtoSpecialDesc'))}</li>
          </ul>
          <div class="howto-items-grid">
            ${items
              .map((id) => {
                const im = getItemMeta(id, this.lang);
                return `
              <div class="howto-item-pill" title="${escapeHtml(im.description)}">
                ${renderItemSvg(id, 18)}
                <span><b>${escapeHtml(im.name)}</b><small>${escapeHtml(im.description)}</small></span>
              </div>`;
              })
              .join('')}
          </div>
          <button class="doodle-btn doodle-btn-primary" id="btn-close-howto">${this.t('understood')}</button>
        </div>
      </div>
    `;
  }

  private renderSettingsModal(): string {
    return `
      <div class="challenge-backdrop">
        <div class="doodle-card menu-box setup-card-compact stagger-item">
          <h2 class="modal-heading">${renderUiIconSvg('settings', 20)} <span>${this.t('settingsTitle')}</span></h2>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('globe', 16)}<span>${this.t('languageSettingLabel')}</span></span>
            <select class="doodle-input" id="set-lang" style="min-height:34px;padding:3px 8px;width:152px">
              <option value="id" ${this.settings.language === 'id' ? 'selected' : ''}>Indonesia (ID)</option>
              <option value="en" ${this.settings.language === 'en' ? 'selected' : ''}>English (EN)</option>
            </select>
          </label>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('muted', 16)}<span>${this.t('muteLabel')}</span></span>
            <input type="checkbox" id="set-mute" ${this.settings.muted ? 'checked' : ''} />
          </label>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('music', 16)}<span>${this.t('musicLabel')}</span></span>
            <input type="checkbox" id="set-music" ${this.settings.musicEnabled ? 'checked' : ''} />
          </label>
          <label class="settings-vol-row">
            <span class="ui-ico-row">${renderUiIconSvg('sound', 16)}<span>${this.t('volumeLabel')} (${Math.round(this.settings.volume * 100)}%)</span></span>
            <input type="range" id="set-vol" min="0" max="100" value="${Math.round(this.settings.volume * 100)}" style="width:100%"/>
          </label>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('eye', 16)}<span>${this.t('colorblindLabel')}</span></span>
            <input type="checkbox" id="set-cb" ${this.settings.colorblindMode ? 'checked' : ''} />
          </label>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('text', 16)}<span>${this.t('largeTextLabel')}</span></span>
            <input type="checkbox" id="set-large" ${this.settings.largeText ? 'checked' : ''} />
          </label>
          <label class="settings-row">
            <span class="ui-ico-row">${renderUiIconSvg('spark', 16)}<span>${this.t('reducedMotionLabel')}</span></span>
            <input type="checkbox" id="set-rm" ${this.settings.reducedMotion ? 'checked' : ''} />
          </label>
          <div style="display:flex;gap:6px;margin-top:4px">
            <button class="doodle-btn" id="btn-reset-local-data" style="flex:1;font-size:0.82rem" title="${this.lang === 'en' ? 'Clear saved career stats and active session token' : 'Hapus statistik karir dan token sesi tersimpan'}">${renderUiIconSvg('reset', 14)} ${this.lang === 'en' ? 'Reset Local Data' : 'Reset Data Lokal'}</button>
            <button class="doodle-btn doodle-btn-primary" id="btn-close-settings" style="flex:1">${this.t('save')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderSupportModal(): string {
    const en = this.lang === 'en';
    return `
      <div class="challenge-backdrop" id="support-modal-backdrop">
        <div class="doodle-card menu-box setup-card-compact stagger-item">
          <h2 class="modal-heading">${renderZamaIconSvg('shield', 20)} <span>${this.t('supportTitle')}</span></h2>
          <div class="support-modal-body" style="text-align:left;gap:10px;display:flex;flex-direction:column;">
            <p class="support-desc" style="margin:0;">${escapeHtml(this.t('supportDesc'))}</p>
            <div class="zama-code-block" style="font-size:0.75rem;">• ERC-7984 Banknotes: ConfidentialDodToken (euint64 cDOD)
• Zero-Leak Auctions: Vickrey 2nd-price + FHE.select bluff clamp
• Verifiable Dice: FHE.randEuint8() + KMS FHE.checkSignatures()
• Fog-of-War Traps: Encrypted euint8 tile + 1-bit FHE.eq probe
• Private Cards &amp; Missions: Owner-only FHE.allow() userDecrypt</div>
            <p class="support-note" style="margin:0;">${escapeHtml(this.t('supportNote'))}</p>
            <p class="zama-menu-disclaimer" style="text-align:left;margin:4px 0 0;">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
          </div>
          <div style="display:flex;gap:8px;width:100%;">
            <button class="doodle-btn doodle-btn-yellow" id="btn-support-open-lab" style="flex:1;">${en ? 'Open FHE Lab' : 'Buka FHE Lab'}</button>
            <button class="doodle-btn doodle-btn-primary" id="btn-close-support" style="flex:1;">${this.t('close')}</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderDebugPanel(): string {
    return `
      <div class="debug-panel">
        <b class="ui-ico-row">${renderUiIconSvg('settings', 14)}<span>DEBUG PANEL</span></b>
        <div id="debug-stats">FPS: ${this.debugStats.fps} | Draw: ${this.debugStats.drawCalls} | v${this.gameState?.stateVersion ?? 0}</div>
        <div>Paksa Dadu:</div>
        <div class="debug-dice-row">
          ${[1, 2, 3, 4, 5, 6].map((n) => `<button class="doodle-btn" data-dbg-dice="${n}">${n}</button>`).join('')}
        </div>
        ${
          this.controller?.debugJumpToTile
            ? `<div style="display:flex;gap:4px">
                 <input class="doodle-input" id="dbg-tile-inp" type="number" min="1" max="40" value="38" style="min-height:34px;padding:4px"/>
                 <button class="doodle-btn" id="dbg-jump-btn" style="min-height:34px;padding:4px 8px">Loncat</button>
               </div>
               <div style="display:flex;gap:4px">
                 <select class="doodle-input" id="dbg-arch-sel" style="min-height:34px;padding:4px">
                   ${[...PLAYABLE_TILE_ARCHETYPES, 'boss_doodle'].map((a) => `<option value="${a}">${a}</option>`).join('')}
                 </select>
                 <button class="doodle-btn" id="dbg-trig-btn" style="min-height:34px;padding:4px 8px">Picu</button>
               </div>`
            : ''
        }
      </div>
    `;
  }

  private bindMainEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.mainLayer.querySelector<T>(sel);

    q('#btn-toggle-lang')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.settings.language = this.settings.language === 'id' ? 'en' : 'id';
      this.applyAccessibilitySettings();
      this.render();
    });

    q('#btn-splash-play')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.screen = 'menu';
      this.render();
    });

    q('#btn-splash-reconnect')?.addEventListener('click', () => {
      const saved = OnlineGameController.getSavedSession();
      if (!saved) return;
      this.sound.playUiClick();
      const online = new OnlineGameController(this.scene, this.startSessionCallbacks());
      this.onlineController = online;
      this.controller = online;
      online.joinRoom(
        saved.roomCode,
        sanitizeUsernameOrFallback(this.draftName, 'Pemain'),
        this.draftPawn,
        this.draftColor,
        {
          reconnectToken: saved.reconnectToken,
          accessory: this.draftAccessory,
        },
      );
      this.screen = 'lobby';
      this.render();
    });

    q('#btn-menu-quick-bot')?.addEventListener('click', () => {
      const cleanName = sanitizeUsernameOrFallback(this.draftName, 'Player One');
      this.draftName = cleanName;
      this.sound.playUiClick();
      const players = buildBotPlayers(
        cleanName,
        this.draftPawn,
        this.draftColor,
        3,
        'pintar',
        this.draftAccessory,
      );
      this.controller = new LocalGameController(
        'bot',
        players,
        this.scene,
        this.startSessionCallbacks(),
        this.draftRulePreset,
      );
      this.screen = 'game';
      this.render();
    });
    q('#btn-menu-studio')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openCharacterStudio('profile');
    });
    q('#btn-menu-online')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.screen = 'online_setup';
      this.render();
    });
    q('#btn-menu-local')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.screen = 'local_setup';
      this.render();
    });
    q('#btn-menu-bot')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.screen = 'bot_setup';
      this.render();
    });
    q('#btn-menu-howto')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showHowToPlay = true;
      this.renderModalsLayer();
    });
    q('#btn-menu-settings')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSettings = true;
      this.renderModalsLayer();
    });
    q('#btn-menu-support')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSupportModal = true;
      this.renderModalsLayer();
    });
    q('#btn-menu-fhe-lab')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.zama.openLab('vickrey');
    });
    q('#btn-menu-traps')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.zama.openLab('traps_vault');
    });
    q('#btn-menu-sepolia')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.zama.openLab('sepolia_erc7984');
    });
    q('#btn-back-menu')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.screen = 'menu';
      this.render();
    });

    // Draft pickers & rule preset
    q<HTMLInputElement>('#inp-name')?.addEventListener('input', (e) => {
      const inp = e.target as HTMLInputElement;
      this.draftName = inp.value;
      const err = this.getLiveNameError(this.draftName);
      inp.classList.toggle('is-invalid', err !== null);
      const errEl = q<HTMLElement>('#draft-name-error');
      if (errEl) {
        errEl.textContent = err ?? '';
        errEl.style.display = err ? 'block' : 'none';
      }
    });
    q('#btn-open-studio-profile')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openCharacterStudio('profile');
    });
    q<HTMLInputElement>('#inp-room-code')?.addEventListener('input', (e) => {
      this.draftRoomCode = (e.target as HTMLInputElement).value.toUpperCase();
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-pick-pawn]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftPawn = el.dataset.pickPawn as PawnId;
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-pick-acc]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftAccessory = el.dataset.pickAcc as AccessoryId;
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-pick-color]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftColor = el.dataset.pickColor as PlayerColorId;
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-rule-preset]').forEach((el) => {
      el.onclick = () => {
        const preset = el.dataset.rulePreset as GameModePreset;
        this.sound.playUiClick();
        this.draftRulePreset = preset;
        if (this.screen === 'lobby') {
          this.onlineController?.setRoomSettings(preset);
        } else {
          this.renderMainLayer();
        }
      };
    });

    // Online create / join
    q('#btn-create-room')?.addEventListener('click', () => {
      const nameCheck = validateUsername(this.draftName.trim() || 'Pemain');
      if (!nameCheck.ok) {
        const errText = localizeText(nameCheck.error ?? 'Username tidak diizinkan.', this.lang);
        const inp = q<HTMLInputElement>('#inp-name');
        const errEl = q<HTMLElement>('#draft-name-error');
        inp?.classList.add('is-invalid');
        inp?.focus();
        if (errEl) {
          errEl.textContent = errText;
          errEl.style.display = 'block';
        }
        this.showToast(errText);
        return;
      }
      this.draftName = nameCheck.sanitized;
      this.sound.playUiClick();
      const online = new OnlineGameController(this.scene, this.startSessionCallbacks());
      this.onlineController = online;
      this.controller = online;
      online.createRoom(
        nameCheck.sanitized,
        this.draftPawn,
        this.draftColor,
        this.draftAccessory,
      );
      this.screen = 'lobby';
      this.render();
    });

    const doJoinOnline = (asSpectator: boolean) => {
      const code = this.draftRoomCode.trim().toUpperCase();
      if (code.length !== 4) {
        this.showToast(localizeText('Masukkan kode room 4 huruf ya!', this.lang));
        return;
      }
      let joinName = this.lang === 'en' ? 'Spectator' : 'Penonton';
      if (!asSpectator) {
        const nameCheck = validateUsername(this.draftName.trim() || 'Pemain');
        if (!nameCheck.ok) {
          const errText = localizeText(nameCheck.error ?? 'Username tidak diizinkan.', this.lang);
          const inp = q<HTMLInputElement>('#inp-name');
          const errEl = q<HTMLElement>('#draft-name-error');
          inp?.classList.add('is-invalid');
          inp?.focus();
          if (errEl) {
            errEl.textContent = errText;
            errEl.style.display = 'block';
          }
          this.showToast(errText);
          return;
        }
        joinName = nameCheck.sanitized;
        this.draftName = joinName;
      }
      this.sound.playUiClick();
      const online = new OnlineGameController(this.scene, this.startSessionCallbacks());
      this.onlineController = online;
      this.controller = online;
      online.joinRoom(code, joinName, this.draftPawn, this.draftColor, {
        asSpectator,
        accessory: this.draftAccessory,
      });
      this.screen = 'lobby';
      this.render();
    };
    q('#btn-join-room')?.addEventListener('click', () => doJoinOnline(false));
    q('#btn-join-spectator')?.addEventListener('click', () => doJoinOnline(true));

    // Local hot-seat setup
    this.mainLayer.querySelectorAll<HTMLElement>('[data-local-count]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftLocalCount = Number(el.dataset.localCount);
        this.renderMainLayer();
      };
    });
    const syncLocalNameBanner = () => {
      const errEl = q<HTMLElement>('#local-name-error');
      if (!errEl) return;
      let firstIdx = -1;
      let firstMsg: string | null = null;
      for (let i = 0; i < this.draftLocalCount; i++) {
        const err = this.getLiveNameError(this.draftLocalNames[i]);
        if (err && firstIdx === -1) {
          firstIdx = i;
          firstMsg = err;
        }
      }
      errEl.textContent = firstMsg ? `${this.lang === 'en' ? 'Player' : 'Pemain'} ${firstIdx + 1}: ${firstMsg}` : '';
      errEl.style.display = firstMsg ? 'block' : 'none';
    };

    this.mainLayer.querySelectorAll<HTMLInputElement>('[data-local-name]').forEach((inp) => {
      inp.oninput = () => {
        const idx = Number(inp.dataset.localName);
        this.draftLocalNames[idx] = inp.value;
        inp.classList.toggle('is-invalid', this.getLiveNameError(inp.value) !== null);
        syncLocalNameBanner();
      };
    });
    const allPawns = Object.keys(PAWN_META) as PawnId[];
    const allColors = Object.keys(PLAYER_COLORS) as PlayerColorId[];
    this.mainLayer.querySelectorAll<HTMLElement>('[data-local-pawn]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.localPawn);
        const prevShort = PAWN_META[this.draftLocalPawns[idx]].shortName;
        const cur = allPawns.indexOf(this.draftLocalPawns[idx]);
        const nextPawn = allPawns[(cur + 1) % allPawns.length];
        this.draftLocalPawns[idx] = nextPawn;
        if (this.draftLocalNames[idx] === prevShort || /^Pemain \d+$/.test(this.draftLocalNames[idx])) {
          this.draftLocalNames[idx] = PAWN_META[nextPawn].shortName;
        }
        this.sound.playUiClick();
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-local-color]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.localColor);
        const cur = allColors.indexOf(this.draftLocalColors[idx]);
        this.draftLocalColors[idx] = allColors[(cur + 1) % allColors.length];
        this.sound.playUiClick();
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-local-studio]').forEach((btn) => {
      btn.onclick = () => {
        this.sound.playUiClick();
        this.openCharacterStudio('local', Number(btn.dataset.localStudio));
      };
    });
    q('#btn-start-local')?.addEventListener('click', () => {
      const sanitizedNames: string[] = [];
      for (let i = 0; i < this.draftLocalCount; i++) {
        const check = validateUsername(this.draftLocalNames[i].trim() || `Pemain ${i + 1}`);
        if (!check.ok) {
          const errText = `${this.lang === 'en' ? 'Player' : 'Pemain'} ${i + 1}: ${localizeText(check.error ?? 'Username tidak diizinkan.', this.lang)}`;
          const inp = q<HTMLInputElement>(`[data-local-name="${i}"]`);
          const errEl = q<HTMLElement>('#local-name-error');
          inp?.classList.add('is-invalid');
          inp?.focus();
          if (errEl) {
            errEl.textContent = errText;
            errEl.style.display = 'block';
          }
          this.showToast(errText);
          return;
        }
        sanitizedNames.push(check.sanitized);
      }
      this.sound.playUiClick();
      const players: CreatePlayerInput[] = Array.from({ length: this.draftLocalCount }, (_, i) => ({
        id: `local_${i + 1}`,
        name: sanitizedNames[i],
        pawn: this.draftLocalPawns[i],
        color: this.draftLocalColors[i],
        accessory: this.draftLocalAccessories[i],
        isBot: false,
      }));
      this.controller = new LocalGameController(
        'local',
        players,
        this.scene,
        this.startSessionCallbacks(),
        this.draftRulePreset,
      );
      this.screen = 'game';
      this.render();
    });

    // Bot setup
    this.mainLayer.querySelectorAll<HTMLElement>('[data-bot-count]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftBotCount = Number(el.dataset.botCount);
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-bot-diff]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.draftBotDiff = el.dataset.botDiff as BotDifficulty;
        this.renderMainLayer();
      };
    });
    q('#btn-start-bot')?.addEventListener('click', () => {
      const nameCheck = validateUsername(this.draftName.trim() || 'Kamu');
      if (!nameCheck.ok) {
        const errText = localizeText(nameCheck.error ?? 'Username tidak diizinkan.', this.lang);
        const inp = q<HTMLInputElement>('#inp-name');
        const errEl = q<HTMLElement>('#draft-name-error');
        inp?.classList.add('is-invalid');
        inp?.focus();
        if (errEl) {
          errEl.textContent = errText;
          errEl.style.display = 'block';
        }
        this.showToast(errText);
        return;
      }
      this.draftName = nameCheck.sanitized;
      this.sound.playUiClick();
      const players = buildBotPlayers(
        nameCheck.sanitized,
        this.draftPawn,
        this.draftColor,
        this.draftBotCount,
        this.draftBotDiff,
        this.draftAccessory,
      );
      this.controller = new LocalGameController(
        'bot',
        players,
        this.scene,
        this.startSessionCallbacks(),
        this.draftRulePreset,
      );
      this.screen = 'game';
      this.render();
    });

    // Lobby controls
    q<HTMLSelectElement>('#sel-lobby-bot-diff')?.addEventListener('change', (e) => {
      this.draftLobbyBotDiff = (e.target as HTMLSelectElement).value as BotDifficulty;
    });
    q('#btn-copy-invite')?.addEventListener('click', () => {
      if (!this.roomState) return;
      const roomCode = this.roomState.roomCode;
      const url = `${window.location.origin}/?room=${roomCode}`;
      this.sound.playUiClick();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(url).then(
          () => this.showToast(this.lang === 'en' ? `Room ${roomCode} link copied!` : `Link room ${roomCode} disalin!`),
          () => this.showToast(this.lang === 'en' ? `Room code: ${roomCode}` : `Kode room: ${roomCode}`),
        );
      } else if (typeof navigator.share === 'function') {
        void navigator
          .share({
            title: this.lang === 'en' ? 'DodMono: Join Room!' : 'DodMono: Gabung Room!',
            text: this.lang === 'en' ? `Play DodMono Monopoly together! Room code: ${roomCode}` : `Main Monopoli DodMono bareng yuk! Kode room: ${roomCode}`,
            url,
          })
          .catch(() => this.showToast(this.lang === 'en' ? `Room code: ${roomCode}` : `Kode room: ${roomCode}`));
      } else {
        this.showToast(this.lang === 'en' ? `Room code: ${roomCode}` : `Kode room: ${roomCode}`);
      }
    });
    q('#btn-lobby-studio')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.openCharacterStudio('lobby');
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-remove-bot]').forEach((btn) => {
      btn.onclick = () => {
        this.sound.playUiClick();
        this.onlineController?.removeBot(btn.dataset.removeBot!);
      };
    });
    q('#btn-lobby-add-bot')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.onlineController?.addBot(this.draftLobbyBotDiff);
    });
    q('#btn-lobby-start')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.onlineController?.startGame();
    });
    q('#btn-lobby-ready')?.addEventListener('click', () => {
      this.sound.playUiClick();
      const myId = this.onlineController?.getLocalPlayerId();
      const me = this.roomState?.players.find((p) => p.id === myId);
      this.onlineController?.setReady(!me?.ready);
    });

    // Game HUD controls
    q('#btn-roll-dice')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.controller?.rollDice();
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-pick-dice]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.controller?.selectDice(Number(el.dataset.pickDice) as 0 | 1);
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-use-item]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.controller?.useItem(Number(el.dataset.useItem));
      };
    });
    q('#btn-buy-star-item')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showShop = true;
      this.renderModalsLayer();
    });
    q('#btn-jail-pay')?.addEventListener('click', () => {
      this.sound.playCashPay();
      this.controller?.payJailFine();
    });
    q('#btn-jail-card')?.addEventListener('click', () => {
      this.sound.playItemUse();
      this.controller?.useJailCard();
    });
    const openPortfolio = () => {
      this.sound.playUiClick();
      this.portfolioTab = 'mine';
      this.showPortfolio = true;
      this.renderModalsLayer();
    };
    q('#btn-open-portfolio')?.addEventListener('click', openPortfolio);
    this.mainLayer.querySelectorAll<HTMLElement>('[data-open-portfolio]').forEach((el) => {
      el.onclick = openPortfolio;
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-open-board-tab]').forEach((el) => {
      el.onclick = () => {
        this.sound.playUiClick();
        this.portfolioTab = 'board';
        this.showPortfolio = true;
        this.renderModalsLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-inspect-tile]').forEach((el) => {
      el.onclick = () => {
        const tid = Number(el.dataset.inspectTile);
        if (tid >= 1 && tid <= 40) {
          this.sound.playUiClick();
          this.inspectedTileId = tid;
          this.scene.setSelectedTile(tid);
          this.renderModalsLayer();
        }
      };
    });
    q('#btn-open-trade')?.addEventListener('click', () => {
      if (!this.gameState) return;
      const localId = this.controller?.getLocalPlayerId();
      const rival = this.gameState.players.find((p) => p.id !== localId && !p.bankrupt);
      if (!rival) return;
      this.sound.playUiClick();
      this.tradeDraft = {
        targetId: rival.id,
        offerCash: 0,
        offerTiles: [],
        offerJailCards: 0,
        requestCash: 0,
        requestTiles: [],
        requestJailCards: 0,
      };
      this.renderModalsLayer();
    });
    q('#btn-toggle-feed')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.feedOpen = !this.feedOpen;
      this.renderMainLayer();
    });
    q('#btn-toggle-emote')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.emoteTrayOpen = !this.emoteTrayOpen;
      this.renderMainLayer();
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-send-emote]').forEach((el) => {
      el.onclick = () => {
        this.emoteTrayOpen = false;
        this.controller?.sendEmote(el.dataset.sendEmote as EmoteId);
        this.renderMainLayer();
      };
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-focus-player]').forEach((el) => {
      el.onclick = () => {
        const pid = el.dataset.focusPlayer;
        if (!pid) return;
        this.sound.playUiClick();
        if (this.scene.getPreferredCameraMode() === 'overview') {
          this.scene.setPreferredCameraMode('follow');
          this.renderMainLayer();
        }
        this.scene.focusPlayer(pid);
      };
    });
    q('#btn-hud-minimap')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.minimapOpen = !this.minimapOpen;
      this.renderMainLayer();
    });
    q('#btn-close-minimap')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.minimapOpen = false;
      this.renderMainLayer();
    });
    this.mainLayer.querySelectorAll<HTMLElement>('[data-mm-tile]').forEach((el) => {
      el.onclick = () => {
        const tid = Number(el.dataset.mmTile);
        if (tid >= 1 && tid <= 40) {
          this.sound.playUiClick();
          this.scene.focusTile(tid);
          this.scene.setSelectedTile(tid);
          this.inspectedTileId = tid;
          this.renderModalsLayer();
        }
      };
    });
    q('#btn-hud-cam')?.addEventListener('click', () => {
      this.sound.playUiClick();
      const next = this.scene.getPreferredCameraMode() === 'overview' ? 'follow' : 'overview';
      this.scene.resetCameraOrbit();
      this.scene.setPreferredCameraMode(next);
      this.renderMainLayer();
    });
    q('#btn-hud-reset-cam')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.scene.resetCameraOrbit();
      const activeId = this.gameState?.turnOrder[this.gameState.currentTurnIndex];
      if (activeId) {
        this.scene.focusPlayer(activeId);
      }
    });
    q('#btn-hud-peek')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.hudCompact = !this.hudCompact;
      this.renderMainLayer();
    });
    q('#btn-hud-music')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.settings.musicEnabled = !this.settings.musicEnabled;
      this.applyAccessibilitySettings();
      this.renderMainLayer();
    });
    q('#btn-hud-mute')?.addEventListener('click', () => {
      this.settings.muted = !this.settings.muted;
      this.applyAccessibilitySettings();
      this.renderMainLayer();
    });
    q('#btn-hud-legend')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showLegendPopover = !this.showLegendPopover;
      this.renderMainLayer();
    });
    q('#btn-close-legend')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showLegendPopover = false;
      this.renderMainLayer();
    });
    q('#btn-hud-settings')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSettings = true;
      this.renderModalsLayer();
    });

    // Debug Panel
    this.mainLayer.querySelectorAll<HTMLElement>('[data-dbg-dice]').forEach((el) => {
      el.onclick = () => this.controller?.rollDice(Number(el.dataset.dbgDice));
    });
    q('#dbg-jump-btn')?.addEventListener('click', () => {
      const val = Number(q<HTMLInputElement>('#dbg-tile-inp')?.value ?? 1);
      this.controller?.debugJumpToTile?.(val);
    });
    q('#dbg-trig-btn')?.addEventListener('click', () => {
      const arch = q<HTMLSelectElement>('#dbg-arch-sel')?.value as ChallengeArchetype;
      if (arch) this.controller?.debugTriggerArchetype?.(arch);
    });
  }

  private bindModalEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.modalLayer.querySelector<T>(sel);

    if (this.studioContext) {
      const stageEl = q<HTMLElement>('#studio-preview-stage');
      if (stageEl) {
        this.studioPreviewStage?.dispose();
        this.studioPreviewStage = new PawnPreviewStage(stageEl);
        this.studioPreviewStage.setSelection(
          this.studioContext.pawn,
          this.studioContext.color,
          this.studioContext.accessory,
        );
      }

      q('#btn-studio-random')?.addEventListener('click', () => {
        if (!this.studioContext) return;
        const allPawns = Object.keys(PAWN_META) as PawnId[];
        const allColors = Object.keys(PLAYER_COLORS) as PlayerColorId[];
        const allAcc = Object.keys(ACCESSORY_META) as AccessoryId[];
        this.studioContext.pawn = allPawns[Math.floor(Math.random() * allPawns.length)];
        this.studioContext.color = allColors[Math.floor(Math.random() * allColors.length)];
        this.studioContext.accessory = allAcc[Math.floor(Math.random() * allAcc.length)];
        this.sound.playUiClick();
        this.syncStudioLiveUi();
      });
      q('#btn-studio-cancel')?.addEventListener('click', () => {
        this.sound.playUiClick();
        this.closeCharacterStudio(false);
      });
      q('#btn-studio-close')?.addEventListener('click', () => {
        this.sound.playUiClick();
        this.closeCharacterStudio(false);
      });
      q('#btn-studio-save')?.addEventListener('click', () => {
        this.sound.playUiClick();
        this.closeCharacterStudio(true);
      });

      const nameInp = q<HTMLInputElement>('#inp-studio-name');
      nameInp?.addEventListener('input', (e) => {
        if (this.studioContext) {
          const val = (e.target as HTMLInputElement).value;
          this.studioContext.name = val;
          const err = this.getLiveNameError(val);
          nameInp.classList.toggle('is-invalid', err !== null);
          const errEl = q<HTMLElement>('#studio-name-error');
          if (errEl) {
            errEl.textContent = err ?? '';
            errEl.style.display = err ? 'block' : 'none';
          }
        }
      });

      this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-pawn]').forEach((btn) => {
        btn.onclick = () => {
          if (!this.studioContext) return;
          const nextPawn = btn.dataset.studioPawn as PawnId;
          const prevShort = PAWN_META[this.studioContext.pawn].shortName;
          const curName = this.studioContext.name.trim();
          if (
            this.studioContext.mode === 'local' &&
            (!curName || curName === prevShort || /^Pemain \d+$/.test(curName))
          ) {
            this.studioContext.name = PAWN_META[nextPawn].shortName;
            if (nameInp) nameInp.value = this.studioContext.name;
          }
          this.studioContext.pawn = nextPawn;
          this.sound.playUiClick();
          this.syncStudioLiveUi();
        };
      });

      this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-acc]').forEach((btn) => {
        btn.onclick = () => {
          if (!this.studioContext) return;
          this.studioContext.accessory = btn.dataset.studioAcc as AccessoryId;
          this.sound.playUiClick();
          this.syncStudioLiveUi();
        };
      });

      this.modalLayer.querySelectorAll<HTMLElement>('[data-studio-color]').forEach((btn) => {
        btn.onclick = () => {
          if (!this.studioContext) return;
          this.studioContext.color = btn.dataset.studioColor as PlayerColorId;
          this.sound.playUiClick();
          this.syncStudioLiveUi();
        };
      });
    }

    q('#btn-podium-rematch')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.recordedMatchKey = null;
      this.activityFeed = [];
      this.lastChallengeOutcomes.clear();
      this.controller?.rematch();
    });
    q('#btn-podium-support')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSupportModal = true;
      this.renderModalsLayer();
    });

    // Monopoly interactive modals: Buy Decision, Auction, Incoming Trade, Trade Composer, Portfolio, Tile Inspector
    q('#btn-buy-prop-yes')?.addEventListener('click', (e) => {
      const tileId = Number((e.currentTarget as HTMLElement).dataset.tile);
      this.sound.playCashPay();
      this.controller?.respondBuy(tileId, true);
    });
    q('#btn-buy-prop-no')?.addEventListener('click', (e) => {
      const tileId = Number((e.currentTarget as HTMLElement).dataset.tile);
      this.sound.playUiClick();
      this.controller?.respondBuy(tileId, false);
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-auc-bid]').forEach((el) => {
      el.onclick = () => {
        const amount = Number(el.dataset.aucBid);
        this.sound.playAuctionGavel();
        this.controller?.auctionBid(amount);
      };
    });
    q('#btn-auc-pass')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.controller?.auctionPass();
    });

    q('#btn-trade-accept')?.addEventListener('click', () => {
      this.sound.playCashGain();
      this.controller?.respondTrade(true);
    });
    q('#btn-trade-decline')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.controller?.respondTrade(false);
    });

    const closeTradeDraft = () => {
      this.sound.playUiClick();
      this.tradeDraft = null;
      this.renderModalsLayer();
    };
    q('#btn-close-trade-composer')?.addEventListener('click', closeTradeDraft);
    q('#btn-close-trade-composer-2')?.addEventListener('click', closeTradeDraft);
    this.modalLayer.querySelectorAll<HTMLElement>('[data-trade-target]').forEach((el) => {
      el.onclick = () => {
        if (!this.tradeDraft) return;
        this.sound.playUiClick();
        this.tradeDraft.targetId = el.dataset.tradeTarget!;
        this.tradeDraft.requestTiles = [];
        this.tradeDraft.requestJailCards = 0;
        this.renderModalsLayer();
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-trade-cash]').forEach((el) => {
      el.onclick = () => {
        if (!this.tradeDraft || !this.gameState) return;
        const [side, rawAmt] = (el.dataset.tradeCash ?? '').split(':');
        const add = Number(rawAmt);
        const myId = this.controller?.getLocalPlayerId();
        const me = this.gameState.players.find((p) => p.id === myId);
        const target = this.gameState.players.find((p) => p.id === this.tradeDraft!.targetId);
        this.sound.playUiClick();
        if (side === 'offer') {
          this.tradeDraft.offerCash = add === 0 ? 0 : Math.min(me?.money ?? 0, this.tradeDraft.offerCash + add);
        } else {
          this.tradeDraft.requestCash = add === 0 ? 0 : Math.min(target?.money ?? 0, this.tradeDraft.requestCash + add);
        }
        this.renderModalsLayer();
      };
    });
    this.modalLayer.querySelectorAll<HTMLInputElement>('[data-trade-tile-side]').forEach((chk) => {
      chk.onchange = () => {
        if (!this.tradeDraft) return;
        const tileId = Number(chk.value);
        const arr = chk.dataset.tradeTileSide === 'offer' ? this.tradeDraft.offerTiles : this.tradeDraft.requestTiles;
        const idx = arr.indexOf(tileId);
        if (chk.checked && idx === -1) arr.push(tileId);
        else if (!chk.checked && idx !== -1) arr.splice(idx, 1);
        this.sound.playUiClick();
        this.renderModalsLayer();
      };
    });
    q<HTMLInputElement>('#chk-offer-jail')?.addEventListener('change', (e) => {
      if (!this.tradeDraft) return;
      this.tradeDraft.offerJailCards = (e.target as HTMLInputElement).checked ? 1 : 0;
      this.renderModalsLayer();
    });
    q<HTMLInputElement>('#chk-request-jail')?.addEventListener('change', (e) => {
      if (!this.tradeDraft) return;
      this.tradeDraft.requestJailCards = (e.target as HTMLInputElement).checked ? 1 : 0;
      this.renderModalsLayer();
    });
    q('#btn-submit-trade')?.addEventListener('click', () => {
      if (!this.tradeDraft) return;
      const payload = { ...this.tradeDraft, offerTiles: [...this.tradeDraft.offerTiles], requestTiles: [...this.tradeDraft.requestTiles] };
      this.tradeDraft = null;
      this.sound.playUiClick();
      this.controller?.proposeTrade(payload);
      this.renderModalsLayer();
    });

    const closeShop = () => {
      this.sound.playUiClick();
      this.showShop = false;
      this.renderModalsLayer();
    };
    q('#btn-close-shop')?.addEventListener('click', closeShop);
    q('#shop-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeShop();
    });
    q('#btn-shop-buy-random')?.addEventListener('click', () => {
      this.sound.playShopBuy();
      this.showShop = false;
      this.controller?.buyStarItem();
      this.renderModalsLayer();
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-shop-pick]').forEach((el) => {
      el.onclick = () => {
        const picked = el.dataset.shopPick as ItemType;
        this.sound.playShopBuy();
        this.showShop = false;
        this.controller?.buyStarItem(picked);
        this.renderModalsLayer();
      };
    });

    q('#btn-close-portfolio')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showPortfolio = false;
      this.renderModalsLayer();
    });
    q('#portfolio-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.sound.playUiClick();
        this.showPortfolio = false;
        this.renderModalsLayer();
      }
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-portfolio-tab]').forEach((el) => {
      el.onclick = () => {
        const nextTab = el.dataset.portfolioTab === 'board' ? 'board' : 'mine';
        if (this.portfolioTab !== nextTab) {
          this.sound.playUiClick();
          this.portfolioTab = nextTab;
          this.renderModalsLayer();
        }
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-group-build]').forEach((el) => {
      el.onclick = () => {
        const gid = el.dataset.groupBuild;
        if (gid) {
          this.sound.playBuildHouse();
          this.controller?.buildGroup(gid);
        }
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-prop-build]').forEach((el) => {
      el.onclick = () => {
        this.sound.playBuildHouse();
        this.controller?.buildHouse(Number(el.dataset.propBuild));
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-prop-sell]').forEach((el) => {
      el.onclick = () => {
        this.sound.playCashGain();
        this.controller?.sellHouse(Number(el.dataset.propSell));
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-prop-mortgage]').forEach((el) => {
      el.onclick = () => {
        this.sound.playCashGain();
        this.controller?.mortgageProperty(Number(el.dataset.propMortgage));
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-prop-unmortgage]').forEach((el) => {
      el.onclick = () => {
        this.sound.playCashPay();
        this.controller?.unmortgageProperty(Number(el.dataset.propUnmortgage));
      };
    });
    this.modalLayer.querySelectorAll<HTMLElement>('[data-inspect-tile]').forEach((el) => {
      el.onclick = () => {
        const tid = Number(el.dataset.inspectTile);
        this.sound.playUiClick();
        this.showPortfolio = false;
        this.inspectedTileId = tid;
        this.scene.setSelectedTile(tid);
        this.scene.focusTile(tid);
        this.renderModalsLayer();
      };
    });

    const closeInspector = () => {
      this.sound.playUiClick();
      this.inspectedTileId = null;
      this.scene.setSelectedTile(null);
      this.renderModalsLayer();
    };
    q('#btn-close-inspector')?.addEventListener('click', closeInspector);
    q('#tile-inspector-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeInspector();
    });
    q('#btn-insp-focus')?.addEventListener('click', (e) => {
      const tid = Number((e.currentTarget as HTMLElement).dataset.tile);
      this.sound.playUiClick();
      this.scene.focusTile(tid);
    });
    q('#btn-insp-build')?.addEventListener('click', (e) => {
      const tid = Number((e.currentTarget as HTMLElement).dataset.tile);
      this.sound.playBuildHouse();
      this.controller?.buildHouse(tid);
    });
    q('#btn-close-howto')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showHowToPlay = false;
      this.renderModalsLayer();
    });
    q('#btn-close-settings')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSettings = false;
      this.renderModalsLayer();
      this.renderMainLayer();
    });
    q('#btn-support-open-lab')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSupportModal = false;
      this.renderModalsLayer();
      this.zama.openLab('vickrey');
    });
    q('#btn-close-support')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.showSupportModal = false;
      this.renderModalsLayer();
    });
    q('#support-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.sound.playUiClick();
        this.showSupportModal = false;
        this.renderModalsLayer();
      }
    });
    q<HTMLSelectElement>('#set-lang')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      this.settings.language = val === 'en' ? 'en' : 'id';
      this.applyAccessibilitySettings();
      this.render();
    });
    q<HTMLInputElement>('#set-mute')?.addEventListener('change', (e) => {
      this.settings.muted = (e.target as HTMLInputElement).checked;
      this.applyAccessibilitySettings();
    });
    q<HTMLInputElement>('#set-music')?.addEventListener('change', (e) => {
      this.settings.musicEnabled = (e.target as HTMLInputElement).checked;
      this.applyAccessibilitySettings();
    });
    q<HTMLInputElement>('#set-vol')?.addEventListener('input', (e) => {
      this.settings.volume = Number((e.target as HTMLInputElement).value) / 100;
      this.applyAccessibilitySettings();
    });
    q<HTMLInputElement>('#set-cb')?.addEventListener('change', (e) => {
      this.settings.colorblindMode = (e.target as HTMLInputElement).checked;
      this.applyAccessibilitySettings();
    });
    q<HTMLInputElement>('#set-large')?.addEventListener('change', (e) => {
      this.settings.largeText = (e.target as HTMLInputElement).checked;
      this.applyAccessibilitySettings();
    });
    q<HTMLInputElement>('#set-rm')?.addEventListener('change', (e) => {
      this.settings.reducedMotion = (e.target as HTMLInputElement).checked;
      this.applyAccessibilitySettings();
    });
    q('#btn-reset-local-data')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.career = {
        matches: 0,
        wins: 0,
        moneyEarned: 0,
        challengesWon: 0,
        bestStreak: 0,
        propertiesBought: 0,
      };
      this.saveCareer();
      OnlineGameController.clearSavedSession();
      this.showToast(
        this.lang === 'en'
          ? 'Local career stats & saved session cleared!'
          : 'Statistik karir & sesi lokal telah dihapus!',
      );
      this.renderMainLayer();
    });
  }

  private bindTransientEvents(): void {
    const cardEl = this.overlayLayer.querySelector<HTMLElement>('#card-drawn-banner');
    if (cardEl) {
      cardEl.addEventListener('mouseenter', () => {
        if (!this.drawnCardBanner || this.drawnCardBanner.paused) return;
        this.drawnCardBanner.paused = true;
        this.drawnCardBanner.remainingMs = Math.max(
          900,
          this.drawnCardBanner.remainingMs - (Date.now() - this.drawnCardBanner.startedAt),
        );
        if (this.drawnCardTimer) {
          clearTimeout(this.drawnCardTimer);
          this.drawnCardTimer = null;
        }
        cardEl.classList.add('is-paused');
      });
      cardEl.addEventListener('mouseleave', () => {
        if (!this.drawnCardBanner || !this.drawnCardBanner.paused) return;
        this.drawnCardBanner.paused = false;
        cardEl.classList.remove('is-paused');
        this.scheduleDrawnCardDismiss();
      });
      cardEl.addEventListener('click', () => {
        this.drawnCardBanner = null;
        if (this.drawnCardTimer) {
          clearTimeout(this.drawnCardTimer);
          this.drawnCardTimer = null;
        }
        this.renderOverlaysOnly();
      });
    }
  }
}
