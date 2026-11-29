import * as THREE from 'three';
import {
  CHALLENGE_TILES,
  FREE_PARKING_TILE,
  GO_TO_JAIL_TILE,
  JAIL_TILE,
  MONOPOLY_CORNER_SIZE,
  MONOPOLY_EDGE_DEPTH,
  MONOPOLY_EDGE_WIDTH,
  PROPERTY_GROUPS,
  START_TILE,
  TILES,
  ZAMA_VAULT_TILE_LABELS,
  formatMoneyShort,
  getPropertyAt,
  getTaxAt,
  getTileGridCoord,
  type Tile,
} from '@doodle-dash/shared';
import { DOODLE_PALETTE, ZAMA_PALETTE, type BoardThemeId } from './palette.js';
import {
  addOutlineMesh,
  applyVertexWobble,
  createCardDeckTopTexture,
  createDeskSurfaceTexture,
  createDoodleToonMaterial,
  createPaperTableTexture,
  createZamaCardDeckTopTexture,
  createZamaDeskSurfaceTexture,
  createZamaVaultTableTexture,
  type DoodleOutlineController,
} from './doodleMaterials.js';

export interface TilePreviewMarker {
  tileId: number;
  kind: 'normal' | 'ladder' | 'snake' | 'boss' | 'bounced' | 'special';
}

export interface BoardVisuals {
  group: THREE.Group;
  tileTopY: number[];
  setTileBoing: (tileId: number, offsetY: number, scaleXZ?: number) => void;
  setActiveTile: (tileId: number | null) => void;
  setSelectedTile: (tileId: number | null) => void;
  setHoverTile: (tileId: number | null, colorHex?: string) => void;
  pickTileAtRay: (raycaster: THREE.Raycaster) => number | null;
  setPreviewTiles: (previews: TilePreviewMarker[]) => void;
  setColorblindMode: (enabled: boolean) => void;
  setTheme: (theme: BoardThemeId) => void;
  pulseCipherCore: (colorHex?: string) => void;
  updateIdle: (elapsedSec: number, reducedMotion: boolean) => void;
  getTileWorldTop: (tileId: number) => THREE.Vector3;
}

function createRoundedSlabGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.08,
  bevelSize = 0.025,
  bevelThickness = 0.055,
): THREE.BufferGeometry {
  const hw = width / 2 - radius;
  const hd = depth / 2 - radius;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd - radius);
  shape.lineTo(hw, -hd - radius);
  shape.quadraticCurveTo(hw + radius, -hd - radius, hw + radius, -hd);
  shape.lineTo(hw + radius, hd);
  shape.quadraticCurveTo(hw + radius, hd + radius, hw, hd + radius);
  shape.lineTo(-hw, hd + radius);
  shape.quadraticCurveTo(-hw - radius, hd + radius, -hw - radius, hd);
  shape.lineTo(-hw - radius, -hd);
  shape.quadraticCurveTo(-hw - radius, -hd - radius, -hw, -hd - radius);

  // Lower segment counts preserve chunky rounded silhouette while slashing instanced vertex cost
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function archetypeBadgeSymbol(tile: Tile): string {
  // Monopoly kind glyphs take priority; challenge arenas show their archetype
  switch (tile.kind) {
    case 'start':
      return 'GO';
    case 'jail':
      return '⌂';
    case 'free_parking':
      return '☕';
    case 'goto_jail':
      return '>>';
    case 'chance':
      return '?';
    case 'chest':
      return '▣';
    case 'tax':
      return '$';
    case 'rail':
      return '⇥';
    case 'utility':
      return '⚡';
    case 'challenge':
      break; // fall through to the archetype symbol below
    default:
      break;
  }
  switch (tile.archetype) {
    case 'start':
      return 'MULAI';
    case 'boss_doodle':
      return 'BOS';
    case 'tap_timing':
      return '◎';
    case 'quick_quiz':
      return '?';
    case 'memory_doodle':
      return '♣';
    case 'spam_tap':
      return '!';
    case 'swipe_dodge':
      return '⇄';
    case 'shadow_match':
      return '◐';
    case 'quick_math':
      return '∑';
    case 'word_scramble':
      return 'Az';
    case 'trace_line':
      return '~';
    case 'lucky_wheel':
      return '☼';
    case 'stroop_color':
      return '◈';
    case 'quick_duel':
      return '×';
    case 'gift_trap':
      return '★';
    case 'bubble_pop':
      return '◉';
    case 'rhythm_clap':
      return '♪';
    case 'color_count':
      return '❖';
    case 'balance_bar':
      return '≈';
    case 'pair_flip':
      return '◫';
    case 'number_order':
      return '#';
    case 'odd_one_out':
      return '✧';
    case 'pattern_next':
      return '⊞';
    case 'math_compare':
      return '><';
    case 'target_sum':
      return '=+';
    case 'arrow_blitz':
      return '↕';
    case 'cipher_auction':
      return '◈';
    case 'acl_keymaster':
      return '⚿';
    default:
      return '•';
  }
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontPx: number,
  fontFamily = '"Patrick Hand", "Comic Sans MS", sans-serif',
): void {
  let size = fontPx;
  ctx.font = `bold ${size}px ${fontFamily}`;
  while (size > 16 && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `bold ${size}px ${fontFamily}`;
  }
  ctx.fillText(text, x, y, maxWidth);
}

function wrapCardTitle(text: string): string[] {
  const cleaned = text.trim();
  const words = cleaned.split(/\s+/);
  if (words.length === 1) {
    return cleaned.length > 9 ? [cleaned.slice(0, 8) + '…'] : [cleaned];
  }
  if (words.length === 2) {
    return words;
  }
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

/**
 * White rounded-square click-target brackets, tinted per player by the
 * hover material color. Drawn once and reused for every tile.
 */
function createHoverTargetTexture(): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  // Soft translucent fill so the tile reads as "clickable"
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.beginPath();
  ctx.roundRect(26, 26, s - 52, s - 52, 26);
  ctx.fill();

  // Four chunky corner brackets
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const m = 20;
  const L = 62;
  const corners: Array<[number, number, number, number, number, number]> = [
    [m, m + L, m, m, m + L, m],
    [s - m - L, m, s - m, m, s - m, m + L],
    [m, s - m - L, m, s - m, m + L, s - m],
    [s - m - L, s - m, s - m, s - m, s - m, s - m - L],
  ];
  for (const [x1, y1, x2, y2, x3, y3] of corners) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }

  // Fine dashed inner frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 5;
  ctx.setLineDash([14, 11]);
  ctx.strokeRect(48, 48, s - 96, s - 96);
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a crisp miniature vector national flag so country identities read
 * clearly on every OS (including Windows where emoji flags render as letters).
 */
function drawCountryFlag(
  ctx: CanvasRenderingContext2D,
  code: string | undefined,
  cx: number,
  cy: number,
  w = 34,
  h = 22,
): void {
  if (!code) return;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.clip();

  switch (code) {
    case 'ID': // Indonesia: red / white
      ctx.fillStyle = '#CE1126';
      ctx.fillRect(x, y, w, h / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y + h / 2, w, h / 2);
      break;
    case 'JP': // Japan: white with crimson sun
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#BC002D';
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'TH': // Thailand: red-white-blue-white-red
      ctx.fillStyle = '#A51931';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y + h * 0.17, w, h * 0.66);
      ctx.fillStyle = '#2D2A4A';
      ctx.fillRect(x, y + h * 0.33, w, h * 0.34);
      break;
    case 'VN': // Vietnam: red with gold star
      ctx.fillStyle = '#DA251D';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#FFCD00';
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'PH': // Philippines: blue/red + white hoist triangle
      ctx.fillStyle = '#0038A8';
      ctx.fillRect(x, y, w, h / 2);
      ctx.fillStyle = '#CE1126';
      ctx.fillRect(x, y + h / 2, w, h / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.42, cy);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FCD116';
      ctx.beginPath();
      ctx.arc(x + w * 0.15, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'MY': // Malaysia: red/white stripes + blue canton
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#CC0001';
      for (let i = 0; i < 4; i++) ctx.fillRect(x, y + i * (h / 4), w, h / 8);
      ctx.fillStyle = '#010066';
      ctx.fillRect(x, y, w * 0.5, h * 0.54);
      ctx.fillStyle = '#FFCC00';
      ctx.beginPath();
      ctx.arc(x + w * 0.24, y + h * 0.27, 3.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'AE': // UAE: green/white/black + red hoist
      ctx.fillStyle = '#00732F';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#111111';
      ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
      ctx.fillStyle = '#FF0000';
      ctx.fillRect(x, y, w * 0.28, h);
      break;
    case 'EG': // Egypt: red/white/black + gold emblem
      ctx.fillStyle = '#CE1126';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#111111';
      ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
      ctx.fillStyle = '#C09300';
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
      break;
    case 'IT': // Italy: green/white/red vertical
      ctx.fillStyle = '#009246';
      ctx.fillRect(x, y, w / 3, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + w / 3, y, w / 3, h);
      ctx.fillStyle = '#CE2B37';
      ctx.fillRect(x + (w * 2) / 3, y, w / 3, h);
      break;
    case 'FR': // France: blue/white/red vertical
      ctx.fillStyle = '#002395';
      ctx.fillRect(x, y, w / 3, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + w / 3, y, w / 3, h);
      ctx.fillStyle = '#ED2939';
      ctx.fillRect(x + (w * 2) / 3, y, w / 3, h);
      break;
    case 'GB': // UK: Union Jack simplified
      ctx.fillStyle = '#012169';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + h);
      ctx.moveTo(x + w, y);
      ctx.lineTo(x, y + h);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, cy - 3.5, w, 7);
      ctx.fillRect(cx - 3.5, y, 7, h);
      ctx.fillStyle = '#C8102E';
      ctx.fillRect(x, cy - 2, w, 4);
      ctx.fillRect(cx - 2, y, 4, h);
      break;
    case 'DE': // Germany: black/red/gold
      ctx.fillStyle = '#111111';
      ctx.fillRect(x, y, w, h / 3);
      ctx.fillStyle = '#DD0000';
      ctx.fillRect(x, y + h / 3, w, h / 3);
      ctx.fillStyle = '#FFCE00';
      ctx.fillRect(x, y + (h * 2) / 3, w, h / 3);
      break;
    case 'ES': // Spain: red/gold/red
      ctx.fillStyle = '#AA151B';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#F1BF00';
      ctx.fillRect(x, y + h * 0.25, w, h * 0.5);
      break;
    case 'US': // USA: red/white stripes + blue canton
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#B22234';
      for (let i = 0; i < 4; i++) ctx.fillRect(x, y + i * (h / 4), w, h / 7);
      ctx.fillStyle = '#3C3B6E';
      ctx.fillRect(x, y, w * 0.46, h * 0.54);
      break;
    case 'CA': // Canada: red/white/red + red maple dot
      ctx.fillStyle = '#FF0000';
      ctx.fillRect(x, y, w * 0.28, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + w * 0.28, y, w * 0.44, h);
      ctx.fillStyle = '#FF0000';
      ctx.fillRect(x + w * 0.72, y, w * 0.28, h);
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'SG': // Singapore: red/white + crescent
      ctx.fillStyle = '#EF3340';
      ctx.fillRect(x, y, w, h / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y + h / 2, w, h / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x + w * 0.26, y + h * 0.26, 3.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
      ctx.fillStyle = '#FFD166';
      ctx.fillRect(x, y, w, h);
  }
  ctx.restore();

  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.stroke();
}

