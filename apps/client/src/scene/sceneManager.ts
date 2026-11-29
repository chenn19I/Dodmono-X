import * as THREE from 'three';
import gsap from 'gsap';
import {
  BOARD_LAYOUT,
  FREE_PARKING_TILE,
  JAIL_TILE,
  PLAYER_COLORS,
  TILES,
  createInitialGameState,
  formatMoneyShort,
  getPropertiesInGroup,
  getPropertyAt,
  getTileGridCoord,
  previewDiceLanding,
  type GameEvent,
  type GameState,
  type Player,
} from '@doodle-dash/shared';
import { DOODLE_PALETTE, ZAMA_PALETTE, type BoardThemeId } from './palette.js';
import {
  createOutlineController,
  type DoodleOutlineController,
} from './doodleMaterials.js';
import { buildBoardVisuals, type BoardVisuals, type TilePreviewMarker } from './boardBuilder.js';
import { buildMonopolyVisuals, type MonopolyVisuals } from './monopolyVisuals.js';
import { buildPawnVisual, type PawnVisual } from './pawnBuilder.js';
import { buildDiceVisual, type DiceVisual } from './diceMesh.js';
import { DoodleParticleSystem } from './particleSystem.js';
import { AmbientSparkles } from './ambientSparkles.js';
import { DoodleCameraRig } from './cameraRig.js';
import type { DoodleSoundEngine } from '../audio/soundEngine.js';
import type { AppLanguage } from '../i18n/translations.js';

export interface SceneDebugStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

function createCalloutSprite(text: string, bgHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.fillStyle = bgHex;
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(14, 18, 228, 86, 30);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = DOODLE_PALETTE.ink;
  ctx.font = 'bold 52px "Gaegu", "Patrick Hand", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 1.2, 1);
  return sprite;
}

/**
 * Spring settle function approximating stiffness=180, damping=12.
 */
function springCurve(t: number): number {
  const omega = Math.sqrt(180); // ~13.4
  const zeta = 12 / (2 * omega); // ~0.447
  const dampedFreq = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(dampedFreq * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(dampedFreq * t));
}

function createSafeWebGLRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  const configs: THREE.WebGLRendererParameters[] = [
    { canvas, antialias: true, powerPreference: 'high-performance' },
    { canvas, antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
  ];
  for (const cfg of configs) {
    try {
      return new THREE.WebGLRenderer(cfg);
    } catch {
      // Try next safer WebGL configuration before entering 2D fallback mode
    }
  }
  console.warn('[DodMono] WebGL context unavailable; falling back to 2D sketchbook mode.');
  return null;
}

/** Dispose a throwaway object tree (transient VFX only — never shared materials). */
function disposeTransient(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  });
}

