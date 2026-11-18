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
  formatMoneyShort,
  getPropertyAt,
  getTaxAt,
  getTileGridCoord,
  type Tile,
} from '@doodle-dash/shared';
import { DOODLE_PALETTE } from './palette.js';
import {
  addOutlineMesh,
  applyVertexWobble,
  createCardDeckTopTexture,
  createDeskSurfaceTexture,
  createDoodleToonMaterial,
  createPaperTableTexture,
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
  pickTileAtRay: (raycaster: THREE.Raycaster) => number | null;
  setPreviewTiles: (previews: TilePreviewMarker[]) => void;
  setColorblindMode: (enabled: boolean) => void;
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
      return 'Rp';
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

function createTileAtlasTexture(): THREE.CanvasTexture {
  const size = 2048;
  const cell = size / 10;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cornerTiles = new Set([START_TILE, JAIL_TILE, FREE_PARKING_TILE, GO_TO_JAIL_TILE]);
  // Edge top cap world dimensions: 0.74 x 1.44 -> draw unstretched in virtual card 204.8 x ~398.5
  const CARD_W = cell;
  const CARD_H = cell * (1.44 / 0.74);
  const SAFE_W = CARD_W - 32;

  for (let i = 0; i < 100; i++) {
    const tile = TILES[i];
    const col = i % 10;
    const row = Math.floor(i / 10);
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
        drawFittedText(ctx, '← MULAI', S / 2, S * 0.4, S - 36, 40, '"Gaegu", "Patrick Hand", sans-serif');
        ctx.fillStyle = '#D62839';
        drawFittedText(ctx, 'GAJI +2rb', S / 2, S * 0.72, S - 36, 25);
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
        drawFittedText(ctx, 'PENJARA', S * 0.55, S * 0.45, S * 0.48, 22);
        drawFittedText(ctx, 'CUMA LEWAT', S / 2, S * 0.85, S - 32, 21);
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
        drawFittedText(ctx, 'PARKIR BEBAS', S / 2, S * 0.8, S - 32, 23);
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
        drawFittedText(ctx, 'KE PENJARA!', S / 2, S * 0.66, S - 32, 24);
        ctx.fillStyle = '#C82333';
        drawFittedText(ctx, '→ SEL #26', S / 2, S * 0.83, S - 36, 20);
      }
      ctx.restore();
      continue;
    }

    // Rectangular Monopoly card tile scaled proportionally so circles & fonts are unstretched
    ctx.translate(x, y);
    ctx.scale(1, cell / CARD_H);

    // Classic outer ink frame around each deed slot
    ctx.strokeStyle = 'rgba(36, 34, 45, 0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(6, 6, CARD_W - 12, CARD_H - 12, 16);
    ctx.stroke();

    if (prop && tile.kind === 'street') {
      const group = prop.groupId ? PROPERTY_GROUPS[prop.groupId] : null;
      const bandColor = group?.hex ?? DOODLE_PALETTE.purple;
      ctx.fillStyle = bandColor;
      ctx.beginPath();
      ctx.roundRect(8, 8, CARD_W - 16, 76, [12, 12, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(8, 84);
      ctx.lineTo(CARD_W - 8, 84);
      ctx.stroke();

      const lines = wrapCardTitle(prop.name);
      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (lines.length === 1) {
        drawFittedText(ctx, lines[0], CARD_W / 2, 166, SAFE_W, 27);
      } else {
        drawFittedText(ctx, lines[0], CARD_W / 2, 146, SAFE_W, 25);
        drawFittedText(ctx, lines[1], CARD_W / 2, 182, SAFE_W, 25);
      }

      ctx.fillStyle = 'rgba(36, 34, 45, 0.48)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, 268, SAFE_W, 22);

      ctx.fillStyle = '#0D6E4E';
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 46, SAFE_W, 31, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (prop && (tile.kind === 'rail' || tile.kind === 'utility')) {
      const isRail = tile.kind === 'rail';
      ctx.fillStyle = isRail ? 'rgba(124, 198, 254, 0.34)' : 'rgba(255, 209, 102, 0.38)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 118, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 50px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText(isRail ? '⇥' : '⚡', CARD_W / 2, 120);

      const lines = wrapCardTitle(prop.name);
      if (lines.length === 1) {
        drawFittedText(ctx, lines[0], CARD_W / 2, 230, SAFE_W, 25);
      } else {
        drawFittedText(ctx, lines[0], CARD_W / 2, 214, SAFE_W, 24);
        drawFittedText(ctx, lines[1], CARD_W / 2, 248, SAFE_W, 24);
      }

      ctx.fillStyle = '#0D6E4E';
      drawFittedText(ctx, formatMoneyShort(prop.price), CARD_W / 2, CARD_H - 46, SAFE_W, 31, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (tile.kind === 'chance' || tile.kind === 'chest') {
      const isChance = tile.kind === 'chance';
      ctx.fillStyle = isChance ? 'rgba(255, 143, 177, 0.35)' : 'rgba(124, 198, 254, 0.35)';
      ctx.beginPath();
      ctx.roundRect(18, 36, CARD_W - 36, 168, 20);
      ctx.fill();
      ctx.strokeStyle = DOODLE_PALETTE.ink;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = isChance ? '#D6336C' : '#1D74B8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 84px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText(isChance ? '?' : '▣', CARD_W / 2, 122);

      ctx.fillStyle = DOODLE_PALETTE.ink;
      drawFittedText(ctx, isChance ? 'KESEMPATAN' : 'PETI KAS', CARD_W / 2, 264, SAFE_W, 24);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.5)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 46, SAFE_W, 22);
    } else if (tile.kind === 'tax') {
      ctx.fillStyle = 'rgba(230, 57, 70, 0.16)';
      ctx.beginPath();
      ctx.roundRect(16, 22, CARD_W - 32, CARD_H - 44, 16);
      ctx.fill();
      ctx.fillStyle = '#C82333';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 54px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText('Rp', CARD_W / 2, 118);
      ctx.fillStyle = DOODLE_PALETTE.ink;
      drawFittedText(ctx, 'PAJAK', CARD_W / 2, 206, SAFE_W, 26);
      ctx.fillStyle = '#C82333';
      drawFittedText(ctx, `-${formatMoneyShort(getTaxAt(tile.id) ?? 1000)}`, CARD_W / 2, CARD_H - 48, SAFE_W, 30, '"Gaegu", "Patrick Hand", sans-serif');
    } else if (tile.kind === 'challenge') {
      ctx.strokeStyle = '#7C5CFA';
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.roundRect(16, 20, CARD_W - 32, CARD_H - 40, 18);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#6741D9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 64px "Gaegu", "Patrick Hand", sans-serif';
      ctx.fillText(archetypeBadgeSymbol(tile), CARD_W / 2, 126);

      ctx.fillStyle = DOODLE_PALETTE.ink;
      drawFittedText(ctx, tile.mode === 'duel' ? 'DUEL 1v1!' : 'ARENA!', CARD_W / 2, 236, SAFE_W, 25);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.55)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 46, SAFE_W, 22);
    } else {
      ctx.fillStyle = 'rgba(110, 231, 183, 0.25)';
      ctx.beginPath();
      ctx.arc(CARD_W / 2, 126, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = DOODLE_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 46px "Gaegu", sans-serif';
      ctx.fillText('☕', CARD_W / 2, 128);
      drawFittedText(ctx, 'SANTAI', CARD_W / 2, 234, SAFE_W, 25);
      ctx.fillStyle = 'rgba(36, 34, 45, 0.5)';
      drawFittedText(ctx, `#${tile.id}`, CARD_W / 2, CARD_H - 46, SAFE_W, 22);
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

function buildZoneProps(outlineCtrl: DoodleOutlineController): {
  group: THREE.Group;
  clouds: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const clouds: THREE.Object3D[] = [];
  const outlineMat = outlineCtrl.material;

  const makeProp = (
    geo: THREE.BufferGeometry,
    color: string,
    seed: number,
    castShadow = false,
  ) => {
    applyVertexWobble(geo, seed, 0.016);
    const mesh = new THREE.Mesh(geo, createDoodleToonMaterial({ color }));
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    addOutlineMesh(mesh, outlineMat);
    return mesh;
  };

  // Minimal clean tabletop stationery framing the outer sketchbook edges
  const pencilGroup = new THREE.Group();
  const pencilBody = makeProp(new THREE.CylinderGeometry(0.32, 0.32, 7.6, 6), DOODLE_PALETTE.yellow, 91);
  pencilBody.rotation.z = Math.PI / 2;
  const pencilTipWood = makeProp(new THREE.ConeGeometry(0.32, 1.15, 6), '#F2C99A', 92);
  pencilTipWood.rotation.z = Math.PI / 2;
  pencilTipWood.position.x = -4.35;
  const pencilLead = makeProp(new THREE.ConeGeometry(0.11, 0.42, 6), DOODLE_PALETTE.ink, 93);
  pencilLead.rotation.z = Math.PI / 2;
  pencilLead.position.x = -4.78;
  const pencilFerrule = makeProp(new THREE.CylinderGeometry(0.33, 0.33, 0.55, 8), '#D6DCE5', 94);
  pencilFerrule.rotation.z = Math.PI / 2;
  pencilFerrule.position.x = 4.05;
  const pencilEraser = makeProp(new THREE.CylinderGeometry(0.31, 0.31, 0.65, 8), DOODLE_PALETTE.pink, 95);
  pencilEraser.rotation.z = Math.PI / 2;
  pencilEraser.position.x = 4.62;
  pencilGroup.add(pencilBody, pencilTipWood, pencilLead, pencilFerrule, pencilEraser);
  pencilGroup.position.set(5.4, -0.05, 13.8);
  pencilGroup.rotation.y = 0.24;
  group.add(pencilGroup);

  const eraserMesh = makeProp(new THREE.BoxGeometry(2.1, 0.55, 1.15), DOODLE_PALETTE.mint, 96);
  const eraserSleeve = makeProp(new THREE.BoxGeometry(1.1, 0.6, 1.2), DOODLE_PALETTE.paper, 97);
  eraserMesh.add(eraserSleeve);
  eraserMesh.position.set(-14.2, -0.08, 11.4);
  eraserMesh.rotation.y = -0.35;
  group.add(eraserMesh);

  const rulerMesh = makeProp(new THREE.BoxGeometry(1.15, 0.14, 11.4), '#E7C18E', 98);
  rulerMesh.position.set(14.5, -0.28, -1.2);
  rulerMesh.rotation.y = -0.08;
  group.add(rulerMesh);

  const markerGroup = new THREE.Group();
  const markerBarrel = makeProp(new THREE.CylinderGeometry(0.28, 0.28, 4.4, 8), '#FFFDF7', 99);
  markerBarrel.rotation.x = Math.PI / 2;
  const markerCap = makeProp(new THREE.CylinderGeometry(0.3, 0.3, 1.35, 8), DOODLE_PALETTE.blue, 100);
  markerCap.rotation.x = Math.PI / 2;
  markerCap.position.z = 2.6;
  markerGroup.add(markerBarrel, markerCap);
  markerGroup.position.set(-14.6, -0.08, -6.2);
  markerGroup.rotation.y = 0.22;
  group.add(markerGroup);

  // Center Court 3D Classic Card Deck Stacks with realistic printed artwork & brass tray
  const buildCardStack = (cx: number, cz: number, deck: 'chest' | 'chance') => {
    const stack = new THREE.Group();
    const trayGeo = createRoundedSlabGeometry(3.48, 0.09, 2.32, 0.12, 0.03, 0.03);
    const trayMat = new THREE.MeshStandardMaterial({ color: '#D4A84B', roughness: 0.36, metalness: 0.42 });
    const tray = new THREE.Mesh(trayGeo, trayMat);
    tray.position.y = -0.02;
    tray.castShadow = true;
    tray.receiveShadow = true;
    stack.add(tray);

    // Layered cardstock stack slices for realistic thickness
    for (let layer = 0; layer < 3; layer++) {
      const slice = new THREE.Mesh(
        new THREE.BoxGeometry(3.16 - layer * 0.02, 0.11, 2.02 - layer * 0.02),
        new THREE.MeshStandardMaterial({
          color: layer % 2 === 0 ? '#FAF5E8' : '#EDE4CE',
          roughness: 0.85,
          metalness: 0.02,
        }),
      );
      slice.position.y = 0.08 + layer * 0.11;
      slice.castShadow = true;
      slice.receiveShadow = true;
      stack.add(slice);
    }

    const topCap = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 1.98),
      new THREE.MeshStandardMaterial({
        map: createCardDeckTopTexture(deck),
        roughness: 0.62,
        metalness: 0.05,
      }),
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = 0.36;
    topCap.receiveShadow = true;
    stack.add(topCap);

    stack.position.set(cx, 0.02, cz);
    stack.rotation.y = Math.PI / 4;
    return stack;
  };
  group.add(buildCardStack(-4.75, -4.75, 'chest'));
  group.add(buildCardStack(4.75, 4.75, 'chance'));

  return { group, clouds };
}

export function buildBoardVisuals(outlineCtrl: DoodleOutlineController): BoardVisuals {
  const group = new THREE.Group();

  // 1a. Realistic satin oak/walnut tabletop desk surface
  const deskGeo = new THREE.PlaneGeometry(82, 68);
  deskGeo.rotateX(-Math.PI / 2);
  const deskMat = new THREE.MeshStandardMaterial({
    map: createDeskSurfaceTexture(),
    roughness: 0.72,
    metalness: 0.04,
  });
  const deskMesh = new THREE.Mesh(deskGeo, deskMat);
  deskMesh.position.y = -0.39;
  deskMesh.receiveShadow = true;
  group.add(deskMesh);

  // 1b. Deluxe beveled board base frame (top face strictly below paper surface y=0.012!)
  const coverGeo = createRoundedSlabGeometry(25.8, 0.22, 25.8, 0.72, 0.075, 0.065);
  const coverMat = new THREE.MeshStandardMaterial({
    color: '#2B3B33',
    roughness: 0.62,
    metalness: 0.08,
  });
  const coverMesh = new THREE.Mesh(coverGeo, coverMat);
  coverMesh.position.y = -0.34;
  coverMesh.castShadow = true;
  coverMesh.receiveShadow = true;
  addOutlineMesh(coverMesh, outlineCtrl.material);
  group.add(coverMesh);

  // 1c. Cream cardstock margin + Pale Mint Monopoly Center Court (clearly above cover top!)
  const paperGeo = new THREE.PlaneGeometry(24.4, 24.4);
  paperGeo.rotateX(-Math.PI / 2);
  const tableMat = new THREE.MeshStandardMaterial({
    map: createPaperTableTexture(),
    roughness: 0.9,
    metalness: 0.02,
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

  // 2. Instanced 100 Classic Monopoly Perimeter Slabs (unit 0.96x0.96 scaled per corner vs edge)
  const slabHeight = 0.34;
  const slabGeo = createRoundedSlabGeometry(0.95, slabHeight, 0.95, 0.08, 0.022, 0.05);
  applyVertexWobble(slabGeo, 7, 0.008);
  const slabMat = createDoodleToonMaterial({ color: '#FFFFFF' });
  const instancedSlabs = new THREE.InstancedMesh(slabGeo, slabMat, 100);
  instancedSlabs.castShadow = true;
  instancedSlabs.receiveShadow = true;

  const instancedOutlines = new THREE.InstancedMesh(
    slabGeo,
    outlineCtrl.instancedMaterial,
    100,
  );

  // 3. Instanced 100 Tile Top Caps with custom ShaderMaterial atlas
  const atlasTex = createTileAtlasTexture();
  const topGeo = new THREE.PlaneGeometry(1.0, 1.0);
  topGeo.rotateX(-Math.PI / 2);
  const cellOffsets = new Float32Array(100 * 2);

  for (let i = 0; i < 100; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    cellOffsets[i * 2] = col * 0.1;
    cellOffsets[i * 2 + 1] = 0.9 - row * 0.1;
  }
  topGeo.setAttribute('aCellOffset', new THREE.InstancedBufferAttribute(cellOffsets, 2));

  const topMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uAtlas: { value: atlasTex },
    },
    vertexShader: `
      attribute vec2 aCellOffset;
      varying vec2 vAtlasUv;
      void main() {
        vAtlasUv = uv * 0.1 + aCellOffset;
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

  const instancedTops = new THREE.InstancedMesh(topGeo, topMat, 100);

  const tileTopY: number[] = new Array(101).fill(0.45);
  const tileBaseScaleY: number[] = new Array(101).fill(1);
  const tileBoingY: number[] = new Array(101).fill(0);
  const tileBoingScaleXZ: number[] = new Array(101).fill(1);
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
    const wTop = coord.isCorner ? 1.44 : 0.74;
    const dTop = 1.44;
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

  for (let tileId = 1; tileId <= 100; tileId++) {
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

  // 4. Center Court card decks & tidy tabletop props
  const props = buildZoneProps(outlineCtrl);
  group.add(props.group);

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

  return {
    group,
    tileTopY,
    setTileBoing: (tileId: number, offsetY: number, scaleXZ = 1) => {
      if (tileId < 1 || tileId > 100) return;
      tileBoingY[tileId] = offsetY;
      tileBoingScaleXZ[tileId] = scaleXZ;
      writeTileMatrix(tileId);
      instancedSlabs.instanceMatrix.needsUpdate = true;
      instancedOutlines.instanceMatrix.needsUpdate = true;
      instancedTops.instanceMatrix.needsUpdate = true;
    },
    setActiveTile: (tileId: number | null) => {
      activeBeaconTileId = tileId;
      if (tileId === null || tileId < 1 || tileId > 100) {
        beaconRing.visible = false;
      } else {
        const coord = getTileGridCoord(tileId);
        beaconRing.visible = true;
        beaconRing.userData.ringBase = coord.isCorner ? 1.0 : 0.64;
        beaconRing.position.set(coord.x, (tileTopY[tileId] ?? 0.45) + 0.03, coord.z);
      }
    },
    setSelectedTile: (tileId: number | null) => {
      if (tileId === null || tileId < 1 || tileId > 100) {
        selectedRing.visible = false;
      } else {
        const coord = getTileGridCoord(tileId);
        selectedRing.visible = true;
        const s = coord.isCorner ? 1.02 : 0.68;
        selectedRing.scale.set(s, s, 1);
        selectedRing.position.set(coord.x, (tileTopY[tileId] ?? 0.45) + 0.034, coord.z);
      }
    },
    pickTileAtRay: (raycaster: THREE.Raycaster): number | null => {
      const hits = raycaster.intersectObject(instancedSlabs, false);
      if (hits.length === 0 || hits[0].instanceId === undefined) return null;
      const tileId = hits[0].instanceId + 1;
      return tileId >= 1 && tileId <= 100 ? tileId : null;
    },
    setPreviewTiles: (previews: TilePreviewMarker[]) => {
      latestPreviews = previews;
      for (let i = 0; i < previewRings.length; i++) {
        const ring = previewRings[i];
        const marker = previews[i];
        if (!marker || marker.tileId < 1 || marker.tileId > 100) {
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
    updateIdle: (elapsedSec: number, reducedMotion: boolean) => {
      const amp = reducedMotion ? 0.15 : 1;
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
    },
    getTileWorldTop: (tileId: number) => {
      const coord = getTileGridCoord(tileId);
      return new THREE.Vector3(coord.x, tileTopY[tileId] ?? 0.45, coord.z);
    },
  };
}