function createTileAtlasTexture(): THREE.CanvasTexture {
  const size = 2048;
  const cell = size / 11;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cornerTiles = new Set([START_TILE, JAIL_TILE, FREE_PARKING_TILE, GO_TO_JAIL_TILE]);
  // Square classic Monopoly deed cards (11 x 11 atlas cells).
  const CARD_W = cell;
  const CARD_H = cell;
  const SAFE_W = CARD_W - 24;

  for (let i = 0; i < 40; i++) {
    const tile = TILES[i];
    const col = i % 11;
    const row = Math.floor(i / 11);
    const x = col * cell;
    const y = row * cell;
    const prop = getPropertyAt(tile.id);

    ctx.save();
    if (cornerTiles.has(tile.id)) {
      ctx.translate(x, y);
      const S = cell;
      ctx.strokeStyle = 'rgba(43, 40, 56, 0.78)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(8, 8, S - 16, S - 16, 18);
      ctx.stroke();

      if (tile.kind === 'start') {
        ctx.fillStyle = '#0B8F5F';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawFittedText(ctx, '← START', S / 2, S * 0.36, S - 32, 42, '"Gaegu", "Patrick Hand", sans-serif');
        ctx.fillStyle = '#D62839';
        drawFittedText(ctx, 'COLLECT', S / 2, S * 0.61, S - 36, 20);
        drawFittedText(ctx, 'SALARY +$2K', S / 2, S * 0.78, S - 32, 24, '"Gaegu", "Patrick Hand", sans-serif');
      } else if (tile.kind === 'jail') {
        // Upper-right inset jail cell with bars strictly inside box & clean bottom lane label
        ctx.fillStyle = '#FF9F5A';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(S * 0.24, 16, S * 0.62, S * 0.56, 10);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 4;
        for (let b = 0; b < 4; b++) {
          const bx = S * 0.34 + b * (S * 0.14);
          ctx.beginPath();
          ctx.moveTo(bx, 22);
          ctx.lineTo(bx, S * 0.68);
          ctx.stroke();
        }
        // Clean label pill inside bars so text never collides with bar lines
        ctx.fillStyle = '#FFF5E1';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(S * 0.28, S * 0.36, S * 0.54, S * 0.18, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = DOODLE_PALETTE.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawFittedText(ctx, 'IN JAIL', S * 0.55, S * 0.45, S * 0.48, 22);
        drawFittedText(ctx, 'JUST VISITING', S / 2, S * 0.85, S - 32, 21);
      } else if (tile.kind === 'free_parking') {
        ctx.fillStyle = '#D62839';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(S * 0.26, 22, S * 0.48, S * 0.42, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 46px "Gaegu", "Patrick Hand", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('P', S / 2, 22 + S * 0.21);
        ctx.fillStyle = DOODLE_PALETTE.ink;
        drawFittedText(ctx, 'FREE PARKING', S / 2, S * 0.8, S - 32, 23);
      } else if (tile.kind === 'goto_jail') {
        // Crisp geometric red siren dome + amber badge instead of emoji glyph
        ctx.fillStyle = '#E63946';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(S / 2, S * 0.33, 24, Math.PI, 0);
        ctx.lineTo(S / 2 + 24, S * 0.43);
        ctx.lineTo(S / 2 - 24, S * 0.43);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFD166';
        ctx.fillRect(S / 2 - 28, S * 0.43, 56, 8);
        ctx.strokeRect(S / 2 - 28, S * 0.43, 56, 8);

        ctx.fillStyle = DOODLE_PALETTE.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawFittedText(ctx, 'GO TO JAIL!', S / 2, S * 0.66, S - 32, 24);
        ctx.fillStyle = '#C82333';
        drawFittedText(ctx, '→ JAIL #11', S / 2, S * 0.83, S - 36, 20);
      }
      ctx.restore();
      continue;
    }

    // Square classic Monopoly deed card
    ctx.translate(x, y);

    // Classic outer ink frame around each deed slot
    ctx.strokeStyle = 'rgba(36, 34, 45, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(5, 5, CARD_W - 10, CARD_H - 10, 12);
    ctx.stroke();

    if (prop && tile.kind === 'street') {
      const group = prop.groupId ? PROPERTY_GROUPS[prop.groupId] : null;
      const bandColor = group?.hex ?? DOODLE_PALETTE.purple;
      ctx.fillStyle = bandColor;
      ctx.beginPath();
      ctx.roundRect(6, 6, CARD_W - 12, 42, [10, 10, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(6, 48);
      ctx.lineTo(CARD_W - 6, 48);
      ctx.stroke();

      // Crisp miniature national flag emblem tucked neatly in header band
      if (prop.countryCode) {
        drawCountryFlag(ctx, prop.countryCode, CARD_W / 2, 27, 36, 22);
      }

      const lines = wrapCardTitle(prop.name);
      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (lines.length === 1) {
        drawFittedText(ctx, lines[0], CARD_W / 2, 78, SAFE_W, 24);
      } else {
        drawFittedText(ctx, lines[0], CARD_W / 2, 70, SAFE_W, 21);
        drawFittedText(ctx, lines[1], CARD_W / 2, 92, SAFE_W, 21);
      }

      // Authentic country label right below city name
      if (prop.country) {
        ctx.fillStyle = 'rgba(36, 34, 45, 0.62)';
        drawFittedText(ctx, prop.country.toUpperCase(), CARD_W / 2, 118, SAFE_W, 14);
      }

      ctx.fillStyle = '#0D6E4E';
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 22, SAFE_W, 25, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (prop && (tile.kind === 'rail' || tile.kind === 'utility')) {
      const isRail = tile.kind === 'rail';
      const isElectric = tile.id === 13;
      ctx.fillStyle = isRail
        ? 'rgba(124, 198, 254, 0.36)'
        : isElectric
          ? 'rgba(255, 209, 102, 0.42)'
          : 'rgba(116, 208, 255, 0.42)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 54, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      if (isRail) {
        // Classic train front silhouette
        ctx.fillStyle = DOODLE_PALETTE.ink;
        ctx.beginPath();
        ctx.roundRect(CARD_W / 2 - 15, 39, 30, 26, 6);
        ctx.fill();
        ctx.fillStyle = '#FFF8E8';
        ctx.fillRect(CARD_W / 2 - 10, 44, 20, 10);
        ctx.fillStyle = '#FFD166';
        ctx.beginPath();
        ctx.arc(CARD_W / 2 - 7, 59, 3, 0, Math.PI * 2);
        ctx.arc(CARD_W / 2 + 7, 59, 3, 0, Math.PI * 2);
        ctx.fill();
        if (prop.countryCode) {
          drawCountryFlag(ctx, prop.countryCode, CARD_W - 26, 22, 26, 16);
        }
      } else if (isElectric) {
        // Classic Electric Company glowing bulb icon
        ctx.fillStyle = '#FFD43B';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(CARD_W / 2, 48, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7E8DA0';
        ctx.fillRect(CARD_W / 2 - 6, 59, 12, 9);
        ctx.strokeRect(CARD_W / 2 - 6, 59, 12, 9);
      } else {
        // Classic Water Works droplet icon
        ctx.fillStyle = '#38A3E8';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(CARD_W / 2, 34);
        ctx.bezierCurveTo(CARD_W / 2 + 16, 52, CARD_W / 2 + 15, 68, CARD_W / 2, 68);
        ctx.bezierCurveTo(CARD_W / 2 - 15, 68, CARD_W / 2 - 16, 52, CARD_W / 2, 34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = wrapCardTitle(prop.name);
      if (lines.length === 1) {
        drawFittedText(ctx, lines[0], CARD_W / 2, 104, SAFE_W, 21);
      } else {
        drawFittedText(ctx, lines[0], CARD_W / 2, 98, SAFE_W, 20);
        drawFittedText(ctx, lines[1], CARD_W / 2, 120, SAFE_W, 20);
      }

      ctx.fillStyle = '#0D6E4E';
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 22, SAFE_W, 25, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (tile.kind === 'chance' || tile.kind === 'chest') {
      const isChance = tile.kind === 'chance';
      ctx.fillStyle = isChance ? 'rgba(255, 143, 177, 0.35)' : 'rgba(124, 198, 254, 0.35)';
      ctx.beginPath();
      ctx.roundRect(12, 14, CARD_W - 24, 92, 14);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.stroke();

      if (isChance) {
        ctx.fillStyle = '#D6336C';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 54px "Gaegu", "Patrick Hand", sans-serif';
        ctx.fillText('?', CARD_W / 2, 62);
      } else {
        // Mini treasure chest icon
        ctx.fillStyle = '#D98A3A';
        ctx.strokeStyle = DOODLE_PALETTE.ink;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(CARD_W / 2 - 22, 42, 44, 32, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFD166';
        ctx.fillRect(CARD_W / 2 - 22, 54, 44, 7);
        ctx.strokeRect(CARD_W / 2 - 22, 54, 44, 7);
      }

      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawFittedText(ctx, isChance ? 'CHANCE' : 'COMMUNITY CHEST', CARD_W / 2, 130, SAFE_W, 18);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.45)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 18, SAFE_W, 15);
    } else if (tile.kind === 'tax') {
      ctx.fillStyle = 'rgba(230, 57, 70, 0.16)';
      ctx.beginPath();
      ctx.roundRect(10, 12, CARD_W - 20, CARD_H - 24, 12);
      ctx.fill();
      // Gold coin / diamond tax emblem
      ctx.fillStyle = '#FFD166';
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 54, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C82333';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 30px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText('$', CARD_W / 2, 55);
      ctx.fillStyle = DOODLE_PALETTE.ink;
      drawFittedText(ctx, tile.id === 39 ? 'LUXURY TAX' : 'INCOME TAX', CARD_W / 2, 98, SAFE_W, 20);
      ctx.fillStyle = '#C82333';
      drawFittedText(ctx, `-${formatMoneyShort(getTaxAt(tile.id) ?? 1000)}`, CARD_W / 2, CARD_H - 36, SAFE_W, 24, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (tile.kind === 'challenge') {
      ctx.strokeStyle = '#7C5CFA';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.roundRect(10, 14, CARD_W - 20, CARD_H - 28, 14);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#6741D9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 40px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText(archetypeBadgeSymbol(tile), CARD_W / 2, 62);

      ctx.fillStyle = DOODLE_PALETTE.ink;
      drawFittedText(ctx, tile.mode === 'duel' ? 'DUEL 1v1!' : 'CHALLENGE!', CARD_W / 2, 118, SAFE_W, 20);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.5)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 24, SAFE_W, 15);
    } else {
      ctx.fillStyle = 'rgba(110, 231, 183, 0.25)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 62, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 30px "Gaegu", sans-serif';
      ctx.fillText('☕', CARD_W / 2, 64);
      drawFittedText(ctx, 'REST STOP', CARD_W / 2, 118, SAFE_W, 20);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.5)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 24, SAFE_W, 15);
    }

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-contrast Obsidian + Zama Gold 40-tile atlas for the Zama Cipher Vault board theme.
 */
function createZamaTileAtlasTexture(): THREE.CanvasTexture {
  const size = 2048;
  const cell = size / 11;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const CARD_W = 200;
  const CARD_H = 200;
  const SAFE_W = 164;

  for (let i = 0; i < 40; i++) {
    const tile = TILES[i];
    const col = i % 11;
    const row = Math.floor(i / 11);
    const x0 = col * cell;
    const y0 = row * cell;
    const label = ZAMA_VAULT_TILE_LABELS[tile.id];

    ctx.save();
    ctx.translate(x0, y0);
    ctx.scale(cell / CARD_W, cell / CARD_H);

    // Obsidian card body with crisp gold/slate rim
    const isCorner =
      tile.kind === 'start' ||
      tile.kind === 'jail' ||
      tile.kind === 'free_parking' ||
      tile.kind === 'goto_jail';
    const cardBg =
      tile.kind === 'start'
        ? '#102920'
        : tile.kind === 'jail'
          ? '#2A1815'
          : tile.kind === 'free_parking'
            ? '#2A220F'
            : tile.kind === 'goto_jail'
              ? '#31131E'
              : tile.kind === 'challenge'
                ? '#1F1638'
                : '#141B2D';

    ctx.fillStyle = cardBg;
    ctx.strokeStyle = isCorner ? ZAMA_PALETTE.zamaGold : 'rgba(255, 210, 8, 0.45)';
    ctx.lineWidth = isCorner ? 7 : 4.5;
    ctx.beginPath();
    ctx.roundRect(7, 7, CARD_W - 14, CARD_H - 14, 16);
    ctx.fill();
    ctx.stroke();

    const prop = getPropertyAt(tile.id);

    if (tile.kind === 'street' && prop) {
      const groupHex = prop.groupId ? PROPERTY_GROUPS[prop.groupId]?.hex ?? ZAMA_PALETTE.zamaGold : ZAMA_PALETTE.zamaGold;
      // Glowing color group header bar
      ctx.fillStyle = groupHex;
      ctx.beginPath();
      ctx.roundRect(12, 12, CARD_W - 24, 38, [11, 11, 4, 4]);
      ctx.fill();

      // District cipher badge
      ctx.fillStyle = '#090D16';
      ctx.font = 'bold 18px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label?.badge ?? `T${tile.id}`, CARD_W / 2, 31);

      // Zama district name
      ctx.fillStyle = '#F8FAFC';
      const lines = wrapCardTitle(label?.name ?? prop.name);
      if (lines.length === 1) {
        drawFittedText(ctx, lines[0], CARD_W / 2, 92, SAFE_W, 25, '"Trebuchet MS", sans-serif');
      } else {
        drawFittedText(ctx, lines[0], CARD_W / 2, 79, SAFE_W, 22, '"Trebuchet MS", sans-serif');
        drawFittedText(ctx, lines[1], CARD_W / 2, 106, SAFE_W, 22, '"Trebuchet MS", sans-serif');
      }

      // Protocol sub-tag
      ctx.fillStyle = 'rgba(45, 212, 191, 0.85)';
      drawFittedText(ctx, label?.subtitle ?? 'FHEVM', CARD_W / 2, 134, SAFE_W, 14, '"Consolas", monospace');

      // Price in cDOD
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 25, SAFE_W, 22, '"Consolas", monospace');
    } else if (tile.kind === 'rail' && prop) {
      ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 54, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ZAMA_PALETTE.cyan;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = ZAMA_PALETTE.cyan;
      ctx.font = 'bold 20px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label?.badge ?? 'R', CARD_W / 2, 55);

      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, label?.name ?? prop.name, CARD_W / 2, 112, SAFE_W, 21, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = 'rgba(45, 212, 191, 0.8)';
      drawFittedText(ctx, label?.subtitle ?? 'RELAYER', CARD_W / 2, 137, SAFE_W, 13, '"Consolas", monospace');
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 24, SAFE_W, 21, '"Consolas", monospace');
    } else if (tile.kind === 'utility' && prop) {
      ctx.fillStyle = 'rgba(255, 210, 8, 0.16)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 54, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ZAMA_PALETTE.zamaGold;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      ctx.font = 'bold 24px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡', CARD_W / 2, 55);

      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, label?.name ?? prop.name, CARD_W / 2, 112, SAFE_W, 20, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 24, SAFE_W, 21, '"Consolas", monospace');
    } else if (tile.kind === 'start') {
      ctx.fillStyle = ZAMA_PALETTE.mint;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawFittedText(ctx, 'GENESIS', CARD_W / 2, 62, SAFE_W, 34, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      drawFittedText(ctx, '+$2K cDOD', CARD_W / 2, 108, SAFE_W, 24, '"Consolas", monospace');
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      drawFittedText(ctx, 'ERC-7984 START', CARD_W / 2, 146, SAFE_W, 15, '"Consolas", monospace');
    } else if (tile.kind === 'jail') {
      ctx.fillStyle = '#FB923C';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawFittedText(ctx, 'KEY LOCK', CARD_W / 2, 70, SAFE_W, 30, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      drawFittedText(ctx, 'AUDIT / VISIT', CARD_W / 2, 122, SAFE_W, 17, '"Consolas", monospace');
    } else if (tile.kind === 'free_parking') {
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawFittedText(ctx, 'VAULT POT', CARD_W / 2, 68, SAFE_W, 28, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = ZAMA_PALETTE.cyan;
      drawFittedText(ctx, 'TAX REBATE', CARD_W / 2, 122, SAFE_W, 18, '"Consolas", monospace');
    } else if (tile.kind === 'goto_jail') {
      ctx.fillStyle = ZAMA_PALETTE.coral;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawFittedText(ctx, 'ACL DENY', CARD_W / 2, 68, SAFE_W, 28, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, 'TO KEY LOCK', CARD_W / 2, 122, SAFE_W, 17, '"Consolas", monospace');
    } else if (tile.kind === 'chance' || tile.kind === 'chest') {
      const isChance = tile.kind === 'chance';
      const accent = isChance ? ZAMA_PALETTE.zamaGold : ZAMA_PALETTE.cyan;
      ctx.fillStyle = isChance ? 'rgba(255, 210, 8, 0.16)' : 'rgba(45, 212, 191, 0.16)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 58, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 34px "Consolas", monospace';
      ctx.fillText(isChance ? '?' : '◈', CARD_W / 2, 60);

      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, isChance ? 'CIPHER CHANCE' : 'MYSTERY VAULT', CARD_W / 2, 120, SAFE_W, 18, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = accent;
      drawFittedText(ctx, isChance ? 'FHE.randEuint8' : 'euint8 PRIVATE', CARD_W / 2, 154, SAFE_W, 13, '"Consolas", monospace');
    } else if (tile.kind === 'tax') {
      const tax = getTaxAt(tile.id);
      ctx.fillStyle = 'rgba(248, 113, 113, 0.18)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 56, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ZAMA_PALETTE.coral;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 28px "Consolas", monospace';
      ctx.fillText('HCU', CARD_W / 2, 57);
      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, label?.name ?? 'AUDIT TAX', CARD_W / 2, 114, SAFE_W, 19, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = ZAMA_PALETTE.coral;
      drawFittedText(ctx, `-${formatMoneyShort(tax || 1000)}`, CARD_W / 2, CARD_H - 24, SAFE_W, 21, '"Consolas", monospace');
    } else if (tile.kind === 'challenge') {
      ctx.fillStyle = 'rgba(167, 139, 250, 0.2)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 58, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ZAMA_PALETTE.violet;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = ZAMA_PALETTE.zamaGold;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 24px "Consolas", monospace';
      ctx.fillText(label?.badge ?? 'FHE', CARD_W / 2, 59);
      ctx.fillStyle = '#F8FAFC';
      drawFittedText(ctx, label?.name ?? 'FHE ARENA', CARD_W / 2, 118, SAFE_W, 19, '"Trebuchet MS", sans-serif');
      ctx.fillStyle = ZAMA_PALETTE.violet;
      drawFittedText(ctx, label?.subtitle ?? 'CHALLENGE', CARD_W / 2, 152, SAFE_W, 14, '"Consolas", monospace');
    }

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 3D Spinning Zama FHE Cipher Core centerpiece hovering above the center of the board.
 */
function buildZamaCipherCore(): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  beaconLight: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  outerRingMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  group.position.set(0, 0.04, 0);

  // Octagonal dark alloy vault pedestal
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.75, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: '#141B2D', roughness: 0.4, metalness: 0.65 }),
  );
  base.position.y = 0.11;
  base.receiveShadow = true;
  group.add(base);

  const goldTrim = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.055, 10, 32),
    new THREE.MeshStandardMaterial({
      color: ZAMA_PALETTE.zamaGold,
      emissive: '#8A6B00',
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.85,
    }),
  );
  goldTrim.rotation.x = Math.PI / 2;
  goldTrim.position.y = 0.22;
  group.add(goldTrim);

  // Glowing pedestal energy disc
  const beaconLight = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 24),
    new THREE.MeshBasicMaterial({
      color: ZAMA_PALETTE.zamaGold,
      transparent: true,
      opacity: 0.28,
      toneMapped: false,
    }),
  );
  beaconLight.rotation.x = -Math.PI / 2;
  beaconLight.position.y = 0.235;
  group.add(beaconLight);

  // Floating Golden FHE Octahedron Crystal
  const crystalMat = new THREE.MeshStandardMaterial({
    color: ZAMA_PALETTE.zamaGold,
    emissive: ZAMA_PALETTE.zamaGold,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.82,
    flatShading: true,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 0), crystalMat);
  crystal.position.y = 1.55;
  crystal.castShadow = true;
  group.add(crystal);

  // Counter-rotating Homomorphic Lattice Rings
  const outerRingMat = new THREE.MeshStandardMaterial({
    color: ZAMA_PALETTE.cyan,
    emissive: ZAMA_PALETTE.cyan,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.75,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.048, 10, 40), outerRingMat);
  outerRing.position.y = 1.55;
  group.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.04, 10, 36),
    new THREE.MeshStandardMaterial({
      color: ZAMA_PALETTE.zamaGold,
      emissive: ZAMA_PALETTE.zamaGold,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.85,
    }),
  );
  innerRing.position.y = 1.55;
  innerRing.rotation.x = Math.PI / 3;
  group.add(innerRing);

  return { group, crystal, outerRing, innerRing, beaconLight, crystalMat, outerRingMat };
}