function createCardFaceTexture(deck: 'chance' | 'chest'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  const bg = deck === 'chance' ? '#FF9DBB' : '#9BD8FF';
  const accent = deck === 'chance' ? '#C2255C' : '#1864AB';
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.roundRect(0, 0, 256, 360, 22);
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 340, 16);
  ctx.fill();
  ctx.strokeStyle = '#2B2B33';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 340, 16);
  ctx.stroke();
  ctx.fillStyle = '#2B2B33';
  ctx.font = '800 26px "Baloo 2", "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(deck === 'chance' ? 'CHANCE' : 'CHEST', 128, 52);
  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.arc(128, 178, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2B2B33';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.font = '900 96px "Baloo 2", "Trebuchet MS", sans-serif';
  ctx.fillText(deck === 'chance' ? '?' : '▣', 128, 182);
  ctx.fillStyle = '#2B2B33';
  ctx.font = '700 18px "Baloo 2", "Trebuchet MS", sans-serif';
  ctx.fillText('DODMONO', 128, 312);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createCardBackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFDF7';
  ctx.fillRect(0, 0, 256, 360);
  ctx.strokeStyle = '#2B2B33';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 344);
  ctx.save();
  ctx.beginPath();
  ctx.rect(16, 16, 224, 328);
  ctx.clip();
  ctx.strokeStyle = '#FFD43B';
  ctx.lineWidth = 9;
  for (let x = -360; x < 400; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 360, 360);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#2B2B33';
  ctx.beginPath();
  ctx.arc(128, 180, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFDF7';
  ctx.font = '900 54px "Baloo 2", "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('D', 128, 184);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class DoodleSceneManager {
  private readonly canvasEl: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly keyLight: THREE.DirectionalLight;
  private boardTheme: BoardThemeId = 'zama';
  private readonly cameraRig: DoodleCameraRig;
  private readonly outlineCtrl: DoodleOutlineController;
  private readonly board: BoardVisuals;
  private readonly monopolyVisuals: MonopolyVisuals;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerDownPos = { x: 0, y: 0 };
  private readonly dice: DiceVisual;
  private readonly diceSecondary: DiceVisual;
  private readonly particles: DoodleParticleSystem;
  private readonly sparkles: AmbientSparkles;
  private readonly pawns = new Map<string, PawnVisual>();
  private readonly pawnSignatures = new Map<string, string>();
  private readonly animatingPawns = new Set<string>();
  private readonly sound: DoodleSoundEngine;

  private rafId: number | null = null;
  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private lastBoilStep = -1;
  private paused = false;
  private externalPaused = false;
  private reducedMotion = false;
  private colorblindMode = false;
  private language: AppLanguage = 'en';
  private preferredCameraMode: 'overview' | 'follow' = 'follow';
  private showcaseMode = true;
  private showcasePopulated = false;
  private maxDpr = 2.5;
  private lowFpsStrikes = 0;
  private idleShadowCounter = 0;
  private activeTimeline: gsap.core.Timeline | null = null;
  private activeEventResolve: (() => void) | null = null;
  private readonly activeBatchFinishers = new Set<(skipSync?: boolean) => void>();
  private queueGeneration = 0;
  private optimisticRollTween: gsap.core.Tween | null = null;
  private isPlayingQueue = false;
  private eventQueue: Array<{ event: GameEvent; onDone?: () => void }> = [];
  private latestPlayers: Player[] = [];
  private latestGameState: GameState | null = null;
  private fpsSamples: number[] = [];
  private onStatsUpdate?: (stats: SceneDebugStats) => void;
  private onTileClick?: (tileId: number) => void;
  private onTileHover?: (tileId: number | null, clientX: number, clientY: number) => void;
  private activePlayerColorHex: string = DOODLE_PALETTE.yellow;
  private hoverTileId: number | null = null;

  constructor(canvas: HTMLCanvasElement, sound: DoodleSoundEngine) {
    this.canvasEl = canvas;
    this.sound = sound;
    this.renderer = createSafeWebGLRenderer(canvas);
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(this.maxDpr, Math.max(1.25, window.devicePixelRatio || 1)));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.canvasEl.addEventListener('webglcontextlost', this.handleContextLost);
      this.canvasEl.addEventListener('webglcontextrestored', this.handleContextRestored);
    } else {
      this.canvasEl.parentElement?.classList.add('canvas-fallback-2d');
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ZAMA_PALETTE.deskVoid);

    this.cameraRig = new DoodleCameraRig(window.innerWidth / window.innerHeight);
    this.outlineCtrl = createOutlineController(0.024);

    // Dynamic lighting rig (automatically adapts between Zama Cipher Vault obsidian & Classic Doodle daylight)
    this.hemiLight = new THREE.HemisphereLight(ZAMA_PALETTE.hemiSky, ZAMA_PALETTE.hemiGround, 1.08);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(ZAMA_PALETTE.rimLight, 0.72);
    this.rimLight.position.set(-12, 16, -12);
    this.scene.add(this.rimLight);

    this.keyLight = new THREE.DirectionalLight(ZAMA_PALETTE.keyLight, 1.28);
    this.keyLight.position.set(11, 24, 14);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 52;
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.board = buildBoardVisuals(this.outlineCtrl, 'zama');
    this.scene.add(this.board.group);

    this.monopolyVisuals = buildMonopolyVisuals(this.board, this.outlineCtrl);
    this.scene.add(this.monopolyVisuals.group);

    this.dice = buildDiceVisual(this.outlineCtrl, false);
    this.scene.add(this.dice.group);

    this.diceSecondary = buildDiceVisual(this.outlineCtrl, true);
    this.scene.add(this.diceSecondary.group);

    if (this.renderer) {
      const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const m of mats) {
          const map = (m as { map?: THREE.Texture | null }).map;
          if (map) {
            map.anisotropy = Math.max(map.anisotropy || 1, maxAniso);
            map.needsUpdate = true;
          }
        }
      });
    }

    this.particles = new DoodleParticleSystem();
    this.scene.add(this.particles.mesh);
    this.sparkles = new AmbientSparkles();
    this.scene.add(this.sparkles.points);

    this.canvasEl.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvasEl.addEventListener('pointerup', this.handleCanvasPointerUp);
    this.canvasEl.addEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvasEl.addEventListener('pointerleave', this.handleCanvasPointerLeave);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.populateShowcaseDiorama();
    this.startLoop();
  }

  /**
   * Populates the orbiting Splash/Menu 3D tabletop with all 6 characters and
   * evolving 3D buildings (Lv.1 Cottage -> Lv.5 Grand Hotel) so the opening view
   * immediately looks rich, lively, and inviting.
   */
  private populateShowcaseDiorama(): void {
    if (this.showcasePopulated || this.latestGameState) return;
    this.showcasePopulated = true;
    const demoState = createInitialGameState({
      matchSeed: 20260401,
      board: BOARD_LAYOUT,
      players: [
        { id: 'demo_1', name: 'Mochi', pawn: 'kucing', color: 'pink', accessory: 'flower', isBot: false },
        { id: 'demo_2', name: 'Koko', pawn: 'kodok', color: 'mint', accessory: 'scarf', isBot: true },
        { id: 'demo_3', name: 'Wekwek', pawn: 'bebek', color: 'kuning', accessory: 'headset', isBot: true },
        { id: 'demo_4', name: 'Boba', pawn: 'panda', color: 'biru', accessory: 'glasses', isBot: true },
        { id: 'demo_5', name: 'Roro', pawn: 'dino', color: 'oranye', accessory: 'crown', isBot: true },
        { id: 'demo_6', name: 'Toady', pawn: 'jamur', color: 'ungu', accessory: 'backpack', isBot: true },
      ],
    });
    const demoSpots = [2, 8, 18, 24, 32, 38];
    demoState.players.forEach((pl, i) => {
      pl.position = demoSpots[i % demoSpots.length];
    });
    demoState.parkingPot = 4000;
    // Show all 5 evolving architectural stages across iconic world districts
    demoState.properties[2] = { ownerId: 'demo_1', houses: 1, mortgaged: false }; // Bali: Lv.1 Cottage
    demoState.properties[4] = { ownerId: 'demo_1', houses: 1, mortgaged: false }; // Lombok: Lv.1 Cottage
    demoState.properties[8] = { ownerId: 'demo_2', houses: 2, mortgaged: false }; // Bangkok: Lv.2 Duplex
    demoState.properties[10] = { ownerId: 'demo_2', houses: 2, mortgaged: false }; // Hanoi: Lv.2 Duplex
    demoState.properties[22] = { ownerId: 'demo_3', houses: 3, mortgaged: false }; // Rome: Lv.3 Townhouse
    demoState.properties[24] = { ownerId: 'demo_3', houses: 3, mortgaged: false }; // Paris: Lv.3 Townhouse
    demoState.properties[32] = { ownerId: 'demo_4', houses: 4, mortgaged: false }; // New York: Lv.4 Skyscraper
    demoState.properties[33] = { ownerId: 'demo_4', houses: 4, mortgaged: false }; // Toronto: Lv.4 Skyscraper
    demoState.properties[38] = { ownerId: 'demo_5', houses: 5, mortgaged: false }; // Tokyo: Lv.5 Grand Hotel
    demoState.properties[40] = { ownerId: 'demo_5', houses: 5, mortgaged: false }; // Singapore: Lv.5 Grand Hotel
    demoState.properties[6] = { ownerId: 'demo_6', houses: 0, mortgaged: false }; // Tokyo Station
    demoState.properties[13] = { ownerId: 'demo_6', houses: 0, mortgaged: false }; // Electric Company

    demoState.players.forEach((player, idx) => {
      const pv = buildPawnVisual(
        player.id,
        player.pawn,
        player.color,
        this.outlineCtrl,
        idx * 1.4,
        player.name,
        { accessory: player.accessory ?? 'none', showNameplate: false },
      );
      const pos = this.computeSlotWorldPosition(player.id, player.position, demoState.players);
      pv.root.position.copy(pos);
      pv.root.lookAt(0, pos.y, 0);
      this.pawns.set(player.id, pv);
      this.pawnSignatures.set(player.id, `demo:${player.id}`);
      this.scene.add(pv.root);
    });
    this.monopolyVisuals.syncBoardState(demoState);
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  private clearShowcaseDiorama(): void {
    if (!this.showcasePopulated) return;
    this.showcasePopulated = false;
    for (const [id, pv] of Array.from(this.pawns.entries())) {
      if (id.startsWith('demo_')) {
        this.scene.remove(pv.root);
        this.pawns.delete(id);
        this.pawnSignatures.delete(id);
      }
    }
    if (!this.latestGameState) {
      this.monopolyVisuals.syncBoardState(null);
    }
  }

  public hasWebGL(): boolean {
    return this.renderer !== null;
  }

  public getBoardTheme(): BoardThemeId {
    return this.boardTheme;
  }

  public setBoardTheme(theme: BoardThemeId): void {
    this.boardTheme = theme;
    this.board.setTheme(theme);
    if (theme === 'zama') {
      this.scene.background = new THREE.Color(ZAMA_PALETTE.deskVoid);
      this.hemiLight.color.set(ZAMA_PALETTE.hemiSky);
      this.hemiLight.groundColor.set(ZAMA_PALETTE.hemiGround);
      this.hemiLight.intensity = 1.08;
      this.rimLight.color.set(ZAMA_PALETTE.rimLight);
      this.rimLight.intensity = 0.72;
      this.keyLight.color.set(ZAMA_PALETTE.keyLight);
      this.keyLight.intensity = 1.28;
    } else {
      this.scene.background = new THREE.Color(DOODLE_PALETTE.deskWood);
      this.hemiLight.color.set('#FFFDF9');
      this.hemiLight.groundColor.set('#D6BE9B');
      this.hemiLight.intensity = 1.18;
      this.rimLight.color.set('#DCEBFF');
      this.rimLight.intensity = 0.46;
      this.keyLight.color.set('#FFF6E3');
      this.keyLight.intensity = 1.24;
    }
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  public pulseCipherCore(colorHex?: string): void {
    this.board.pulseCipherCore(colorHex);
  }

  public setDebugStatsCallback(cb: (stats: SceneDebugStats) => void): void {
    this.onStatsUpdate = cb;
  }

  public setTileClickCallback(cb: (tileId: number) => void): void {
    this.onTileClick = cb;
  }

  public setTileHoverCallback(cb: (tileId: number | null, clientX: number, clientY: number) => void): void {
    this.onTileHover = cb;
  }

  public setSelectedTile(tileId: number | null): void {
    this.board.setSelectedTile(tileId);
  }

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private readonly handleCanvasPointerUp = (e: PointerEvent): void => {
    if (this.showcaseMode || !this.onTileClick) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 64) return; // Drag/orbit gesture, not a tap
    const rect = this.canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cameraRig.camera);
    const tileId = this.board.pickTileAtRay(this.raycaster);
    if (tileId !== null) {
      this.sound.playUiClick();
      this.board.setSelectedTile(tileId);
      this.onTileClick(tileId);
    }
  };

  private readonly handleCanvasPointerMove = (e: PointerEvent): void => {
    if (this.showcaseMode) {
      if (this.hoverTileId !== null) {
        this.board.setHoverTile(null);
        this.hoverTileId = null;
        this.onTileHover?.(null, e.clientX, e.clientY);
      }
      this.canvasEl.style.cursor = 'default';
      return;
    }
    const rect = this.canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.cameraRig.camera);
    const tileId = this.board.pickTileAtRay(this.raycaster);
    this.hoverTileId = tileId;
    this.board.setHoverTile(tileId, this.activePlayerColorHex);
    this.canvasEl.style.cursor = tileId !== null ? 'pointer' : 'grab';
    this.onTileHover?.(tileId, e.clientX, e.clientY);
  };

  private readonly handleCanvasPointerLeave = (): void => {
    this.hoverTileId = null;
    this.board.setHoverTile(null);
    this.canvasEl.style.cursor = '';
    this.onTileHover?.(null, 0, 0);
  };

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.outlineCtrl.setReducedMotion(reduced);
  }

  public setColorblindMode(enabled: boolean): void {
    if (this.colorblindMode === enabled) return;
    this.colorblindMode = enabled;
    this.board.setColorblindMode(enabled);
    if (this.latestGameState) {
      this.syncPlayersFromState(this.latestGameState);
    }
  }

  public setLanguage(lang: AppLanguage): void {
    this.language = lang;
  }

  public setPreferredCameraMode(mode: 'overview' | 'follow'): void {
    this.preferredCameraMode = mode;
    if (!this.showcaseMode) {
      this.cameraRig.setMode(mode);
    }
  }

  public getPreferredCameraMode(): 'overview' | 'follow' {
    return this.preferredCameraMode;
  }

  public setShowcaseMode(enabled: boolean): void {
    this.showcaseMode = enabled;
    if (enabled) {
      this.cameraRig.setMode('showcase');
      this.board.setPreviewTiles([]);
      this.board.setActiveTile(null);
      this.board.setHoverTile(null);
      this.hoverTileId = null;
      this.populateShowcaseDiorama();
    } else {
      this.clearShowcaseDiorama();
      this.cameraRig.setMode(this.preferredCameraMode);
    }
  }

  public addCameraOrbit(dxPx: number, dyPx: number): void {
    this.cameraRig.addOrbitDelta(dxPx, dyPx);
  }

  public addCameraZoom(deltaY: number): void {
    this.cameraRig.addZoomDelta(deltaY);
  }

  public resetCameraOrbit(): void {
    this.cameraRig.resetUserOrbit();
  }

  public hasActiveAnimation(): boolean {
    return this.isPlayingQueue || this.activeTimeline !== null;
  }

  public setCameraMode(mode: 'overview' | 'follow' | 'challenge' | 'victory'): void {
    if (this.showcaseMode) return;
    if (mode === 'challenge' && this.preferredCameraMode === 'overview') {
      this.cameraRig.setMode('overview');
      return;
    }
    this.cameraRig.setMode(mode);
  }

  public focusTile(tileId: number): void {
    this.cameraRig.setFollowPoint(this.board.getTileWorldTop(tileId));
  }

  public focusPlayer(playerId: string): void {
    const pv = this.pawns.get(playerId);
    if (pv) {
      this.cameraRig.setFollowPoint(pv.root.position);
      return;
    }
    const p = this.latestPlayers.find((x) => x.id === playerId);
    if (p) {
      this.focusTile(p.position);
    }
  }

  private resolveActiveEvent(): void {
    const resolve = this.activeEventResolve;
    this.activeEventResolve = null;
    resolve?.();
  }

  /**
   * Aborts all active timelines, pending event queues, and scene playback immediately
   * when exiting a match, settling awaiting promises without syncing stale state.
   */
  public abortAnimationsOnExit(): void {
    this.queueGeneration += 1;
    this.eventQueue.length = 0;
    this.cancelOptimisticDiceShake();
    if (this.activeTimeline) {
      this.activeTimeline.kill();
      this.activeTimeline = null;
    }
    this.isPlayingQueue = false;
    this.animatingPawns.clear();
    this.dice.group.visible = false;
    this.diceSecondary.group.visible = false;
    this.board.setPreviewTiles([]);
    this.board.setActiveTile(null);
    this.board.setSelectedTile(null);
    for (const pv of this.pawns.values()) {
      this.scene.remove(pv.root);
    }
    this.pawns.clear();
    this.pawnSignatures.clear();
    this.showcasePopulated = false;
    this.monopolyVisuals.syncBoardState(null);
    this.latestGameState = null;
    this.latestPlayers = [];
    this.resolveActiveEvent();
    const finishers = Array.from(this.activeBatchFinishers);
    this.activeBatchFinishers.clear();
    for (const finish of finishers) {
      try {
        finish(true);
      } catch {
        // Ensure exit cleanup never throws from an interrupted animation batch
      }
    }
  }

  public skipCurrentAnimation(flushAll = true): void {
    if (flushAll) {
      const pendingCallbacks = this.eventQueue.splice(0, this.eventQueue.length);
      if (this.activeTimeline) {
        try {
          this.activeTimeline.progress(1);
        } catch {
          this.activeTimeline.kill();
          this.resolveActiveEvent();
        }
        this.activeTimeline = null;
      }
      this.resolveActiveEvent();
      for (const item of pendingCallbacks) {
        try {
          item.onDone?.();
        } catch {
          // Ensure stale queued callback never blocks turn unlock
        }
      }
      this.isPlayingQueue = false;
      this.animatingPawns.clear();
      if (this.latestGameState) {
        this.syncPlayersFromState(this.latestGameState);
      }
      return;
    }
    if (this.activeTimeline) {
      this.activeTimeline.progress(1);
    }
  }

  public cancelOptimisticDiceShake(): void {
    if (this.optimisticRollTween) {
      this.optimisticRollTween.kill();
      this.optimisticRollTween = null;
    }
  }

  public updateLandingPreview(player: Player | null, show: boolean): void {
    if (!show || !player || this.isPlayingQueue || this.showcaseMode) {
      this.board.setPreviewTiles([]);
      return;
    }
    const seen = new Set<number>();
    const markers: TilePreviewMarker[] = [];
    const maxDie = player.activeBrake ? 3 : 6;
    // If jailed, player can only move by rolling doubles (2, 4, 6, 8, 10, 12; or 2, 4, 6 with brake)
    const candidateSteps =
      player.jailTurns > 0
        ? Array.from({ length: maxDie }, (_, i) => (i + 1) * 2)
        : Array.from({ length: maxDie }, (_, i) => i + 1);
    for (const stepVal of candidateSteps) {
      const p = previewDiceLanding(
        BOARD_LAYOUT,
        player.position,
        stepVal,
        player.activeTurbo,
        player.pawn,
      );
      if (seen.has(p.to)) continue;
      seen.add(p.to);
      const landed = TILES[p.to - 1];
      const prop = getPropertyAt(p.to);
      const ps = this.latestGameState?.properties[p.to];
      const isRivalOwned = Boolean(ps && !ps.mortgaged && ps.ownerId !== player.id);
      const isSelfOwned = Boolean(ps && ps.ownerId === player.id);
      const kind: TilePreviewMarker['kind'] =
        p.to === 1 || landed?.kind === 'free_parking'
          ? 'ladder'
          : landed && (landed.kind === 'goto_jail' || landed.kind === 'tax')
            ? 'snake'
            : landed && (landed.kind === 'challenge' || landed.kind === 'chance' || landed.kind === 'chest')
              ? 'special'
              : prop && !ps
                ? 'ladder'
                : isRivalOwned
                  ? 'snake'
                  : isSelfOwned
                    ? 'normal'
                    : p.bounced
                      ? 'bounced'
                      : 'normal';
      markers.push({ tileId: p.to, kind });
    }
    this.board.setPreviewTiles(markers);
  }

  public syncPlayersFromState(state: GameState): void {
    this.latestGameState = state;
    this.latestPlayers = state.players;
    const validIds = new Set(state.players.map((p) => p.id));

    for (const [id, pv] of this.pawns.entries()) {
      if (!validIds.has(id)) {
        this.scene.remove(pv.root);
        this.pawns.delete(id);
        this.pawnSignatures.delete(id);
      }
    }

    const activeId = state.turnOrder[state.currentTurnIndex];
    const activePlayer = state.players.find((p) => p.id === activeId);
    this.activePlayerColorHex = activePlayer
      ? PLAYER_COLORS[activePlayer.color]?.hex ?? DOODLE_PALETTE.yellow
      : DOODLE_PALETTE.yellow;
    if (this.hoverTileId !== null) {
      this.board.setHoverTile(this.hoverTileId, this.activePlayerColorHex);
    }

    state.players.forEach((player, idx) => {
      const acc = player.accessory ?? 'none';
      const sig = `${player.pawn}:${player.color}:${acc}:${player.name}:${this.colorblindMode ? 'cb1' : 'cb0'}`;
      let pv = this.pawns.get(player.id);
      if (pv && this.pawnSignatures.get(player.id) !== sig) {
        this.scene.remove(pv.root);
        pv = undefined;
      }
      if (!pv) {
        pv = buildPawnVisual(
          player.id,
          player.pawn,
          player.color,
          this.outlineCtrl,
          idx * 1.3,
          player.name,
          { accessory: acc, colorblindMode: this.colorblindMode },
        );
        this.pawns.set(player.id, pv);
        this.pawnSignatures.set(player.id, sig);
        this.scene.add(pv.root);
      }
      pv.setShieldVisible(player.shields > 0 || player.items.includes('shield'));
      pv.setJailedVisible(player.jailTurns > 0 && !player.bankrupt);
      pv.setActiveTurn(player.id === activeId);
      pv.setComboStreak(player.challengeStreak ?? 0);
      if (!this.animatingPawns.has(player.id)) {
        const slotPos = this.computeSlotWorldPosition(player.id, player.position, state.players);
        pv.root.position.copy(slotPos);
      }
    });

    this.monopolyVisuals.syncBoardState(state);

    for (const [id, pv] of this.pawns.entries()) {
      const p = state.players.find((pl) => pl.id === id);
      if (p) pv.root.visible = !p.bankrupt;
    }

    const active = state.players.find((p) => p.id === activeId);
    if (active && !this.isPlayingQueue) {
      this.board.setActiveTile(active.position);
      this.focusTile(active.position);
      this.updateLandingPreview(
        active,
        !active.isBot && (state.phase === 'TURN_BEGIN' || state.phase === 'ROLL'),
      );
    } else if (!this.isPlayingQueue) {
      this.board.setPreviewTiles([]);
    }
    if (this.renderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private computeSlotWorldPosition(
    playerId: string,
    tileId: number,
    players: Player[],
    forceJailed?: boolean,
  ): THREE.Vector3 {
    const base = this.board.getTileWorldTop(tileId);
    const me = players.find((p) => p.id === playerId);

    // Tile 11 (Jail): clearly separate IN JAIL inmates inside the orange barred cell
    // from JUST VISITING players in the outer visiting lane!
    if (tileId === JAIL_TILE) {
      const isJailed = forceJailed ?? Boolean(me && me.jailTurns > 0);
      const cohort = players.filter(
        (p) => !p.bankrupt && p.position === JAIL_TILE && (p.jailTurns > 0) === isJailed,
      );
      const idx = Math.max(0, cohort.findIndex((p) => p.id === playerId));
      if (isJailed) {
        const cellOffsets: Array<[number, number]> = [
          [0.14, -0.18],
          [0.44, -0.18],
          [0.14, 0.14],
          [0.44, 0.14],
        ];
        const [ox, oz] = cellOffsets[idx % cellOffsets.length];
        return new THREE.Vector3(base.x + ox, base.y, base.z + oz);
      }
      const visitOffsets: Array<[number, number]> = [
        [-0.48, 0.56],
        [0.08, 0.62],
        [0.54, 0.62],
        [-0.58, 0.08],
        [-0.58, -0.44],
      ];
      const [vx, vz] = visitOffsets[idx % visitOffsets.length];
      return new THREE.Vector3(base.x + vx, base.y, base.z + vz);
    }

    const sameTile = players.filter((p) => !p.bankrupt && p.position === tileId);
    if (sameTile.length <= 1) return base;

    const coord = getTileGridCoord(tileId);
    const index = Math.max(0, sameTile.findIndex((p) => p.id === playerId));
    if (coord.isCorner) {
      const angle = Math.PI / 4 + (index / sameTile.length) * Math.PI * 2;
      const radius = sameTile.length >= 4 ? 0.48 : 0.42;
      return new THREE.Vector3(
        base.x + Math.cos(angle) * radius,
        base.y,
        base.z + Math.sin(angle) * radius,
      );
    }

    // Spread multiple pawns radially inside rectangular property cards (local x narrow, local z deep)
    const offsets: Array<[number, number]> = [
      [-0.17, -0.1],
      [0.17, -0.1],
      [-0.17, 0.24],
      [0.17, 0.24],
      [0, -0.34],
      [0, 0.44],
    ];
    const [lx, lz] = offsets[index % offsets.length];
    const sinA = Math.sin(coord.angleY);
    const cosA = Math.cos(coord.angleY);
    return new THREE.Vector3(
      base.x + lx * cosA + lz * sinA,
      base.y,
      base.z - lx * sinA + lz * cosA,
    );
  }

  /**
   * Optimistic anticipation shake when user presses Roll button before server replies.
   */
  public startOptimisticDiceShake(playerId: string): void {
    const pv = this.pawns.get(playerId);
    const anchor = pv ? pv.root.position.clone() : new THREE.Vector3(0, 0.5, 0);
    this.dice.setTint('normal');
    this.dice.group.visible = true;
    this.dice.group.position.set(anchor.x, anchor.y + 2.2, anchor.z);
    this.dice.group.scale.setScalar(1);
    this.diceSecondary.group.visible = false;
    this.sound.playDiceRattle();

    this.optimisticRollTween?.kill();
    this.optimisticRollTween = gsap.to(this.dice.mesh.rotation, {
      x: '+=6',
      y: '+=8',
      duration: 0.6,
      repeat: -1,
      ease: 'none',
    });
  }

  public enqueueEvents(events: GameEvent[], finalState: GameState): Promise<void> {
    this.latestGameState = finalState;
    this.latestPlayers = finalState.players;
    if (events.length === 0) {
      this.syncPlayersFromState(finalState);
      return Promise.resolve();
    }
    this.board.setPreviewTiles([]);
    return new Promise((resolve) => {
      let settled = false;
      let watchdogId: ReturnType<typeof setTimeout> | null = null;
      const finishBatch = (skipSync = false) => {
        if (settled) return;
        settled = true;
        this.activeBatchFinishers.delete(finishBatch);
        if (watchdogId !== null) {
          clearTimeout(watchdogId);
          watchdogId = null;
        }
        if (!skipSync) {
          this.syncPlayersFromState(finalState);
        }
        resolve();
      };
      this.activeBatchFinishers.add(finishBatch);

      // Watchdog budget is derived from the real animation length (long dice rolls / many-step hops
      // were previously cut off at 5.5s, teleporting the pawn "past" tiles). Slow pace stretches it.
      const estimateSec = events.reduce((acc, ev) => {
        if (ev.type === 'PawnMoved') return acc + ev.path.length * 0.7 + 2.5;
        return acc + 3.2;
      }, 3);
      const maxWaitMs = document.hidden ? 900 : Math.max(8000, estimateSec * 1000 * 1.6);
      watchdogId = setTimeout(() => {
        if (settled) return;
        this.skipCurrentAnimation(true);
        finishBatch(false);
      }, maxWaitMs);

      events.forEach((ev, idx) => {
        const isLast = idx === events.length - 1;
        this.eventQueue.push({
          event: ev,
          onDone: isLast ? () => finishBatch(false) : undefined,
        });
      });
      if (!this.isPlayingQueue) {
        void this.processQueue();
      }
    });
  }

  private async processQueue(): Promise<void> {
    const gen = this.queueGeneration;
    this.isPlayingQueue = true;
    while (this.queueGeneration === gen && this.eventQueue.length > 0) {
      const next = this.eventQueue.shift()!;
      await this.playSingleEvent(next.event);
      if (this.queueGeneration !== gen) break;
      next.onDone?.();
    }
    if (this.queueGeneration === gen) {
      this.isPlayingQueue = false;
    }
  }

  private showCallout(text: string, worldPos: THREE.Vector3, bgHex: string, duration = 0.9): void {
    const sprite = createCalloutSprite(text, bgHex);
    sprite.position.set(worldPos.x, worldPos.y + 1.4, worldPos.z);
    sprite.scale.set(0.1, 0.05, 1);
    this.scene.add(sprite);

    const tl = gsap.timeline({
      onComplete: () => {
        this.scene.remove(sprite);
        sprite.material.map?.dispose();
        sprite.material.dispose();
      },
    });
    tl.to(sprite.scale, { x: 2.3, y: 1.15, duration: 0.25, ease: 'back.out(2)' })
      .to(sprite.position, { y: worldPos.y + 2.15, duration: duration * 0.7, ease: 'power1.out' }, 0)
      .to(sprite.material, { opacity: 0, duration: 0.25 }, duration * 0.65);
  }

  /** Heavy 3D steel jail cage that drops from above with red/blue police flash & shockwave ring. */
  private spawnJailCage(pos: THREE.Vector3): void {
    const cage = new THREE.Group();
    const barMat = new THREE.MeshBasicMaterial({ color: '#3A4256', transparent: true, opacity: 0.96 });
    const glowMat = new THREE.MeshBasicMaterial({
      color: '#FF4D5E',
      transparent: true,
      opacity: 0,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const blueGlowMat = new THREE.MeshBasicMaterial({
      color: '#4DA6FF',
      transparent: true,
      opacity: 0,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const radius = 0.44;
    for (let i = 0; i < 8; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.94, 6), barMat);
      const a = (i / 8) * Math.PI * 2;
      bar.position.set(Math.cos(a) * radius, 0.47, Math.sin(a) * radius);
      cage.add(bar);
    }
    const topRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.028, 6, 22), barMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 0.94;
    cage.add(topRing);

    const flashRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 28), glowMat);
    flashRing.rotation.x = -Math.PI / 2;
    flashRing.position.y = 0.04;
    cage.add(flashRing);

    const sirenRing = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.86, 28), blueGlowMat);
    sirenRing.rotation.x = -Math.PI / 2;
    sirenRing.position.y = 0.045;
    cage.add(sirenRing);

    cage.position.set(pos.x, pos.y + 3.2, pos.z);
    this.scene.add(cage);

    const tl = gsap.timeline({
      onComplete: () => {
        this.scene.remove(cage);
        disposeTransient(cage);
      },
    });
    tl.to(cage.position, { y: pos.y, duration: 0.28, ease: 'power3.in' }, 0)
      .call(() => {
        this.cameraRig.triggerShake(0.28, 0.34);
        this.particles.spawnDustPuff(pos, this.reducedMotion);
      })
      .to(glowMat, { opacity: 0.9, duration: 0.14, yoyo: true, repeat: 3 }, 0.24)
      .to(blueGlowMat, { opacity: 0.85, duration: 0.14, yoyo: true, repeat: 3 }, 0.34)
      .to(flashRing.scale, { x: 1.65, y: 1.65, duration: 0.55, ease: 'power2.out' }, 0.26)
      .to(barMat, { opacity: 0, duration: 0.35 }, 0.95)
      .to(glowMat, { opacity: 0, duration: 0.3 }, 0.95)
      .to(blueGlowMat, { opacity: 0, duration: 0.3 }, 0.95);
  }

  /** Shattering golden unlock & lifting jail bars burst when released from Jail. */
  private spawnJailBreakEffect(pos: THREE.Vector3): void {
    const group = new THREE.Group();
    const barMat = new THREE.MeshBasicMaterial({ color: '#455066', transparent: true, opacity: 0.95 });
    const goldMat = new THREE.MeshBasicMaterial({
      color: '#FFD43B',
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const bars: THREE.Mesh[] = [];
    const radius = 0.42;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.86, 6), barMat);
      bar.position.set(Math.cos(a) * radius, 0.43, Math.sin(a) * radius);
      bar.userData.angle = a;
      group.add(bar);
      bars.push(bar);
    }
    const waveRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 28), goldMat);
    waveRing.rotation.x = -Math.PI / 2;
    waveRing.position.y = 0.05;
    group.add(waveRing);
    group.position.copy(pos);
    this.scene.add(group);
    this.particles.spawnConfetti(pos, this.reducedMotion, 28);

    const tl = gsap.timeline({
      onComplete: () => {
        this.scene.remove(group);
        disposeTransient(group);
      },
    });
    bars.forEach((bar) => {
      const a = bar.userData.angle as number;
      tl.to(
        bar.position,
        {
          x: Math.cos(a) * 1.45,
          y: 2.1,
          z: Math.sin(a) * 1.45,
          duration: 0.65,
          ease: 'power2.out',
        },
        0,
      );
      tl.to(bar.rotation, { x: Math.cos(a) * 2.2, z: Math.sin(a) * 2.2, duration: 0.65 }, 0);
    });
    tl.to(waveRing.scale, { x: 2.4, y: 2.4, duration: 0.55, ease: 'power2.out' }, 0)
      .to(barMat, { opacity: 0, duration: 0.35 }, 0.35)
      .to(goldMat, { opacity: 0, duration: 0.4 }, 0.25);
  }

  /** Floating 3D Prohibition / Skip emblem ring hovering & pulsing above a skipped pawn. */
  private spawnSkipEmblem(pos: THREE.Vector3): void {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: '#FF5A5F', transparent: true, opacity: 0.96, toneMapped: false });
    const freezeMat = new THREE.MeshBasicMaterial({
      color: '#7CC6FE',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const signGroup = new THREE.Group();
    signGroup.position.y = 1.48;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 22), ringMat);
    const slash = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 0.08), ringMat);
    slash.rotation.z = -Math.PI / 4;
    signGroup.add(outer, slash);
    group.add(signGroup);

    const iceRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.68, 24), freezeMat);
    iceRing.rotation.x = -Math.PI / 2;
    iceRing.position.y = 0.05;
    group.add(iceRing);

    group.position.copy(pos);
    signGroup.scale.setScalar(0.01);
    this.scene.add(group);

    const tl = gsap.timeline({
      onComplete: () => {
        this.scene.remove(group);
        disposeTransient(group);
      },
    });
    tl.to(signGroup.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.24, ease: 'back.out(2.6)' }, 0)
      .to(signGroup.rotation, { y: Math.PI * 2, duration: 0.95, ease: 'power1.inOut' }, 0.1)
      .to(iceRing.scale, { x: 1.5, y: 1.5, duration: 0.65, ease: 'power2.out' }, 0.05)
      .to(ringMat, { opacity: 0, duration: 0.3 }, 0.85)
      .to(freezeMat, { opacity: 0, duration: 0.35 }, 0.7);
  }

  /** Staggered 3D golden coin stream arcing from payer to receiver on rent / magnet transfers. */
  private spawnCoinTransfer(from: THREE.Vector3, to: THREE.Vector3, count = 5): void {
    const coinGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12);
    coinGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const coinMat = new THREE.MeshBasicMaterial({ color: '#FFD43B', toneMapped: false });
      const coin = new THREE.Mesh(coinGeo.clone(), coinMat);
      coin.position.set(from.x, from.y + 0.55, from.z);
      this.scene.add(coin);

      const proxy = { t: 0 };
      const arcH = 2.0 + (i % 3) * 0.45;
      gsap.to(proxy, {
        t: 1,
        delay: i * 0.065,
        duration: 0.52,
        ease: 'power1.inOut',
        onUpdate: () => {
          const p = proxy.t;
          coin.position.x = THREE.MathUtils.lerp(from.x, to.x, p);
          coin.position.z = THREE.MathUtils.lerp(from.z, to.z, p);
          coin.position.y = THREE.MathUtils.lerp(from.y + 0.55, to.y + 0.55, p) + Math.sin(p * Math.PI) * arcH;
          coin.rotation.y += 0.38;
        },
        onComplete: () => {
          this.scene.remove(coin);
          coin.geometry.dispose();
          coinMat.dispose();
        },
      });
    }
    coinGeo.dispose();
  }

  /** Expanding glowing energy ring for item activations & insurance shield blocks. */
  private spawnAuraWave(pos: THREE.Vector3, colorHex: string, maxScale = 2.4): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.52, 28), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.06, pos.z);
    this.scene.add(ring);
    gsap.timeline({
      onComplete: () => {
        this.scene.remove(ring);
        ring.geometry.dispose();
        mat.dispose();
      },
    })
      .to(ring.scale, { x: maxScale, y: maxScale, duration: 0.55, ease: 'power2.out' }, 0)
      .to(ring.position, { y: pos.y + 0.65, duration: 0.55, ease: 'power1.out' }, 0)
      .to(mat, { opacity: 0, duration: 0.42 }, 0.16);
  }

  /** Translucent light pillar that shoots up from a tile (purchase / construction celebration). */
  private spawnLightPillar(pos: THREE.Vector3, colorHex: string, height = 2.6, radius = 0.34): void {
    if (this.reducedMotion) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const geo = new THREE.CylinderGeometry(radius * 0.6, radius, height, 20, 1, true);
    const pillar = new THREE.Mesh(geo, mat);
    pillar.position.set(pos.x, pos.y + height / 2, pos.z);
    pillar.scale.set(0.2, 0.01, 0.2);
    this.scene.add(pillar);
    gsap.timeline({
      onComplete: () => {
        this.scene.remove(pillar);
        geo.dispose();
        mat.dispose();
      },
    })
      .to(pillar.scale, { x: 1, y: 1, z: 1, duration: 0.32, ease: 'power3.out' }, 0)
      .to(pillar.rotation, { y: Math.PI, duration: 0.9, ease: 'none' }, 0)
      .to(mat, { opacity: 0, duration: 0.5, ease: 'power1.in' }, 0.35)
      .to(pillar.scale, { x: 0.15, z: 0.15, duration: 0.5, ease: 'power2.in' }, 0.35);
  }

  /** Spawns a few staggered dust clouds around a tile to sell a "construction site" feel. */
  private spawnConstructionDust(pos: THREE.Vector3, count = 3): void {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random();
      const p = new THREE.Vector3(pos.x + Math.cos(a) * 0.3, pos.y + 0.1, pos.z + Math.sin(a) * 0.3);
      gsap.delayedCall(i * 0.09, () => this.particles.spawnDustPuff(p, this.reducedMotion));
    }
  }

  /** Golden coin shower falling over a pawn (passing / landing on START). */
  private spawnCoinRain(pos: THREE.Vector3, count = 30): void {
    if (this.reducedMotion) {
      this.particles.spawnConfetti(pos, true, 12);
      return;
    }
    const geo = new THREE.CylinderGeometry(0.13, 0.13, 0.035, 14);
    geo.rotateX(Math.PI / 2);
    const mats = [new THREE.MeshBasicMaterial({ color: '#FFD43B', toneMapped: false, transparent: true }),
      new THREE.MeshBasicMaterial({ color: '#FFB703', toneMapped: false, transparent: true })];
    let alive = count;
    for (let i = 0; i < count; i += 1) {
      const mat = mats[i % 2];
      const coin = new THREE.Mesh(geo, mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.5;
      const x = pos.x + Math.cos(a) * r;
      const z = pos.z + Math.sin(a) * r;
      const groundY = pos.y + 0.07;
      coin.position.set(x, groundY + 4.2 + Math.random() * 1.8, z);
      coin.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.scene.add(coin);
      const spinX = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6);
      gsap.timeline({
        delay: Math.random() * 0.7,
        onComplete: () => {
          this.scene.remove(coin);
          alive -= 1;
          if (alive === 0) {
            geo.dispose();
            mats.forEach((m) => m.dispose());
          }
        },
      })
        .to(coin.position, { y: groundY, duration: 0.55 + Math.random() * 0.2, ease: 'power2.in' }, 0)
        .to(coin.rotation, { x: `+=${spinX}`, duration: 0.7, ease: 'none' }, 0)
        .to(coin.position, { y: groundY + 0.28, duration: 0.14, ease: 'power2.out' })
        .to(coin.position, { y: groundY, duration: 0.14, ease: 'power2.in' })
        .to(mat, { opacity: 0, duration: 0.4 }, '+=0.25');
    }
  }

  /** Floating 3D card launching directly from the center Chance/Chest deck, arcing above the pawn & flipping 180°. */
  private spawnCardFlip(deck: 'chance' | 'chest', targetPos: THREE.Vector3): void {
    const deckOrigin = deck === 'chance'
      ? new THREE.Vector3(4.75, 0.55, 4.75)
      : new THREE.Vector3(-4.75, 0.55, -4.75);
    const faceTex = createCardFaceTexture(deck);
    const backTex = createCardBackTexture();
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#FFFDF7', toneMapped: false });
    const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, toneMapped: false });
    const backMat = new THREE.MeshBasicMaterial({ map: backTex, toneMapped: false });
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.08, 0.022), [
      edgeMat,
      edgeMat,
      edgeMat,
      edgeMat,
      faceMat,
      backMat,
    ]);
    card.position.copy(deckOrigin);
    card.rotation.set(-Math.PI / 2, Math.PI, Math.PI / 4);
    card.scale.setScalar(0.55);
    this.scene.add(card);

    const haloMat = new THREE.MeshBasicMaterial({
      color: deck === 'chance' ? '#FF8FB1' : '#7CC6FE',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 28), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(targetPos.x, targetPos.y + 0.06, targetPos.z);
    this.scene.add(halo);

    const arcProxy = { t: 0 };
    const apex = new THREE.Vector3(targetPos.x, targetPos.y + 2.05, targetPos.z);

    // Radiant "reveal" rays that burst behind the card once it flips face-up
    const rayMat = new THREE.MeshBasicMaterial({
      color: deck === 'chance' ? '#FFD1E0' : '#CBE7FF',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const rayGeo = new THREE.CircleGeometry(1.5, 24, 0, Math.PI / 9);
    const rays = new THREE.Group();
    for (let i = 0; i < 9; i += 1) {
      const wedge = new THREE.Mesh(rayGeo, rayMat);
      wedge.rotation.z = (i / 9) * Math.PI * 2;
      rays.add(wedge);
    }
    rays.position.set(apex.x, apex.y, apex.z - 0.05);
    rays.scale.setScalar(0.1);
    // Face the board camera direction (camera looks down from +Z side)
    rays.rotation.x = -0.35;
    this.scene.add(rays);

    const tl = gsap.timeline({
      onComplete: () => {
        this.scene.remove(card);
        this.scene.remove(halo);
        this.scene.remove(rays);
        rayGeo.dispose();
        rayMat.dispose();
        faceTex.dispose();
        backTex.dispose();
        disposeTransient(card);
        halo.geometry.dispose();
        haloMat.dispose();
      },
    });
    tl.to(arcProxy, {
      t: 1,
      duration: 0.44,
      ease: 'power2.out',
      onUpdate: () => {
        const p = arcProxy.t;
        card.position.x = THREE.MathUtils.lerp(deckOrigin.x, apex.x, p);
        card.position.z = THREE.MathUtils.lerp(deckOrigin.z, apex.z, p);
        card.position.y = THREE.MathUtils.lerp(deckOrigin.y, apex.y, p) + Math.sin(p * Math.PI) * 1.6;
      },
    }, 0)
      .to(card.rotation, { x: 0, z: 0, duration: 0.36, ease: 'power2.out' }, 0.06)
      .to(card.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.36, ease: 'back.out(2)' }, 0.1)
      .to(card.rotation, { y: 0, duration: 0.48, ease: 'power2.inOut' }, 0.36)
      // Anticipation wobble, then rays burst out as the face is revealed
      .to(card.rotation, { z: 0.12, duration: 0.09, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0.84)
      .to(rayMat, { opacity: 0.55, duration: 0.2 }, 0.7)
      .to(rays.scale, { x: 1.3, y: 1.3, z: 1.3, duration: 0.9, ease: 'power2.out' }, 0.7)
      .to(rays.rotation, { z: Math.PI / 3, duration: 1.0, ease: 'none' }, 0.7)
      .to(rayMat, { opacity: 0, duration: 0.4 }, 1.15)
      .call(() => {
        this.particles.spawnStarBurst(apex, this.reducedMotion);
      }, undefined, 0.62)
      .to(haloMat, { opacity: 0.85, duration: 0.25 }, 0.45)
      .to(halo.scale, { x: 1.9, y: 1.9, duration: 0.65, ease: 'power2.out' }, 0.45)
      .to(card.position, { y: apex.y + 0.35, duration: 0.42, ease: 'power1.out' }, 0.85)
      .to(card.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.28, ease: 'power2.in' }, 1.25)
      .to(haloMat, { opacity: 0, duration: 0.35 }, 1.1);
  }

  private playSingleEvent(ev: GameEvent): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (this.activeEventResolve === settle) {
          this.activeEventResolve = null;
        }
        resolve();
      };
      this.activeEventResolve = settle;
      const tl = gsap.timeline({
        onComplete: () => {
          if (this.activeTimeline === tl) {
            this.activeTimeline = null;
          }
          settle();
        },
      });
      this.activeTimeline = tl;

      if (ev.type === 'TurnStarted') {
        const pv = this.pawns.get(ev.playerId);
        const p = this.latestPlayers.find((x) => x.id === ev.playerId);
        if (p) {
          this.board.setActiveTile(p.position);
        }
        if (pv) {
          this.cameraRig.setMode(this.preferredCameraMode);
          this.cameraRig.setFollowPoint(pv.root.position);
        }
        tl.to({}, { duration: 0.15 });
        return;
      }

      if (ev.type === 'DiceRolled') {
        this.optimisticRollTween?.kill();
        const rolledVal = ev.diceValues[0];
        const isDual = ev.needsChoice && ev.diceValues.length > 1;
        const pair0 = ev.dicePairs?.[0] ?? [Math.min(6, Math.max(1, rolledVal)), 0];
        const hasTwoPhysicalDice = isDual || (pair0.length >= 2 && pair0[1] >= 1);
        const face1 = isDual
          ? Math.max(1, Math.min(6, ev.dicePairs?.[0]?.[0] ?? 1))
          : Math.max(1, Math.min(6, pair0[0] ?? 1));
        const face2 = isDual
          ? Math.max(1, Math.min(6, ev.dicePairs?.[1]?.[0] ?? 1))
          : Math.max(1, Math.min(6, pair0[1] ?? 1));

        const pv = this.pawns.get(ev.playerId);
        const anchor = pv ? pv.root.position.clone() : new THREE.Vector3(0, 0.5, 0);
        // Toss dice inward toward the Classic Monopoly center court
        const toCenter = new THREE.Vector3(-anchor.x * 0.45, 0, -anchor.z * 0.45);
        const centerSpot = new THREE.Vector3(
          THREE.MathUtils.clamp(anchor.x + toCenter.x, -5.8, 5.8),
          0.52,
          THREE.MathUtils.clamp(anchor.z + toCenter.z, -5.8, 5.8),
        );
        const landing = new THREE.Vector3(centerSpot.x + (hasTwoPhysicalDice ? 0.72 : 0), 0.52, centerSpot.z);
        const landing2 = new THREE.Vector3(centerSpot.x - 0.72, 0.52, centerSpot.z + 0.32);

        const dieTint = ev.usedGoldenDice
          ? 'golden'
          : ev.usedBrake
            ? 'brake'
            : ev.usedTurbo
              ? 'turbo'
              : 'normal';
        this.dice.setTint(dieTint);
        this.dice.group.visible = true;
        this.dice.group.position.set(anchor.x, anchor.y + 2.4, anchor.z);
        const startQuat = this.dice.mesh.quaternion.clone();
        const targetQuat = this.dice.getQuaternionForValue(face1);
        const slerpProxy = { t: 0 };

        if (hasTwoPhysicalDice) {
          this.diceSecondary.setTint(isDual ? 'golden' : dieTint);
          this.diceSecondary.group.visible = true;
          this.diceSecondary.group.position.set(anchor.x - 0.6, anchor.y + 2.5, anchor.z);
          this.diceSecondary.group.scale.setScalar(1);
        } else {
          this.diceSecondary.group.visible = false;
        }
        const startQuat2 = this.diceSecondary.mesh.quaternion.clone();
        const targetQuat2 = this.diceSecondary.getQuaternionForValue(face2);

        // 250ms anticipation shake + 900ms 3-bounce arc throw into center court + slerp orientation
        tl.to(this.dice.group.position, { y: anchor.y + 2.85, duration: 0.14, ease: 'power1.out' })
          .to(this.dice.group.scale, { x: 1.18, y: 0.82, z: 1.18, duration: 0.11 }, '<')
          .to(this.dice.group.position, {
            x: landing.x,
            z: landing.z,
            duration: 0.85,
            ease: 'power2.out',
          })
          // Bounce 1
          .to(this.dice.group.position, { y: landing.y, duration: 0.25, ease: 'power2.in' }, '<')
          .to(this.dice.group.scale, { x: 1.25, y: 0.72, z: 1.25, duration: 0.08 })
          .to(this.dice.group.scale, { x: 1, y: 1, z: 1, duration: 0.1 })
          // Bounce 2
          .to(this.dice.group.position, { y: landing.y + 1.05, duration: 0.18, ease: 'power2.out' }, '<')
          .to(this.dice.group.position, { y: landing.y, duration: 0.18, ease: 'power2.in' })
          .to(this.dice.group.scale, { x: 1.15, y: 0.84, z: 1.15, duration: 0.06 })
          .to(this.dice.group.scale, { x: 1, y: 1, z: 1, duration: 0.08 })
          // Bounce 3 + final settle
          .to(this.dice.group.position, { y: landing.y + 0.42, duration: 0.12, ease: 'power2.out' }, '<')
          .to(this.dice.group.position, { y: landing.y, duration: 0.12, ease: 'power2.in' })
          .to(
            slerpProxy,
            {
              t: 1,
              duration: 0.55,
              ease: 'power2.out',
              onUpdate: () => {
                this.dice.mesh.quaternion.copy(startQuat).slerp(targetQuat, slerpProxy.t);
                if (hasTwoPhysicalDice) {
                  this.diceSecondary.mesh.quaternion.copy(startQuat2).slerp(targetQuat2, slerpProxy.t);
                }
              },
            },
            0.25,
          )
          .call(() => {
            this.sound.playDiceLand();
            this.particles.spawnDustPuff(landing, this.reducedMotion);
            if (hasTwoPhysicalDice) this.particles.spawnDustPuff(landing2, this.reducedMotion);
            this.particles.spawnStarBurst(centerSpot, this.reducedMotion);
            const isDouble = !isDual && pair0.length >= 2 && pair0[0] === pair0[1];
            const label = isDual
              ? `${ev.diceValues[0]} / ${ev.diceValues[1]}`
              : hasTwoPhysicalDice
                ? `${face1}+${face2}=${rolledVal}${isDouble ? (this.language === 'en' ? ' DOUBLES!' : ' KEMBAR!') : ''}${ev.usedTurbo ? ' +2' : ''}`
                : ev.usedTurbo
                  ? `${rolledVal} (+2!)`
                  : `${rolledVal}!`;
            this.showCallout(
              label,
              centerSpot,
              isDouble ? DOODLE_PALETTE.mint : ev.usedTurbo ? DOODLE_PALETTE.blue : DOODLE_PALETTE.yellow,
              0.85,
            );
          })
          .to({}, { duration: 0.65 })
          .call(() => {
            this.dice.group.visible = false;
            this.diceSecondary.group.visible = false;
          });

        if (hasTwoPhysicalDice) {
          tl.to(
            this.diceSecondary.group.position,
            { x: landing2.x, z: landing2.z, duration: 0.82, ease: 'power2.out' },
            0.14,
          ).to(
            this.diceSecondary.group.position,
            { y: landing2.y, duration: 0.55, ease: 'bounce.out' },
            0.22,
          );
        }
        return;
      }

      if (ev.type === 'PawnMoved') {
        const pv = this.pawns.get(ev.playerId);
        if (!pv || ev.path.length === 0) {
          tl.to({}, { duration: 0.05 });
          return;
        }
        this.animatingPawns.add(ev.playerId);
        this.cameraRig.setMode(this.preferredCameraMode);

        const hopDuration = ev.path.length > 8 ? 0.26 : 0.34;
        const arcHeight = 0.98;

        ev.path.forEach((stepTileId, idx) => {
          const prevTileId = idx === 0 ? ev.from : ev.path[idx - 1];
          const fromPos = this.board.getTileWorldTop(prevTileId);
          const isLastStep = idx === ev.path.length - 1;
          const toPos = isLastStep
            ? this.computeSlotWorldPosition(ev.playerId, stepTileId, this.latestPlayers)
            : this.board.getTileWorldTop(stepTileId);

          const proxy = { t: 0 };
          // Takeoff squash 0.85
          tl.to(pv.bodyGroup.scale, { x: 1.08, y: 0.85, z: 1.08, duration: 0.055 })
            .to(proxy, {
              t: 1,
              duration: hopDuration,
              ease: 'none',
              onStart: () => {
                const lookTarget = new THREE.Vector3(toPos.x, pv.root.position.y, toPos.z);
                pv.root.lookAt(lookTarget);
              },
              onUpdate: () => {
                const p = proxy.t;
                pv.root.position.x = THREE.MathUtils.lerp(fromPos.x, toPos.x, p);
                pv.root.position.z = THREE.MathUtils.lerp(fromPos.z, toPos.z, p);
                const arc = Math.sin(p * Math.PI) * arcHeight;
                pv.root.position.y = THREE.MathUtils.lerp(fromPos.y, toPos.y, p) + arc;
                // Mid-air stretch 1.15
                const stretch = 1 + Math.sin(p * Math.PI) * 0.15;
                pv.bodyGroup.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
                this.cameraRig.setFollowPoint(pv.root.position);
              },
              onComplete: () => {
                this.sound.playBoing(idx);
                this.particles.spawnDustPuff(toPos, this.reducedMotion);
                // Tile boing press for 80ms
                this.board.setTileBoing(stepTileId, -0.14, 1.04);
                setTimeout(() => this.board.setTileBoing(stepTileId, 0, 1), 80);
              },
            })
            // Landing squash 0.8 + spring settle (stiffness ~180, damping ~12)
            .to(
              { s: 0 },
              {
                s: 1,
                duration: 0.24,
                ease: 'none',
                onUpdate: function () {
                  const prog = this.targets()[0].s as number;
                  const sp = springCurve(prog * 0.45);
                  const sy = THREE.MathUtils.lerp(0.8, 1.0, sp);
                  const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
                  pv.bodyGroup.scale.set(sxz, sy, sxz);
                },
              },
            );
        });

        tl.to({}, { duration: 0.24 })
          .call(() => {
          this.animatingPawns.delete(ev.playerId);
          if (ev.bounced) {
            this.showCallout(
              this.language === 'en' ? 'Bounce!' : 'Mantul!',
              pv.root.position,
              DOODLE_PALETTE.orange,
              0.85,
            );
          }
        });
        return;
      }

      if (ev.type === 'MoneyChanged' && (ev.reason === 'salary' || ev.reason === 'tax')) {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          if (ev.reason === 'salary' && ev.delta > 0) {
            this.sound.playCashGain();
            this.spawnAuraWave(pv.root.position, DOODLE_PALETTE.yellow, 2.6);
            this.spawnCoinRain(pv.root.position, 34);
            this.particles.spawnConfetti(pv.root.position, this.reducedMotion, 18);
            this.showCallout(
              this.language === 'en'
                ? `+${formatMoneyShort(ev.delta)} SALARY!`
                : `+${formatMoneyShort(ev.delta)} GAJI!`,
              pv.root.position,
              DOODLE_PALETTE.mint,
              1.1,
            );
            tl.to(pv.bodyGroup.position, { y: 0.36, yoyo: true, repeat: 1, duration: 0.16 })
              .to({}, { duration: 0.9 });
            return;
          }
          if (ev.reason === 'tax' && ev.delta < 0) {
            this.sound.playCashPay();
            const potPos = this.board.getTileWorldTop(FREE_PARKING_TILE);
            this.spawnCoinTransfer(pv.root.position, potPos, 5);
            this.spawnAuraWave(pv.root.position, DOODLE_PALETTE.coral, 2.0);
            this.showCallout(
              `-${formatMoneyShort(Math.abs(ev.delta))} ${this.language === 'en' ? 'TAX' : 'PAJAK'}`,
              pv.root.position,
              DOODLE_PALETTE.coral,
              1.05,
            );
            tl.to({}, { duration: 0.42 });
            return;
          }
        }
      }

      if (ev.type === 'PropertyBought') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        const pv = this.pawns.get(ev.playerId);
        const buyer = this.latestPlayers.find((p) => p.id === ev.playerId);
        const buyHex = buyer ? PLAYER_COLORS[buyer.color]?.hex ?? DOODLE_PALETTE.mint : DOODLE_PALETTE.mint;
        const tilePos = this.board.getTileWorldTop(ev.tileId);
        this.spawnAuraWave(tilePos, buyHex, 2.3);
        this.spawnLightPillar(tilePos, buyHex, 2.2);
        if (!pv) {
          tl.to({}, { duration: 0.08 });
          return;
        }
        this.sound.playCashPay();
        const endPos = pv.root.position;
        this.particles.spawnConfetti(endPos, this.reducedMotion, 22);
        this.showCallout(
          this.language === 'en' ? `Bought -${formatMoneyShort(ev.price)}` : `Beli -${formatMoneyShort(ev.price)}`,
          endPos,
          DOODLE_PALETTE.mint,
          1.0,
        );
        tl.to(pv.bodyGroup.position, {
          y: 0.44,
          yoyo: true,
          repeat: 1,
          duration: 0.18,
          ease: 'power2.out',
        }).to(pv.bodyGroup.rotation, { y: Math.PI * 2, duration: 0.36, ease: 'power1.out' }, 0)
          .call(() => {
            pv.bodyGroup.rotation.y = 0;
          });
        return;
      }

      if (ev.type === 'HouseBuilt') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        this.monopolyVisuals.animateHousePop(ev.tileId);
        this.focusTile(ev.tileId);
        this.sound.playBuildHouse();
        const pos = this.board.getTileWorldTop(ev.tileId);
        this.spawnAuraWave(pos, ev.houses >= 5 ? DOODLE_PALETTE.yellow : DOODLE_PALETTE.mint, ev.houses >= 5 ? 2.8 : 2.1);
        this.spawnConstructionDust(pos, 2 + Math.min(ev.houses, 5));
        this.spawnLightPillar(
          pos,
          ev.houses >= 5 ? DOODLE_PALETTE.yellow : DOODLE_PALETTE.mint,
          1.6 + ev.houses * 0.45,
          ev.houses >= 5 ? 0.5 : 0.36,
        );
        if (ev.houses >= 5) {
          this.particles.spawnConfetti(pos, this.reducedMotion, 36);
        } else {
          this.particles.spawnStarBurst(pos, this.reducedMotion);
        }
        const en = this.language === 'en';
        const tierLabel =
          ev.houses >= 5
            ? en ? 'GRAND HOTEL!' : 'HOTEL MEGAH!'
            : ev.houses === 4
              ? en ? 'SKYSCRAPER!' : 'GEDUNG TINGGI!'
              : ev.houses === 3
                ? en ? 'TOWNHOUSE!' : 'RUKO 3 LANTAI!'
                : ev.houses === 2
                  ? en ? 'DUPLEX!' : 'VILA 2 LANTAI!'
                  : en ? 'COTTAGE!' : 'RUMAH BARU!';
        this.showCallout(
          tierLabel,
          pos,
          ev.houses >= 5 ? DOODLE_PALETTE.yellow : DOODLE_PALETTE.mint,
          1.1,
        );
        if (ev.houses >= 5) {
          // Cinematic low-angle orbit around the freshly built grand hotel
          this.cameraRig.playCinematic(pos, 2.0);
          this.cameraRig.triggerShake(0.3, 0.18);
          tl.to({}, { duration: 2.1 });
          return;
        }
        tl.to({}, { duration: 0.46 });
        return;
      }

      if (ev.type === 'HouseSold' || ev.type === 'PropertyMortgaged' || ev.type === 'PropertyUnmortgaged') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        this.sound.playCashGain();
        const pos = this.board.getTileWorldTop(ev.tileId);
        const label =
          ev.type === 'HouseSold'
            ? this.language === 'en'
              ? 'House Sold'
              : 'Rumah Dijual'
            : ev.type === 'PropertyMortgaged'
              ? this.language === 'en'
                ? 'Mortgaged'
                : 'Hipotek'
              : this.language === 'en'
                ? 'Redeemed'
                : 'Lunas!';
        this.showCallout(label, pos, DOODLE_PALETTE.yellow, 0.85);
        tl.to({}, { duration: 0.2 });
        return;
      }

      if (ev.type === 'TradeResolved') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        const p1 = this.pawns.get(ev.proposerId);
        if (ev.accepted && p1) {
          this.sound.playCashGain();
          this.particles.spawnConfetti(p1.root.position, this.reducedMotion, 22);
          this.showCallout(
            this.language === 'en' ? 'Trade Deal!' : 'Deal Trade!',
            p1.root.position,
            DOODLE_PALETTE.yellow,
            1.0,
          );
          tl.to({}, { duration: 0.3 });
        } else {
          tl.to({}, { duration: 0.1 });
        }
        return;
      }

      if (ev.type === 'RentPaid') {
        const payer = this.pawns.get(ev.fromId);
        const receiver = this.pawns.get(ev.toId);
        if (!payer) {
          tl.to({}, { duration: 0.05 });
          return;
        }
        if (ev.blockedByInsurance) {
          this.sound.playItemUse();
          this.spawnAuraWave(payer.root.position, DOODLE_PALETTE.blue, 2.5);
          this.showCallout(
            this.language === 'en' ? 'Shield Blocked!' : 'Ditahan Asuransi!',
            payer.root.position,
            DOODLE_PALETTE.blue,
            1.1,
          );
          tl.to(payer.shieldBubble.scale, {
            x: 1.55,
            y: 1.55,
            z: 1.55,
            duration: 0.28,
            yoyo: true,
            repeat: 1,
          });
          return;
        }
        this.sound.playCashPay();
        this.showCallout(
          `-${formatMoneyShort(ev.amount)}`,
          payer.root.position,
          DOODLE_PALETTE.coral,
          1.0,
        );
        if (receiver) {
          this.spawnCoinTransfer(payer.root.position, receiver.root.position, 5);
          this.showCallout(`+${formatMoneyShort(ev.amount)}`, receiver.root.position, DOODLE_PALETTE.mint, 1.05);
          this.particles.spawnStarBurst(receiver.root.position, this.reducedMotion);
          this.spawnLightPillar(receiver.root.position, DOODLE_PALETTE.mint, 1.4, 0.26);
        }
        tl.to(payer.bodyGroup.position, { y: 0.3, yoyo: true, repeat: 1, duration: 0.16 })
          .to({}, { duration: 0.34 });
        return;
      }

      if (ev.type === 'WentToJail') {
        const pv = this.pawns.get(ev.playerId);
        if (!pv) {
          tl.to({}, { duration: 0.05 });
          return;
        }
        this.animatingPawns.add(ev.playerId);
        const startPos = pv.root.position.clone();
        const endPos = this.computeSlotWorldPosition(ev.playerId, JAIL_TILE, this.latestPlayers, true);
        const jailProxy = { t: 0, spin: 0 };
        this.sound.playJailSlam();
        this.spawnAuraWave(startPos, '#FF4D5E', 2.2);

        tl.to(jailProxy, {
          spin: Math.PI * 2,
          duration: 0.38,
          ease: 'power2.in',
          onUpdate: () => {
            pv.bodyGroup.rotation.y = jailProxy.spin;
            pv.root.position.y = startPos.y + Math.sin(jailProxy.spin * 0.5) * 0.55;
          },
        })
          .to(jailProxy, {
            t: 1,
            duration: 0.62,
            ease: 'power2.inOut',
            onUpdate: () => {
              const p = jailProxy.t;
              pv.root.position.x = THREE.MathUtils.lerp(startPos.x, endPos.x, p);
              pv.root.position.z = THREE.MathUtils.lerp(startPos.z, endPos.z, p);
              pv.root.position.y = THREE.MathUtils.lerp(startPos.y, endPos.y, p) + Math.sin(p * Math.PI) * 3.1;
              pv.bodyGroup.rotation.y = p * Math.PI * 4;
              this.cameraRig.setFollowPoint(pv.root.position);
            },
            onComplete: () => {
              pv.bodyGroup.rotation.y = 0;
              pv.root.position.copy(endPos);
              pv.setJailedVisible(true);
              pv.setDizzyVisible(true);
              this.animatingPawns.delete(ev.playerId);
              this.showCallout(
                this.language === 'en' ? 'LOCKED UP!' : 'MASUK PENJARA!',
                endPos,
                DOODLE_PALETTE.coral,
                1.2,
              );
              this.spawnJailCage(endPos);
              setTimeout(() => pv.setDizzyVisible(false), 2600);
            },
          })
          .to({}, { duration: 0.42 });
        return;
      }

      if (ev.type === 'ReleasedFromJail') {
        const pv = this.pawns.get(ev.playerId);
        if (!pv) {
          tl.to({}, { duration: 0.08 });
          return;
        }
        this.animatingPawns.add(ev.playerId);
        const fromPos = pv.root.position.clone();
        const visitPos = this.computeSlotWorldPosition(ev.playerId, JAIL_TILE, this.latestPlayers, false);
        this.sound.playConfettiFanfare();
        pv.setJailedVisible(false);
        this.spawnJailBreakEffect(fromPos);
        this.showCallout(
          this.language === 'en' ? 'FREE!' : 'BEBAS!',
          fromPos,
          DOODLE_PALETTE.mint,
          1.15,
        );
        const hopProxy = { t: 0 };
        tl.to(hopProxy, {
          t: 1,
          duration: 0.45,
          ease: 'power2.out',
          onUpdate: () => {
            const p = hopProxy.t;
            pv.root.position.x = THREE.MathUtils.lerp(fromPos.x, visitPos.x, p);
            pv.root.position.z = THREE.MathUtils.lerp(fromPos.z, visitPos.z, p);
            pv.root.position.y = THREE.MathUtils.lerp(fromPos.y, visitPos.y, p) + Math.sin(p * Math.PI) * 0.72;
            this.cameraRig.setFollowPoint(pv.root.position);
          },
          onComplete: () => {
            pv.root.position.copy(visitPos);
            this.animatingPawns.delete(ev.playerId);
          },
        }).to({}, { duration: 0.2 });
        return;
      }

      if (ev.type === 'CardDrawn') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playCardDraw();
          this.showCallout(
            ev.deck === 'chance'
              ? this.language === 'en'
                ? 'CHANCE!'
                : 'KESEMPATAN!'
              : this.language === 'en'
                ? 'CHEST!'
                : 'PETI KAS!',
            pv.root.position,
            ev.deck === 'chance' ? DOODLE_PALETTE.pink : DOODLE_PALETTE.blue,
            1.15,
          );
          this.spawnCardFlip(ev.deck, pv.root.position);
          tl.to(pv.bodyGroup.position, { y: 0.38, yoyo: true, repeat: 1, duration: 0.16 })
            .to({}, { duration: 0.72 });
        } else {
          tl.to({}, { duration: 0.14 });
        }
        return;
      }

      if (ev.type === 'TurnSkipped') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playChallengeFail();
          this.cameraRig.setFollowPoint(pv.root.position);
          this.spawnSkipEmblem(pv.root.position);
          this.showCallout(
            this.language === 'en' ? 'SKIPPED!' : 'LEWAT!',
            pv.root.position,
            DOODLE_PALETTE.coral,
            1.15,
          );
          pv.setDizzyVisible(true);
          tl.to(pv.bodyGroup.rotation, { z: 0.24, duration: 0.08, yoyo: true, repeat: 5 }, 0)
            .to(pv.bodyGroup.position, { y: 0.14, duration: 0.1, yoyo: true, repeat: 3 }, 0)
            .call(() => pv.setDizzyVisible(false))
            .to({}, { duration: 0.45 });
        } else {
          tl.to({}, { duration: 0.15 });
        }
        return;
      }

      if (ev.type === 'AuctionWon') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playAuctionGavel();
          this.particles.spawnConfetti(pv.root.position, this.reducedMotion, 24);
          this.showCallout(
            this.language === 'en' ? `Auction ${formatMoneyShort(ev.amount)}!` : `Lelang ${formatMoneyShort(ev.amount)}!`,
            pv.root.position,
            DOODLE_PALETTE.yellow,
            1.0,
          );
          tl.to(pv.bodyGroup.position, { y: 0.44, yoyo: true, repeat: 1, duration: 0.18 });
        } else {
          tl.to({}, { duration: 0.12 });
        }
        return;
      }

      if (ev.type === 'PlayerBankrupt') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.cameraRig.triggerShake(0.28, 0.34);
          this.spawnAuraWave(pv.root.position, DOODLE_PALETTE.coral, 2.8);
          this.particles.spawnDustPuff(pv.root.position, this.reducedMotion);
          this.showCallout(
            this.language === 'en' ? 'BANKRUPT!' : 'BANGKRUT!',
            pv.root.position,
            DOODLE_PALETTE.coral,
            1.25,
          );
          tl.to(pv.bodyGroup.rotation, { z: Math.PI, y: Math.PI * 2, duration: 0.55, ease: 'power2.in' }, 0)
            .to(pv.bodyGroup.scale, {
              x: 0.05,
              y: 0.05,
              z: 0.05,
              duration: 0.55,
              ease: 'power2.in',
              onComplete: () => {
                pv.root.visible = false;
                pv.bodyGroup.rotation.set(0, 0, 0);
                pv.bodyGroup.scale.set(1, 1, 1);
              },
            }, 0);
        } else {
          tl.to({}, { duration: 0.3 });
        }
        return;
      }

      if (ev.type === 'GroupMonopolyCompleted') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        const pv = this.pawns.get(ev.playerId);
        this.sound.playMonopolyComplete();
        const burstOrigin = pv ? pv.root.position : new THREE.Vector3(0, 0.5, 0);
        this.particles.spawnConfetti(burstOrigin, this.reducedMotion, 44);
        // Golden light pillars sweep across every deed of the completed color set
        const owner = this.latestPlayers.find((p) => p.id === ev.playerId);
        const setHex = owner ? PLAYER_COLORS[owner.color]?.hex ?? DOODLE_PALETTE.yellow : DOODLE_PALETTE.yellow;
        getPropertiesInGroup(ev.groupId).forEach((gp, i) => {
          const gpos = this.board.getTileWorldTop(gp.tileId);
          gsap.delayedCall(i * 0.18, () => {
            this.spawnAuraWave(gpos, DOODLE_PALETTE.yellow, 2.4);
            this.spawnLightPillar(gpos, i % 2 === 0 ? DOODLE_PALETTE.yellow : setHex, 3.2, 0.4);
            this.particles.spawnStarBurst(gpos, this.reducedMotion);
          });
        });
        this.showCallout(
          this.language === 'en' ? `MONOPOLY! ${ev.groupName}` : `MONOPOLI! ${ev.groupName}`,
          burstOrigin,
          DOODLE_PALETTE.yellow,
          1.2,
        );
        if (pv) {
          tl.to(pv.bodyGroup.position, { y: 0.5, yoyo: true, repeat: 3, duration: 0.16, ease: 'power1.out' });
        } else {
          tl.to({}, { duration: 0.35 });
        }
        return;
      }

      if (ev.type === 'MarketEventChanged') {
        if (ev.eventId !== 'normal') {
          this.sound.playMarketHeadline();
          this.particles.spawnStarBurst(new THREE.Vector3(0, 0.55, 0), this.reducedMotion);
        }
        tl.to({}, { duration: 0.25 });
        return;
      }

      if (ev.type === 'GameWon') {
        const pv = this.pawns.get(ev.winnerId);
        if (pv) {
          this.cameraRig.setFollowPoint(pv.root.position);
          this.cameraRig.setMode('victory');
          this.sound.playConfettiFanfare();
          this.particles.spawnConfetti(pv.root.position, this.reducedMotion, 60);
          tl.to(pv.bodyGroup.position, { y: 0.55, yoyo: true, repeat: 5, duration: 0.22, ease: 'power1.out' });
        } else {
          tl.to({}, { duration: 0.5 });
        }
        return;
      }

      if (ev.type === 'ParkingPotCollected') {
        if (this.latestGameState) this.monopolyVisuals.syncBoardState(this.latestGameState);
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playCashGain();
          this.particles.spawnConfetti(pv.root.position, this.reducedMotion, 28);
          this.showCallout(
            `🅿️ +${formatMoneyShort(ev.amount)}!`,
            pv.root.position,
            DOODLE_PALETTE.yellow,
            1.1,
          );
          tl.to(pv.bodyGroup.position, { y: 0.45, yoyo: true, repeat: 2, duration: 0.16, ease: 'power2.out' });
        } else {
          tl.to({}, { duration: 0.12 });
        }
        return;
      }

      if (ev.type === 'MissionCompleted') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playConfettiFanfare();
          this.particles.spawnConfetti(pv.root.position, this.reducedMotion, 28);
          const en = this.language === 'en';
          this.showCallout(
            en ? `Mission +${ev.moneyDelta}!` : `Misi +${ev.moneyDelta}!`,
            pv.root.position,
            DOODLE_PALETTE.yellow,
            1.05,
          );
          tl.to(pv.bodyGroup.position, { y: 0.44, yoyo: true, repeat: 1, duration: 0.18, ease: 'power2.out' });
        } else {
          tl.to({}, { duration: 0.14 });
        }
        return;
      }

      if (ev.type === 'ItemUsed') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.sound.playItemUse();
          this.particles.spawnStarBurst(pv.root.position, this.reducedMotion);
          const auraColor =
            ev.item === 'shield'
              ? DOODLE_PALETTE.blue
              : ev.item === 'brake' || ev.item === 'rival_brake'
                ? DOODLE_PALETTE.coral
                : ev.item === 'magnet_star'
                  ? DOODLE_PALETTE.purple
                  : DOODLE_PALETTE.yellow;
          this.spawnAuraWave(pv.root.position, auraColor, 2.2);
          if (ev.item === 'magnet_star' && ev.targetPlayerId) {
            const victim = this.pawns.get(ev.targetPlayerId);
            if (victim) this.spawnCoinTransfer(victim.root.position, pv.root.position, 4);
          }
          if (ev.item === 'rival_brake' && ev.targetPlayerId) {
            const victim = this.pawns.get(ev.targetPlayerId);
            if (victim) this.spawnAuraWave(victim.root.position, DOODLE_PALETTE.coral, 2.0);
          }
          const en = this.language === 'en';
          const tag =
            ev.item === 'shield'
              ? en
                ? 'Shield!'
                : 'Perisai!'
              : ev.item === 'golden_dice'
                ? en
                  ? 'Golden Die!'
                  : 'Dadu Emas!'
                : ev.item === 'brake'
                  ? en
                    ? 'Brake!'
                    : 'Rem!'
                  : ev.item === 'rival_brake'
                    ? en
                      ? 'Rival Trap!'
                      : 'Rem Lawan!'
                    : ev.item === 'star_multiplier'
                      ? '2x ★!'
                      : ev.item === 'magnet_star'
                        ? en
                          ? 'Magnet!'
                          : 'Magnet!'
                        : ev.item === 'swap_turbo'
                          ? 'Turbo +2!'
                          : en
                            ? 'Mystery!'
                            : 'Kejutan!';
          this.showCallout(tag, pv.root.position, DOODLE_PALETTE.yellow, 0.95);
          tl.to(pv.bodyGroup.scale, { y: 1.2, x: 0.88, z: 0.88, yoyo: true, repeat: 1, duration: 0.16 })
            .to({}, { duration: 0.22 });
        } else {
          tl.to({}, { duration: 0.1 });
        }
        return;
      }

      if (ev.type === 'ExtraRollGranted') {
        const pv = this.pawns.get(ev.playerId);
        if (pv) {
          this.particles.spawnStarBurst(pv.root.position, this.reducedMotion);
          this.showCallout(
            this.language === 'en' ? 'Roll Again!' : 'Lempar Lagi!',
            pv.root.position,
            DOODLE_PALETTE.yellow,
            0.8,
          );
          tl.to(pv.bodyGroup.position, { y: 0.3, yoyo: true, repeat: 1, duration: 0.14 });
        } else {
          tl.to({}, { duration: 0.1 });
        }
        return;
      }

      // Default subtle pause for informational events
      tl.to({}, { duration: 0.08 });
    });
  }

  private startLoop(): void {
    if (!this.renderer) return;
    const renderer = this.renderer;
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      if (this.paused) return;

      const now = performance.now();
      const dtSec = Math.min(0.05, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;
      this.elapsedSec += dtSec;

      // Update boiling line step at ~9 fps
      const boilStep = Math.floor(this.elapsedSec * 9);
      if (boilStep !== this.lastBoilStep) {
        this.lastBoilStep = boilStep;
        this.outlineCtrl.setBoilingStep(boilStep);
      }

      this.board.updateIdle(this.elapsedSec, this.reducedMotion);
      this.monopolyVisuals.updateIdle(this.elapsedSec, this.reducedMotion);
      for (const [id, pv] of this.pawns.entries()) {
        pv.updateIdle(this.elapsedSec, dtSec, this.animatingPawns.has(id), this.reducedMotion);
      }
      this.particles.update(dtSec);
      this.sparkles.update(dtSec, this.elapsedSec, this.reducedMotion);
      this.cameraRig.update(dtSec, this.elapsedSec, this.reducedMotion);

      // Update directional shadow map on motion, dice rolls, or every 10th idle frame
      this.idleShadowCounter = (this.idleShadowCounter + 1) % 10;
      if (
        this.isPlayingQueue ||
        this.animatingPawns.size > 0 ||
        this.dice.group.visible ||
        this.diceSecondary.group.visible ||
        this.idleShadowCounter === 0
      ) {
        renderer.shadowMap.needsUpdate = true;
      }

      renderer.render(this.scene, this.cameraRig.camera);

      // Update debug FPS & draw call telemetry without ever downgrading canvas DPR (keeps board crisp)
      if (dtSec > 0) {
        this.fpsSamples.push(1 / dtSec);
        if (this.fpsSamples.length > 24) this.fpsSamples.shift();
        if (this.fpsSamples.length % 12 === 0) {
          const avgFps = Math.round(
            this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length,
          );
          if (avgFps < 36 && this.fpsSamples.length >= 24) {
            this.lowFpsStrikes++;
          } else {
            this.lowFpsStrikes = 0;
          }
          if (this.onStatsUpdate) {
            this.onStatsUpdate({
              fps: avgFps,
              drawCalls: renderer.info.render.calls,
              triangles: renderer.info.render.triangles,
            });
          }
        }
      }
    };
    tick();
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.paused = true;
  };

  private readonly handleContextRestored = (): void => {
    this.paused = document.hidden || this.externalPaused;
    if (this.renderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.lastFrameMs = performance.now();
  };

  private readonly handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(this.maxDpr, Math.max(1.25, window.devicePixelRatio || 1)));
      this.renderer.setSize(w, h);
    }
    this.cameraRig.setAspect(w / h);
  };

  public setExternalPause(paused: boolean): void {
    this.externalPaused = paused;
    this.paused = document.hidden || this.externalPaused;
    if (!this.paused) {
      this.lastFrameMs = performance.now();
    }
  }

  private readonly handleVisibility = (): void => {
    this.paused = document.hidden || this.externalPaused;
    if (!this.paused) {
      this.lastFrameMs = performance.now();
    }
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.canvasEl.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvasEl.removeEventListener('pointerup', this.handleCanvasPointerUp);
    this.canvasEl.removeEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvasEl.removeEventListener('pointerleave', this.handleCanvasPointerLeave);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.canvasEl.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvasEl.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.renderer?.dispose();
  }
}