function buildZoneProps(outlineCtrl: DoodleOutlineController): {
  group: THREE.Group;
  clouds: THREE.Object3D[];
  chestTopMat: THREE.MeshStandardMaterial;
  chanceTopMat: THREE.MeshStandardMaterial;
  classicPropsGroup: THREE.Group;
} {
  const group = new THREE.Group();
  const classicPropsGroup = new THREE.Group();
  const clouds: THREE.Object3D[] = [];
  const outlineMat = outlineCtrl.material;

  // 1. Two layered 3D card decks inside golden trim trays (Chance & Community Chest / Mystery Vault)
  const goldTrayMat = createDoodleToonMaterial({ color: '#E8C36A' });
  const chestTopMat = new THREE.MeshStandardMaterial({
    map: createCardDeckTopTexture('chest'),
    roughness: 0.58,
    metalness: 0.05,
  });
  const chanceTopMat = new THREE.MeshStandardMaterial({
    map: createCardDeckTopTexture('chance'),
    roughness: 0.58,
    metalness: 0.05,
  });
  const buildCardStack = (cx: number, cz: number, deck: 'chest' | 'chance') => {
    const stack = new THREE.Group();
    // Recessed brass card tray base
    const tray = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.08, 2.24), goldTrayMat);
    tray.position.y = 0.04;
    tray.receiveShadow = true;
    addOutlineMesh(tray, outlineMat);
    stack.add(tray);

    const deckBody = new THREE.Mesh(
      new THREE.BoxGeometry(3.16, 0.34, 2.02),
      new THREE.MeshStandardMaterial({
        color: '#F5EDDA',
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
    deckBody.position.y = 0.21;
    deckBody.castShadow = true;
    deckBody.receiveShadow = true;
    addOutlineMesh(deckBody, outlineMat);
    stack.add(deckBody);

    const topCap = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 1.98),
      deck === 'chest' ? chestTopMat : chanceTopMat,
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = 0.386;
    topCap.receiveShadow = true;
    stack.add(topCap);

    // Slightly fanned stray top card corner for rich tabletop realism
    const topCardAccent = new THREE.Mesh(
      new THREE.BoxGeometry(3.12, 0.025, 1.98),
      new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.7 }),
    );
    topCardAccent.position.set(0.03, 0.37, -0.02);
    topCardAccent.rotation.y = deck === 'chance' ? 0.035 : -0.035;
    stack.add(topCardAccent);

    stack.position.set(cx, 0.02, cz);
    stack.rotation.y = Math.PI / 4;
    return stack;
  };
  group.add(buildCardStack(-4.75, -4.75, 'chest'));
  group.add(buildCardStack(4.75, 4.75, 'chance'));

  // 2. Charming miniature center-court park trees & vintage streetlamps in the 2 unused court corners
  const trunkMat = createDoodleToonMaterial({ color: '#8C6239' });
  const leafDarkMat = createDoodleToonMaterial({ color: '#40B578' });
  const leafLightMat = createDoodleToonMaterial({ color: '#6EE7B7' });
  const lampPostMat = createDoodleToonMaterial({ color: '#394053' });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#FFF3A1', toneMapped: false });
  const benchMat = createDoodleToonMaterial({ color: '#C98A55' });

  const buildMiniParkCorner = (cx: number, cz: number, rotY: number) => {
    const corner = new THREE.Group();
    corner.position.set(cx, 0.02, cz);
    corner.rotation.y = rotY;

    // Stylized sculpted doodle tree
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.65, 8), trunkMat);
    trunk.position.set(-0.55, 0.33, -0.45);
    trunk.castShadow = true;
    addOutlineMesh(trunk, outlineMat);
    corner.add(trunk);

    const canopy1 = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), leafDarkMat);
    canopy1.position.set(-0.55, 0.86, -0.45);
    canopy1.scale.set(1.1, 0.9, 1.1);
    canopy1.castShadow = true;
    addOutlineMesh(canopy1, outlineMat);
    corner.add(canopy1);

    const canopy2 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), leafLightMat);
    canopy2.position.set(-0.28, 1.05, -0.35);
    canopy2.castShadow = true;
    addOutlineMesh(canopy2, outlineMat);
    corner.add(canopy2);

    // Mini vintage streetlamp
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 1.05, 8), lampPostMat);
    post.position.set(0.42, 0.52, -0.58);
    post.castShadow = true;
    addOutlineMesh(post, outlineMat);
    corner.add(post);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lampBulbMat);
    bulb.position.set(0.42, 1.12, -0.58);
    corner.add(bulb);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 8), lampPostMat);
    cap.position.set(0.42, 1.24, -0.58);
    addOutlineMesh(cap, outlineMat);
    corner.add(cap);

    // Mini park bench
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.28), benchMat);
    seat.position.set(0.06, 0.22, 0.22);
    seat.castShadow = true;
    addOutlineMesh(seat, outlineMat);
    corner.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.22, 0.07), benchMat);
    back.position.set(0.06, 0.36, 0.1);
    addOutlineMesh(back, outlineMat);
    corner.add(back);

    return corner;
  };

  group.add(buildMiniParkCorner(-6.1, 6.1, Math.PI * 0.25));
  group.add(buildMiniParkCorner(6.1, -6.1, -Math.PI * 0.75));

  // 3. Outer Artist Tabletop Diorama Props (safely outside board perimeter ±14.8)
  // 3a. Giant Wooden Doodle Pencil along right desk edge
  const pencil = new THREE.Group();
  const pBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 9.2, 6),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow }),
  );
  pBody.rotation.x = Math.PI / 2;
  pBody.castShadow = true;
  addOutlineMesh(pBody, outlineMat);
  const pWood = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 1.1, 6),
    createDoodleToonMaterial({ color: '#F2CFA0' }),
  );
  pWood.rotation.x = -Math.PI / 2;
  pWood.position.z = -5.15;
  addOutlineMesh(pWood, outlineMat);
  const pTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.1, 0.38, 6),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.ink }),
  );
  pTip.rotation.x = -Math.PI / 2;
  pTip.position.z = -5.55;
  const pFerrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.65, 10),
    createDoodleToonMaterial({ color: '#C8CEDB' }),
  );
  pFerrule.rotation.x = Math.PI / 2;
  pFerrule.position.z = 4.92;
  addOutlineMesh(pFerrule, outlineMat);
  const pEraser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.68, 10),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.pink }),
  );
  pEraser.rotation.x = Math.PI / 2;
  pEraser.position.z = 5.56;
  addOutlineMesh(pEraser, outlineMat);
  pencil.add(pBody, pWood, pTip, pFerrule, pEraser);
  pencil.position.set(15.6, -0.1, 1.2);
  pencil.rotation.y = 0.09;
  group.add(pencil);

  // 3b. Cozy Ceramic Coffee Mug on top-right desk corner
  const mug = new THREE.Group();
  const mugMat = createDoodleToonMaterial({ color: '#FFFDF7' });
  const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.05, 1.95, 20), mugMat);
  mugBody.position.y = 0.98;
  mugBody.castShadow = true;
  addOutlineMesh(mugBody, outlineMat);
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.16, 8, 16, Math.PI), mugMat);
  mugHandle.position.set(1.1, 1.0, 0);
  mugHandle.rotation.z = -Math.PI / 2;
  addOutlineMesh(mugHandle, outlineMat);
  const coffeeTop = new THREE.Mesh(
    new THREE.CircleGeometry(0.98, 20),
    createDoodleToonMaterial({ color: '#7A4B2A' }),
  );
  coffeeTop.rotation.x = -Math.PI / 2;
  coffeeTop.position.y = 1.88;
  const latteFoam = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 16),
    createDoodleToonMaterial({ color: '#F6E7D1' }),
  );
  latteFoam.rotation.x = -Math.PI / 2;
  latteFoam.position.set(0, 1.89, 0);
  const mugStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(1.17, 1.15, 0.34, 20),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.mint }),
  );
  mugStripe.position.y = 0.95;
  mug.add(mugBody, mugHandle, coffeeTop, latteFoam, mugStripe);
  mug.position.set(16.6, -0.39, -11.4);
  mug.rotation.y = -0.55;
  group.add(mug);

  // 3c. Mini Potted Succulent Plant on bottom-right desk corner
  const potGroup = new THREE.Group();
  const clayPot = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 0.78, 1.35, 14),
    createDoodleToonMaterial({ color: '#E07A5F' }),
  );
  clayPot.position.y = 0.68;
  clayPot.castShadow = true;
  addOutlineMesh(clayPot, outlineMat);
  potGroup.add(clayPot);
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.1, 12),
    createDoodleToonMaterial({ color: '#5A3E2B' }),
  );
  soil.position.y = 1.32;
  potGroup.add(soil);
  for (let l = 0; l < 6; l++) {
    const a = (l / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 8), l % 2 === 0 ? leafDarkMat : leafLightMat);
    petal.scale.set(0.7, 0.45, 1.45);
    petal.position.set(Math.cos(a) * 0.48, 1.55, Math.sin(a) * 0.48);
    petal.rotation.y = -a + Math.PI / 2;
    petal.rotation.x = -0.35;
    addOutlineMesh(petal, outlineMat);
    potGroup.add(petal);
  }
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), leafLightMat);
  bud.position.y = 1.72;
  addOutlineMesh(bud, outlineMat);
  potGroup.add(bud);
  potGroup.position.set(16.5, -0.39, 11.4);
  group.add(potGroup);

  // 3d. Monopoly Banknote Stack & Golden Coins on top-left desk
  const bankGroup = new THREE.Group();
  const billColors = ['#B8F2CE', '#FFE394', '#FFC4D6'];
  billColors.forEach((col, i) => {
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.34, 1.45),
      createDoodleToonMaterial({ color: col }),
    );
    stack.position.set(i * 0.24, 0.17 + i * 0.35, -i * 0.18);
    stack.rotation.y = (i - 1) * 0.14;
    stack.castShadow = true;
    addOutlineMesh(stack, outlineMat);
    bankGroup.add(stack);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.36, 1.48),
      createDoodleToonMaterial({ color: '#FFFDF7' }),
    );
    band.position.copy(stack.position);
    band.rotation.copy(stack.rotation);
    bankGroup.add(band);
  });
  const coinMatDesk = createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow });
  for (let c = 0; c < 4; c++) {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14), coinMatDesk);
    coin.position.set(2.15, 0.08 + c * 0.15, 0.75);
    coin.castShadow = true;
    addOutlineMesh(coin, outlineMat);
    bankGroup.add(coin);
  }
  bankGroup.position.set(-16.6, -0.39, -8.5);
  bankGroup.rotation.y = 0.25;
  group.add(bankGroup);

  // 3e. Classic Two-Tone Doodle Eraser on bottom-left desk
  const eraserGroup = new THREE.Group();
  const erPink = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.55, 1.1),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.pink }),
  );
  erPink.position.set(-0.35, 0.28, 0);
  erPink.castShadow = true;
  addOutlineMesh(erPink, outlineMat);
  const erBlue = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.55, 1.1),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.blue }),
  );
  erBlue.position.set(0.92, 0.28, 0);
  erBlue.castShadow = true;
  addOutlineMesh(erBlue, outlineMat);
  eraserGroup.add(erPink, erBlue);
  eraserGroup.position.set(-16.2, -0.39, 9.4);
  eraserGroup.rotation.y = -0.38;
  classicPropsGroup.add(pencil, mug, potGroup, bankGroup, eraserGroup);
  group.add(classicPropsGroup);

  return { group, clouds, chestTopMat, chanceTopMat, classicPropsGroup };
}

export function buildBoardVisuals(
  outlineCtrl: DoodleOutlineController,
  initialTheme: BoardThemeId = 'zama',
): BoardVisuals {
  const group = new THREE.Group();

  const classicDeskTex = createDeskSurfaceTexture();
  const zamaDeskTex = createZamaDeskSurfaceTexture();
  const classicTableTex = createPaperTableTexture();
  const zamaTableTex = createZamaVaultTableTexture();
  const classicChestTex = createCardDeckTopTexture('chest');
  const classicChanceTex = createCardDeckTopTexture('chance');
  const zamaChestTex = createZamaCardDeckTopTexture('chest');
  const zamaChanceTex = createZamaCardDeckTopTexture('chance');

  // 1a. Tabletop desk surface (switches between Oak Wood and Zama Obsidian Lattice)
  const deskGeo = new THREE.PlaneGeometry(82, 68);
  deskGeo.rotateX(-Math.PI / 2);
  const deskMat = new THREE.MeshStandardMaterial({
    map: classicDeskTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const deskMesh = new THREE.Mesh(deskGeo, deskMat);
  deskMesh.position.y = -0.39;
  deskMesh.receiveShadow = true;
  group.add(deskMesh);

  // 1b. Deluxe beveled board base frame with satin brass corner clasps
  const coverGeo = createRoundedSlabGeometry(25.8, 0.22, 25.8, 0.72, 0.075, 0.065);
  const coverMat = new THREE.MeshStandardMaterial({
    color: '#233830',
    roughness: 0.56,
    metalness: 0.1,
  });
  const coverMesh = new THREE.Mesh(coverGeo, coverMat);
  coverMesh.position.y = -0.34;
  coverMesh.castShadow = true;
  coverMesh.receiveShadow = true;
  addOutlineMesh(coverMesh, outlineCtrl.material);
  group.add(coverMesh);

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#E6C15A',
    roughness: 0.34,
    metalness: 0.52,
  });
  for (const [bx, bz] of [
    [-12.6, -12.6],
    [12.6, -12.6],
    [-12.6, 12.6],
    [12.6, 12.6],
  ]) {
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.92), brassMat);
    clasp.position.set(bx, -0.2, bz);
    addOutlineMesh(clasp, outlineCtrl.material);
    group.add(clasp);
  }

  // 1c. Cardstock / Zama Cipher Vault Center Court
  const paperGeo = new THREE.PlaneGeometry(24.4, 24.4);
  paperGeo.rotateX(-Math.PI / 2);
  const tableMat = new THREE.MeshStandardMaterial({
    map: classicTableTex,
    roughness: 0.85,
    metalness: 0.08,
  });
  const tableMesh = new THREE.Mesh(paperGeo, tableMat);
  tableMesh.position.y = 0.012;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);

  // 1d. Instanced metallic spiral wire rings along left notebook spine (2 draw calls)
  const spiralCount = 22;
  const spiralGeo = new THREE.TorusGeometry(0.32, 0.065, 6, 12);
  const spiralMat = createDoodleToonMaterial({ color: '#C8CEDB' });
  const spiralMesh = new THREE.InstancedMesh(spiralGeo, spiralMat, spiralCount);
  const spiralOutline = new THREE.InstancedMesh(spiralGeo, outlineCtrl.instancedMaterial, spiralCount);
  const spiralDummy = new THREE.Object3D();
  for (let s = 0; s < spiralCount; s++) {
    spiralDummy.position.set(-12.82, 0.04, -10.5 + s * 1.0);
    spiralDummy.rotation.set(0, Math.PI / 2, 0.14);
    spiralDummy.updateMatrix();
    spiralMesh.setMatrixAt(s, spiralDummy.matrix);
    spiralOutline.setMatrixAt(s, spiralDummy.matrix);
  }
  spiralMesh.instanceMatrix.needsUpdate = true;
  spiralOutline.instanceMatrix.needsUpdate = true;
  group.add(spiralMesh, spiralOutline);

  // 2. Instanced 40 Classic Monopoly Perimeter Slabs (11 x 11 perimeter)
  const slabHeight = 0.34;
  const slabGeo = createRoundedSlabGeometry(1.0, slabHeight, 1.0, 0.08, 0.022, 0.05);
  applyVertexWobble(slabGeo, 7, 0.008);
  const slabMat = createDoodleToonMaterial({ color: '#FFFFFF', unique: true });
  const instancedSlabs = new THREE.InstancedMesh(slabGeo, slabMat, 40);
  instancedSlabs.castShadow = true;
  instancedSlabs.receiveShadow = true;

  const instancedOutlines = new THREE.InstancedMesh(
    slabGeo,
    outlineCtrl.instancedMaterial,
    40,
  );

  // 3. Instanced 40 Tile Top Caps with custom ShaderMaterial atlas (Classic + Zama Cipher Vault)
  const classicAtlasTex = createTileAtlasTexture();
  const zamaAtlasTex = createZamaTileAtlasTexture();
  const topGeo = new THREE.PlaneGeometry(1.0, 1.0);
  topGeo.rotateX(-Math.PI / 2);
  const cellOffsets = new Float32Array(40 * 2);

  for (let i = 0; i < 40; i++) {
    const col = i % 11;
    const row = Math.floor(i / 11);
    cellOffsets[i * 2] = col / 11;
    cellOffsets[i * 2 + 1] = (10 - row) / 11;
  }
  topGeo.setAttribute('aCellOffset', new THREE.InstancedBufferAttribute(cellOffsets, 2));

  const topMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uAtlas: { value: classicAtlasTex },
    },
    vertexShader: `
      attribute vec2 aCellOffset;
      varying vec2 vAtlasUv;
      void main() {
        vAtlasUv = uv * (1.0 / 11.0) + aCellOffset;
        vec4 worldPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      varying vec2 vAtlasUv;
      void main() {
        vec4 c = texture2D(uAtlas, vAtlasUv);
        if (c.a < 0.05) discard;
        gl_FragColor = c;
      }
    `,
  });

  const instancedTops = new THREE.InstancedMesh(topGeo, topMat, 40);

  const tileTopY: number[] = new Array(41).fill(0.45);
  const tileBaseScaleY: number[] = new Array(41).fill(1);
  const tileBoingY: number[] = new Array(41).fill(0);
  const tileBoingScaleXZ: number[] = new Array(41).fill(1);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const writeTileMatrix = (tileId: number) => {
    const idx = tileId - 1;
    const coord = getTileGridCoord(tileId);
    const scaleY = tileBaseScaleY[tileId];
    const boingY = tileBoingY[tileId];
    const sxz = tileBoingScaleXZ[tileId];
    const wSlab = coord.isCorner ? MONOPOLY_CORNER_SIZE : MONOPOLY_EDGE_WIDTH;
    const dSlab = coord.isCorner ? MONOPOLY_CORNER_SIZE : MONOPOLY_EDGE_DEPTH;

    dummy.position.set(coord.x, 0.05 + boingY, coord.z);
    dummy.scale.set(wSlab * sxz, scaleY, dSlab * sxz);
    dummy.rotation.set(0, coord.angleY, 0);
    dummy.updateMatrix();
    instancedSlabs.setMatrixAt(idx, dummy.matrix);
    instancedOutlines.setMatrixAt(idx, dummy.matrix);

    const topY = 0.05 + (slabHeight + 0.055) * scaleY + boingY + 0.005;
    tileTopY[tileId] = topY;
    const wTop = 1.84;
    const dTop = 1.84;
    dummy.position.set(coord.x, topY, coord.z);
    dummy.scale.set(wTop * sxz, 1, dTop * sxz);
    dummy.rotation.set(0, coord.angleY, 0);
    dummy.updateMatrix();
    instancedTops.setMatrixAt(idx, dummy.matrix);
  };

  const milestoneTiles = new Set<number>([
    START_TILE,
    JAIL_TILE,
    FREE_PARKING_TILE,
    GO_TO_JAIL_TILE,
    ...CHALLENGE_TILES,
  ]);

  for (let tileId = 1; tileId <= 40; tileId++) {
    const heightScale = tileId === START_TILE || tileId === JAIL_TILE || tileId === FREE_PARKING_TILE || tileId === GO_TO_JAIL_TILE
      ? 1.12
      : milestoneTiles.has(tileId)
        ? 1.04
        : 0.96;
    tileBaseScaleY[tileId] = heightScale;

    if (tileId === START_TILE) {
      tmpColor.set('#C8F3DC');
    } else if (tileId === JAIL_TILE) {
      tmpColor.set('#FFE4CE');
    } else if (tileId === FREE_PARKING_TILE) {
      tmpColor.set('#FFF0B3');
    } else if (tileId === GO_TO_JAIL_TILE) {
      tmpColor.set('#FFD4DE');
    } else {
      const tile = TILES[tileId - 1];
      tmpColor.set(tile?.kind === 'challenge' ? '#F6F0FF' : '#FFFDF7');
    }
    instancedSlabs.setColorAt(tileId - 1, tmpColor);
    writeTileMatrix(tileId);
  }
  instancedSlabs.instanceMatrix.needsUpdate = true;
  if (instancedSlabs.instanceColor) instancedSlabs.instanceColor.needsUpdate = true;
  instancedOutlines.instanceMatrix.needsUpdate = true;
  instancedTops.instanceMatrix.needsUpdate = true;

  group.add(instancedSlabs, instancedOutlines, instancedTops);

  // 4. Center Court card decks, mini park corners, tabletop diorama props & 3D Zama Cipher Core
  const props = buildZoneProps(outlineCtrl);
  group.add(props.group);
  const zamaCore = buildZamaCipherCore();
  group.add(zamaCore.group);

  let currentTheme: BoardThemeId = initialTheme;
  let corePulseStrength = 0;
  let corePulseColor = new THREE.Color(ZAMA_PALETTE.zamaGold);

  const applyBoardTheme = (theme: BoardThemeId) => {
    currentTheme = theme;
    const isZama = theme === 'zama';

    deskMat.map = isZama ? zamaDeskTex : classicDeskTex;
    deskMat.roughness = isZama ? 0.55 : 0.72;
    deskMat.metalness = isZama ? 0.25 : 0.04;
    deskMat.needsUpdate = true;

    coverMat.color.set(isZama ? ZAMA_PALETTE.frameAlloy : '#233830');
    coverMat.roughness = isZama ? 0.35 : 0.56;
    coverMat.metalness = isZama ? 0.55 : 0.1;

    tableMat.map = isZama ? zamaTableTex : classicTableTex;
    tableMat.roughness = isZama ? 0.45 : 0.9;
    tableMat.metalness = isZama ? 0.22 : 0.02;
    tableMat.needsUpdate = true;

    topMat.uniforms.uAtlas.value = isZama ? zamaAtlasTex : classicAtlasTex;
    topMat.needsUpdate = true;

    props.chestTopMat.map = isZama ? zamaChestTex : classicChestTex;
    props.chestTopMat.needsUpdate = true;
    props.chanceTopMat.map = isZama ? zamaChanceTex : classicChanceTex;
    props.chanceTopMat.needsUpdate = true;
    props.classicPropsGroup.visible = !isZama;

    spiralMesh.visible = !isZama;
    spiralOutline.visible = !isZama;
    zamaCore.group.visible = isZama;

    for (let tileId = 1; tileId <= 40; tileId++) {
      if (isZama) {
        if (tileId === START_TILE) tmpColor.set(ZAMA_PALETTE.slabStart);
        else if (tileId === JAIL_TILE) tmpColor.set(ZAMA_PALETTE.slabJail);
        else if (tileId === FREE_PARKING_TILE) tmpColor.set(ZAMA_PALETTE.slabParking);
        else if (tileId === GO_TO_JAIL_TILE) tmpColor.set(ZAMA_PALETTE.slabGotoJail);
        else {
          const tile = TILES[tileId - 1];
          tmpColor.set(tile?.kind === 'challenge' ? ZAMA_PALETTE.slabChallenge : ZAMA_PALETTE.slabDefault);
        }
      } else {
        if (tileId === START_TILE) tmpColor.set('#C8F3DC');
        else if (tileId === JAIL_TILE) tmpColor.set('#FFE4CE');
        else if (tileId === FREE_PARKING_TILE) tmpColor.set('#FFF0B3');
        else if (tileId === GO_TO_JAIL_TILE) tmpColor.set('#FFD4DE');
        else {
          const tile = TILES[tileId - 1];
          tmpColor.set(tile?.kind === 'challenge' ? '#F6F0FF' : '#FFFDF7');
        }
      }
      instancedSlabs.setColorAt(tileId - 1, tmpColor);
    }
    if (instancedSlabs.instanceColor) instancedSlabs.instanceColor.needsUpdate = true;
  };
  applyBoardTheme(initialTheme);

  // 5. Active Tile Beacon Ring + Pre-Pooled Landing Preview Rings
  const beaconGeo = new THREE.RingGeometry(0.56, 0.74, 24);
  beaconGeo.rotateX(-Math.PI / 2);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: DOODLE_PALETTE.yellow,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
  beaconRing.visible = false;
  group.add(beaconRing);
  let activeBeaconTileId: number | null = 1;

  const selectedGeo = new THREE.RingGeometry(0.66, 0.84, 24);
  selectedGeo.rotateX(-Math.PI / 2);
  const selectedMat = new THREE.MeshBasicMaterial({
    color: DOODLE_PALETTE.blue,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const selectedRing = new THREE.Mesh(selectedGeo, selectedMat);
  selectedRing.visible = false;
  group.add(selectedRing);

  // Hover click-target: tactile 3D glowing rounded-square frame + raised corner brackets tinted to active player color
  const hoverTarget = new THREE.Group();
  const hoverGeo = new THREE.PlaneGeometry(1.86, 1.86);
  hoverGeo.rotateX(-Math.PI / 2);
  const hoverMat = new THREE.MeshBasicMaterial({
    map: createHoverTargetTexture(),
    color: DOODLE_PALETTE.yellow,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    toneMapped: false,
  });
  const hoverPlane = new THREE.Mesh(hoverGeo, hoverMat);
  hoverPlane.renderOrder = 4;
  hoverTarget.add(hoverPlane);

  const hoverFrameMat = new THREE.MeshBasicMaterial({
    color: DOODLE_PALETTE.yellow,
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
  });
  const cornerBarLen = 0.44;
  const cornerBarThick = 0.075;
  const cornerBarHeight = 0.09;
  const cornerOffset = 0.94;
  const barHGeo = new THREE.BoxGeometry(cornerBarLen, cornerBarHeight, cornerBarThick);
  const barVGeo = new THREE.BoxGeometry(cornerBarThick, cornerBarHeight, cornerBarLen);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const hBar = new THREE.Mesh(barHGeo, hoverFrameMat);
      hBar.position.set(sx * (cornerOffset - cornerBarLen / 2), cornerBarHeight / 2, sz * cornerOffset);
      hoverTarget.add(hBar);
      const vBar = new THREE.Mesh(barVGeo, hoverFrameMat);
      vBar.position.set(sx * cornerOffset, cornerBarHeight / 2, sz * (cornerOffset - cornerBarLen / 2));
      hoverTarget.add(vBar);
    }
  }
  hoverTarget.visible = false;
  group.add(hoverTarget);
  let hoverTileId: number | null = null;
  let hoverBaseY = 0.48;

  // Pooled 6 landing-preview halos (used pre-roll & for Golden Dice targets)
  const previewGeo = new THREE.RingGeometry(0.58, 0.79, 24);
  previewGeo.rotateX(-Math.PI / 2);
  const previewKindColorsDefault: Record<TilePreviewMarker['kind'], string> = {
    normal: DOODLE_PALETTE.yellow,
    ladder: DOODLE_PALETTE.mint,
    snake: DOODLE_PALETTE.pink,
    boss: DOODLE_PALETTE.orange,
    bounced: DOODLE_PALETTE.coral,
    special: DOODLE_PALETTE.purple,
  };
  const previewKindColorsCb: Record<TilePreviewMarker['kind'], string> = {
    normal: '#E69F00',
    ladder: '#009E73',
    snake: '#D55E00',
    boss: '#CC79A7',
    bounced: '#0072B2',
    special: '#56B4E9',
  };
  let colorblindMode = false;
  let latestPreviews: TilePreviewMarker[] = [];
  const getPreviewColor = (kind: TilePreviewMarker['kind']): string =>
    (colorblindMode ? previewKindColorsCb : previewKindColorsDefault)[kind];
  const previewRings = Array.from({ length: 6 }, () => {
    const mat = new THREE.MeshBasicMaterial({
      color: DOODLE_PALETTE.yellow,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(previewGeo, mat);
    ring.visible = false;
    group.add(ring);
    return ring;
  });

  // Tile 1 Start Flagpole landmark on outer bottom-right corner
  const c1 = getTileGridCoord(1);
  const flagGroup = new THREE.Group();
  const flagPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.35, 6),
    createDoodleToonMaterial({ color: '#FFFFFF' }),
  );
  flagPole.position.y = 0.68;
  addOutlineMesh(flagPole, outlineCtrl.material);
  const flagPennant = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.6, 3),
    createDoodleToonMaterial({ color: DOODLE_PALETTE.mint }),
  );
  flagPennant.rotation.z = Math.PI / 2;
  flagPennant.position.set(-0.28, 1.15, 0);
  addOutlineMesh(flagPennant, outlineCtrl.material);
  flagGroup.add(flagPole, flagPennant);
  flagGroup.position.set(c1.x + 0.88, (tileTopY[1] ?? 0.45) - 0.05, c1.z + 0.88);
  group.add(flagGroup);

  // Miniature 3D landmarks on Electric Company (#13), Water Works (#29) & 4 Stations (#6, #16, #25, #35)
  // Placed neatly on the outer board rim beside each tile so pawns never collide!
  const landmarkGroup = new THREE.Group();
  const pylonSteelMat = createDoodleToonMaterial({ color: '#8694A6' });
  const bulbGlowMat = new THREE.MeshBasicMaterial({ color: '#FFE066', toneMapped: false });
  const waterTankMat = createDoodleToonMaterial({ color: '#7CC6FE' });
  const railLampMat = createDoodleToonMaterial({ color: '#394053' });
  const railSignalMat = new THREE.MeshBasicMaterial({ color: '#5EE2AD', toneMapped: false });

  // Electric Company (#13 — left edge) glowing mini power pylon
  const cElec = getTileGridCoord(13);
  const elecPylon = new THREE.Group();
  const elecMast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.92, 4), pylonSteelMat);
  elecMast.position.y = 0.46;
  addOutlineMesh(elecMast, outlineCtrl.material);
  const elecCross = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.06), pylonSteelMat);
  elecCross.position.y = 0.72;
  addOutlineMesh(elecCross, outlineCtrl.material);
  const elecBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), bulbGlowMat);
  elecBulb.position.y = 1.04;
  addOutlineMesh(elecBulb, outlineCtrl.material);
  elecPylon.add(elecMast, elecCross, elecBulb);
  elecPylon.position.set(cElec.x - 1.15, (tileTopY[13] ?? 0.45) - 0.12, cElec.z);
  landmarkGroup.add(elecPylon);

  // Water Works (#29 — top edge) cute 3D water tower on stilts
  const cWater = getTileGridCoord(29);
  const waterTower = new THREE.Group();
  for (const [lx, lz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.56, 6), pylonSteelMat);
    leg.position.set(lx, 0.28, lz);
    waterTower.add(leg);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12), waterTankMat);
  tank.position.y = 0.72;
  tank.castShadow = true;
  addOutlineMesh(tank, outlineCtrl.material);
  const tankRoof = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.18, 12), pylonSteelMat);
  tankRoof.position.y = 0.99;
  addOutlineMesh(tankRoof, outlineCtrl.material);
  waterTower.add(tank, tankRoof);
  waterTower.position.set(cWater.x, (tileTopY[29] ?? 0.45) - 0.12, cWater.z - 1.15);
  landmarkGroup.add(waterTower);

  // 4 Stations (#6 bottom, #16 left, #25 top, #35 right): cute vintage railway semaphore lamp posts
  const stationOuterOffsets: Record<number, [number, number]> = {
    6: [0, 1.12],
    16: [-1.12, 0],
    25: [0, -1.12],
    35: [1.12, 0],
  };
  for (const [tidStr, [ox, oz]] of Object.entries(stationOuterOffsets)) {
    const tid = Number(tidStr);
    const cs = getTileGridCoord(tid);
    const sig = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.74, 6), railLampMat);
    post.position.y = 0.37;
    addOutlineMesh(post, outlineCtrl.material);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.04), createDoodleToonMaterial({ color: DOODLE_PALETTE.coral }));
    arm.position.set(0.14, 0.64, 0);
    arm.rotation.z = 0.24;
    addOutlineMesh(arm, outlineCtrl.material);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), railSignalMat);
    lamp.position.set(0, 0.78, 0);
    sig.add(post, arm, lamp);
    sig.position.set(cs.x + ox, (tileTopY[tid] ?? 0.45) - 0.12, cs.z + oz);
    sig.rotation.y = cs.angleY;
    landmarkGroup.add(sig);
  }
  group.add(landmarkGroup);

  // Ambient floating warm golden sparkle motes drifting softly over the tabletop (1 draw call!)
  const moteCount = 24;
  const moteGeo = new THREE.OctahedronGeometry(0.09, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: '#FFE58F',
    transparent: true,
    opacity: 0.72,
    toneMapped: false,
  });
  const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  const moteSeeds = Array.from({ length: moteCount }, (_, i) => ({
    x: Math.cos(i * 2.39996) * (4.5 + (i % 6) * 2.1),
    z: Math.sin(i * 2.39996) * (4.5 + ((i + 3) % 6) * 2.1),
    baseY: 1.4 + (i % 5) * 0.72,
    speed: 0.55 + (i % 4) * 0.22,
    phase: i * 1.17,
  }));
  const moteDummy = new THREE.Object3D();
  group.add(moteMesh);

  return {
    group,
    tileTopY,
    setTileBoing: (tileId: number, offsetY: number, scaleXZ = 1) => {
      if (tileId < 1 || tileId > 40) return;
      tileBoingY[tileId] = offsetY;
      tileBoingScaleXZ[tileId] = scaleXZ;
      writeTileMatrix(tileId);
      instancedSlabs.instanceMatrix.needsUpdate = true;
      instancedOutlines.instanceMatrix.needsUpdate = true;
      instancedTops.instanceMatrix.needsUpdate = true;
    },
    setActiveTile: (tileId: number | null) => {
      activeBeaconTileId = tileId;
      if (tileId === null || tileId < 1 || tileId > 40) {
        beaconRing.visible = false;
      } else {
        const coord = getTileGridCoord(tileId);
        beaconRing.visible = true;
        beaconRing.userData.ringBase = coord.isCorner ? 1.0 : 0.64;
        beaconRing.position.set(coord.x, (tileTopY[tileId] ?? 0.45) + 0.03, coord.z);
      }
    },
    setSelectedTile: (tileId: number | null) => {
      if (tileId === null || tileId < 1 || tileId > 40) {
        selectedRing.visible = false;
      } else {
        const coord = getTileGridCoord(tileId);
        selectedRing.visible = true;
        const s = coord.isCorner ? 1.02 : 0.68;
        selectedRing.scale.set(s, s, 1);
        selectedRing.position.set(coord.x, (tileTopY[tileId] ?? 0.45) + 0.034, coord.z);
      }
    },
    setHoverTile: (tileId: number | null, colorHex?: string) => {
      if (tileId === null || tileId < 1 || tileId > 40) {
        hoverTileId = null;
        hoverTarget.visible = false;
        return;
      }
      hoverTileId = tileId;
      const coord = getTileGridCoord(tileId);
      hoverBaseY = (tileTopY[tileId] ?? 0.45) + 0.04;
      hoverTarget.visible = true;
      hoverTarget.position.set(coord.x, hoverBaseY, coord.z);
      hoverTarget.rotation.y = coord.angleY;
      const col = colorHex ?? DOODLE_PALETTE.yellow;
      hoverMat.color.set(col);
      hoverFrameMat.color.set(col);
    },
    pickTileAtRay: (raycaster: THREE.Raycaster): number | null => {
      const hits = raycaster.intersectObject(instancedSlabs, false);
      if (hits.length === 0 || hits[0].instanceId === undefined) return null;
      const tileId = hits[0].instanceId + 1;
      return tileId >= 1 && tileId <= 40 ? tileId : null;
    },
    setPreviewTiles: (previews: TilePreviewMarker[]) => {
      latestPreviews = previews;
      for (let i = 0; i < previewRings.length; i++) {
        const ring = previewRings[i];
        const marker = previews[i];
        if (!marker || marker.tileId < 1 || marker.tileId > 40) {
          ring.visible = false;
          ring.userData.kind = undefined;
          continue;
        }
        const coord = getTileGridCoord(marker.tileId);
        ring.visible = true;
        ring.userData.kind = marker.kind;
        ring.userData.ringBase = coord.isCorner ? 1.02 : 0.64;
        ring.position.set(coord.x, (tileTopY[marker.tileId] ?? 0.45) + 0.036, coord.z);
        (ring.material as THREE.MeshBasicMaterial).color.set(getPreviewColor(marker.kind));
      }
    },
    setColorblindMode: (enabled: boolean) => {
      colorblindMode = enabled;
      for (let i = 0; i < previewRings.length; i++) {
        const ring = previewRings[i];
        const marker = latestPreviews[i];
        if (!ring.visible || !marker) continue;
        (ring.material as THREE.MeshBasicMaterial).color.set(getPreviewColor(marker.kind));
      }
    },
    setTheme: (theme: BoardThemeId) => {
      applyBoardTheme(theme);
    },
    pulseCipherCore: (colorHex = ZAMA_PALETTE.zamaGold) => {
      corePulseStrength = 1.0;
      corePulseColor.set(colorHex);
    },
    updateIdle: (elapsedSec: number, reducedMotion: boolean) => {
      const amp = reducedMotion ? 0.15 : 1;
      if (currentTheme === 'zama' && zamaCore.group.visible) {
        corePulseStrength = Math.max(0, corePulseStrength - 0.025);
        const speedBoost = 1 + corePulseStrength * 2.8;
        zamaCore.crystal.rotation.y = elapsedSec * 0.9 * speedBoost * amp;
        zamaCore.crystal.rotation.x = Math.sin(elapsedSec * 0.7) * 0.22 * amp;
        zamaCore.crystal.position.y = 1.55 + Math.sin(elapsedSec * 2.1) * 0.14 * amp;
        zamaCore.crystal.scale.setScalar(1 + corePulseStrength * 0.24);
        zamaCore.crystalMat.emissive.copy(corePulseStrength > 0.1 ? corePulseColor : new THREE.Color(ZAMA_PALETTE.zamaGold));
        zamaCore.crystalMat.emissiveIntensity = 0.45 + corePulseStrength * 1.15;

        zamaCore.outerRing.rotation.x = Math.PI / 3 + elapsedSec * 0.65 * speedBoost * amp;
        zamaCore.outerRing.rotation.y = elapsedSec * 0.85 * speedBoost * amp;
        zamaCore.outerRing.position.y = zamaCore.crystal.position.y;
        zamaCore.outerRingMat.emissiveIntensity = 0.6 + corePulseStrength * 0.9;

        zamaCore.innerRing.rotation.y = -elapsedSec * 1.15 * speedBoost * amp;
        zamaCore.innerRing.rotation.z = elapsedSec * 0.55 * amp;
        zamaCore.innerRing.position.y = zamaCore.crystal.position.y;

        const discMat = zamaCore.beaconLight.material as THREE.MeshBasicMaterial;
        discMat.opacity = 0.22 + Math.sin(elapsedSec * 3.0) * 0.07 + corePulseStrength * 0.42;
      }
      if (hoverTileId !== null && hoverTarget.visible) {
        const wave = Math.sin(elapsedSec * 6.4);
        const pulse = 1 + wave * 0.04 * amp;
        hoverTarget.scale.set(pulse, 1, pulse);
        hoverTarget.position.y = hoverBaseY + Math.max(0, wave) * 0.045 * amp;
        hoverMat.opacity = 0.8 + wave * 0.16 * amp;
        hoverFrameMat.opacity = 0.85 + wave * 0.13 * amp;
      }
      if (activeBeaconTileId !== null && beaconRing.visible) {
        const base = (beaconRing.userData.ringBase as number | undefined) ?? 0.64;
        const pulse = base * (1 + Math.sin(elapsedSec * 5.2) * 0.1 * amp);
        beaconRing.scale.set(pulse, pulse, 1);
        beaconRing.rotation.z = elapsedSec * 0.9 * amp;
      }
      for (let i = 0; i < previewRings.length; i++) {
        const ring = previewRings[i];
        if (!ring.visible) continue;
        const kind = ring.userData.kind as TilePreviewMarker['kind'] | undefined;
        const speed = colorblindMode && kind === 'snake' ? 7.8 : 4.4;
        const ringBase = (ring.userData.ringBase as number | undefined) ?? 0.64;
        const cbFactor = colorblindMode && kind === 'ladder' ? 1.07 : 1;
        const pulse = ringBase * (cbFactor + Math.sin(elapsedSec * speed + i * 0.7) * 0.08 * amp);
        ring.scale.set(pulse, pulse, 1);
      }
      flagGroup.rotation.y = Math.sin(elapsedSec * 2.2) * 0.18 * amp;
      elecBulb.rotation.y = elapsedSec * 2.4 * amp;
      elecBulb.scale.setScalar(1 + Math.sin(elapsedSec * 5.2) * 0.14 * amp);
      for (let m = 0; m < moteCount; m++) {
        const ms = moteSeeds[m];
        const bob = Math.sin(elapsedSec * ms.speed + ms.phase);
        const s = (0.55 + (bob * 0.5 + 0.5) * 0.55) * (reducedMotion ? 0.5 : 1);
        moteDummy.position.set(
          ms.x + Math.cos(elapsedSec * 0.35 + ms.phase) * 0.45 * amp,
          ms.baseY + bob * 0.35 * amp,
          ms.z + Math.sin(elapsedSec * 0.32 + ms.phase) * 0.45 * amp,
        );
        moteDummy.rotation.set(elapsedSec * 0.8 + ms.phase, elapsedSec * 1.1, 0);
        moteDummy.scale.setScalar(s);
        moteDummy.updateMatrix();
        moteMesh.setMatrixAt(m, moteDummy.matrix);
      }
      moteMesh.instanceMatrix.needsUpdate = true;
    },
    getTileWorldTop: (tileId: number) => {
      const coord = getTileGridCoord(tileId);
      return new THREE.Vector3(coord.x, tileTopY[tileId] ?? 0.45, coord.z);
    },
  };
}
