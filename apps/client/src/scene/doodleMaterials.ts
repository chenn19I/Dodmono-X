import * as THREE from 'three';
import { DOODLE_PALETTE, ZAMA_PALETTE } from './palette.js';

let cachedGradientMap: THREE.DataTexture | null = null;
const cachedMaterials = new Map<string, THREE.MeshToonMaterial>();

/**
 * Soft painterly cel-shading ramp with gentle transitions so curved characters
 * and accessories look smooth and sculptural rather than harshly stepped.
 */
export function getToonGradientMap(): THREE.DataTexture {
  if (cachedGradientMap) return cachedGradientMap;
  const data = new Uint8Array([
    148, 144, 156, 255,
    172, 169, 180, 255,
    196, 194, 204, 255,
    218, 216, 224, 255,
    236, 234, 240, 255,
    247, 246, 250, 255,
    253, 252, 255, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 8, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedGradientMap = tex;
  return tex;
}

export interface DoodleToonMaterialOptions extends THREE.MeshToonMaterialParameters {
  /** Force a unique, non-cached material instance (required for mutable/per-entity materials). */
  unique?: boolean;
}

/**
 * Returns a cached or customized MeshToonMaterial without expensive per-frame
 * screen-space shader hooks, eliminating GPU shader swaps and shimmer.
 */
export function createDoodleToonMaterial(
  options: DoodleToonMaterialOptions = {},
): THREE.MeshToonMaterial {
  const { unique, ...threeOptions } = options;
  const canCache =
    !unique &&
    !threeOptions.map &&
    !threeOptions.transparent &&
    threeOptions.opacity === undefined &&
    threeOptions.side === undefined &&
    threeOptions.emissive === undefined;
  const key = canCache ? `col:${String(threeOptions.color ?? '#ffffff')}` : '';

  if (canCache && cachedMaterials.has(key)) {
    return cachedMaterials.get(key)!;
  }

  const mat = new THREE.MeshToonMaterial({
    gradientMap: getToonGradientMap(),
    ...threeOptions,
  });

  if (canCache) {
    mat.userData.shared = true;
    cachedMaterials.set(key, mat);
  }
  return mat;
}

export interface DoodleOutlineController {
  material: THREE.ShaderMaterial;
  instancedMaterial: THREE.ShaderMaterial;
  setBoilingStep: (step: number) => void;
  setReducedMotion: (reduced: boolean) => void;
}

function buildOutlineShaderMaterial(
  thickness: number,
  colorHex: string,
  sharedUniforms: { uBoilStep: { value: number }; uBoilAmplitude: { value: number } },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uInkColor: { value: new THREE.Color(colorHex) },
      uThickness: { value: thickness },
      uBoilStep: sharedUniforms.uBoilStep,
      uBoilAmplitude: sharedUniforms.uBoilAmplitude,
    },
    vertexShader: `
      uniform float uThickness;
      uniform float uBoilStep;
      uniform float uBoilAmplitude;

      void main() {
        float wave = sin(position.x * 5.2 + position.y * 4.4 + uBoilStep * 0.42)
                   * cos(position.z * 5.0 - uBoilStep * 0.35);
        float variableThick = uThickness * (0.94 + 0.09 * wave);
        float boilOffset = wave * uBoilAmplitude;
        vec3 displaced = position + normalize(normal) * (variableThick + boilOffset);

        vec4 mvPosition = vec4(displaced, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uInkColor;
      void main() {
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
  });
}

export function createOutlineController(thickness = 0.032): DoodleOutlineController {
  const shared = {
    uBoilStep: { value: 0 },
    uBoilAmplitude: { value: 0.0022 },
  };
  const material = buildOutlineShaderMaterial(thickness, DOODLE_PALETTE.ink, shared);
  const instancedMaterial = buildOutlineShaderMaterial(thickness * 0.88, DOODLE_PALETTE.ink, shared);

  return {
    material,
    instancedMaterial,
    setBoilingStep: (step: number) => {
      shared.uBoilStep.value = step;
    },
    setReducedMotion: (reduced: boolean) => {
      shared.uBoilAmplitude.value = reduced ? 0 : 0.0022;
    },
  };
}

/**
 * Adds subtle hand-crafted vertex wobble without tearing shared seams.
 */
export function applyVertexWobble(
  geometry: THREE.BufferGeometry,
  seed = 1,
  amplitude = 0.022,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  if (!pos) return geometry;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const qx = Math.round(x * 100);
    const qy = Math.round(y * 100);
    const qz = Math.round(z * 100);
    const h1 = Math.sin(qx * 12.9898 + qy * 78.233 + qz * 37.719 + seed) * 43758.5453;
    const h2 = Math.sin(qx * 39.346 + qy * 11.135 + qz * 83.155 + seed * 2.1) * 29432.123;
    const h3 = Math.sin(qx * 73.156 + qy * 52.235 + qz * 19.832 + seed * 3.7) * 18534.789;
    const dx = ((h1 - Math.floor(h1)) - 0.5) * 2 * amplitude;
    const dy = ((h2 - Math.floor(h2)) - 0.5) * 2 * amplitude;
    const dz = ((h3 - Math.floor(h3)) - 0.5) * 2 * amplitude;
    pos.setXYZ(i, x + dx, y + dy, z + dz);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

export function addOutlineMesh(
  mesh: THREE.Mesh,
  outlineMat: THREE.Material,
): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.name = `${mesh.name || 'mesh'}_outline`;
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

/**
 * Generates warm artist craft-table surface texture (birch grain + cutting-mat feel).
 */
export function createDeskSurfaceTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#C9A479';
  ctx.fillRect(0, 0, size, size);

  // Realistic staggered oak/walnut wood plank boards & warm tonal depth
  const plankH = 128;
  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const toneShift = (row % 3 === 0 ? 12 : row % 3 === 1 ? -10 : 4);
    ctx.fillStyle = `rgb(${201 + toneShift}, ${164 + Math.round(toneShift * 0.8)}, ${121 + Math.round(toneShift * 0.6)})`;
    ctx.fillRect(0, y, size, plankH);

    // Subtle longitudinal grain fibers per plank
    for (let g = 0; g < 18; g++) {
      const gy = y + ((g + 0.5) / 18) * plankH;
      ctx.strokeStyle = g % 2 === 0 ? 'rgba(98, 64, 30, 0.085)' : 'rgba(255, 244, 224, 0.07)';
      ctx.lineWidth = 2 + (g % 3);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 64; x <= size; x += 64) {
        const wave = Math.sin(x * 0.012 + row * 2.1 + g * 0.7) * 5;
        ctx.lineTo(x, gy + wave);
      }
      ctx.stroke();
    }

    // Crisp plank seam line + subtle highlight bevel
    ctx.strokeStyle = 'rgba(78, 50, 22, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 245, 230, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y + 3);
    ctx.lineTo(size, y + 3);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp printed cardstock top artwork for 3D Chance / Community Chest decks.
 */
export function createCardDeckTopTexture(deck: 'chance' | 'chest'): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const isChance = deck === 'chance';
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (isChance) {
    grad.addColorStop(0, '#FFB5C8');
    grad.addColorStop(1, '#F285A2');
  } else {
    grad.addColorStop(0, '#A5DCFF');
    grad.addColorStop(1, '#6DBDF2');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Cream card framing border & inner dashed ink trim
  ctx.strokeStyle = '#FFFDF7';
  ctx.lineWidth = 18;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.strokeStyle = 'rgba(36, 34, 45, 0.45)';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(32, 32, w - 64, h - 64);
  ctx.setLineDash([]);

  // Corner decorative diamonds
  ctx.fillStyle = '#FFF8E8';
  for (const [dx, dy] of [
    [48, 48],
    [w - 48, 48],
    [48, h - 48],
    [w - 48, h - 48],
  ]) {
    ctx.beginPath();
    ctx.moveTo(dx, dy - 10);
    ctx.lineTo(dx + 10, dy);
    ctx.lineTo(dx, dy + 10);
    ctx.lineTo(dx - 10, dy);
    ctx.closePath();
    ctx.fill();
  }

  // Center medallion
  ctx.fillStyle = '#FFFDF5';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.43, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (isChance) {
    ctx.fillStyle = '#C92A58';
    ctx.font = 'bold 74px "Gaegu", "Patrick Hand", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', w / 2, h * 0.44);
  } else {
    // Draw a crisp treasure chest icon instead of box symbol
    const cx = w / 2;
    const cy = h * 0.44;
    ctx.fillStyle = '#D98A3A';
    ctx.strokeStyle = DOODLE_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(cx - 34, cy - 22, 68, 46, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFD166';
    ctx.fillRect(cx - 34, cy - 4, 68, 10);
    ctx.strokeRect(cx - 34, cy - 4, 68, 10);
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.roundRect(cx - 9, cy - 9, 18, 20, 4);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = DOODLE_PALETTE.ink;
  ctx.font = 'bold 34px "Patrick Hand", "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isChance ? 'CHANCE' : 'COMMUNITY CHEST', w / 2, h * 0.8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp spiral-sketchbook Classic Monopoly tabletop board surface texture:
 * cream ruled sketchbook border + pale mint Monopoly center court with diagonal
 * DODMONO crest and Chance / Community Chest card deck slots.
 */
export function createPaperTableTexture(): THREE.CanvasTexture {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = DOODLE_PALETTE.paper;
  ctx.fillRect(0, 0, size, size);

  // Subtle bullet-journal dot grid on outer sketchbook margins
  ctx.fillStyle = 'rgba(43, 42, 51, 0.08)';
  for (let y = 48; y < size - 24; y += 56) {
    for (let x = 140; x < size - 48; x += 56) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  // Soft outer sketchbook border + left pink margin line
  ctx.strokeStyle = 'rgba(36, 34, 45, 0.2)';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  ctx.strokeStyle = 'rgba(242, 158, 179, 0.45)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(116, 0);
  ctx.lineTo(116, size);
  ctx.stroke();

  // Outer perimeter track backing tray (±10.96 in 24.4-unit paper plane -> inset ~76px)
  const outerMargin = 76;
  ctx.fillStyle = '#F7EFE0';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(outerMargin, outerMargin, size - outerMargin * 2, size - outerMargin * 2, 24);
  ctx.fill();
  ctx.stroke();

  // Classic Monopoly Pale Mint Center Court (±9.04 inside 24.4 plane -> inset ~265px)
  const courtInset = 265;
  const courtSpan = size - courtInset * 2;
  // Subtle radial vignette warmth in center court
  const courtGrad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    120,
    size / 2,
    size / 2,
    courtSpan * 0.72,
  );
  courtGrad.addColorStop(0, '#E7F6DF');
  courtGrad.addColorStop(1, '#CFE8C6');
  ctx.fillStyle = courtGrad;
  ctx.beginPath();
  ctx.roundRect(courtInset, courtInset, courtSpan, courtSpan, 14);
  ctx.fill();
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 9;
  ctx.stroke();

  // Inner subtle classic double border frame + decorative corner flourishes
  ctx.strokeStyle = 'rgba(36, 34, 45, 0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(courtInset + 22, courtInset + 22, courtSpan - 44, courtSpan - 44);
  ctx.strokeStyle = 'rgba(36, 34, 45, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(courtInset + 34, courtInset + 34, courtSpan - 68, courtSpan - 68);

  // Subtle decorative world compass lines in background of center court
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = 'rgba(36, 34, 45, 0.08)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 510, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, 465, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Diagonal dashed Community Chest & Chance deck slots
  const drawDeckSlot = (cx: number, cy: number, fill: string, tag: string, title: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = fill;
    ctx.strokeStyle = DOODLE_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.roundRect(-170, -110, 340, 220, 20);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = DOODLE_PALETTE.ink;
    ctx.font = 'bold 54px "Gaegu", "Patrick Hand", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 0, -24);
    ctx.font = 'bold 30px "Patrick Hand", "Comic Sans MS", sans-serif';
    ctx.fillText(title, 0, 40);
    ctx.restore();
  };

  drawDeckSlot(size * 0.305, size * 0.305, 'rgba(124, 198, 254, 0.28)', '★', 'COMMUNITY CHEST');
  drawDeckSlot(size * 0.695, size * 0.695, 'rgba(255, 143, 177, 0.28)', '?', 'CHANCE');

  // Classic diagonal red Monopoly ribbon crest at exact center
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-Math.PI / 4);

  // Soft drop shadow under ribbon
  ctx.fillStyle = 'rgba(36, 34, 45, 0.2)';
  ctx.beginPath();
  ctx.roundRect(-400 + 12, -108 + 14, 800, 216, 26);
  ctx.fill();

  // Cream outer ribbon plaque + crimson inner banner
  ctx.fillStyle = '#FFF9E8';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(-400, -108, 800, 216, 26);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#E63946';
  ctx.beginPath();
  ctx.roundRect(-380, -88, 760, 176, 18);
  ctx.fill();
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.font = 'bold 112px "Gaegu", "Patrick Hand", "Comic Sans MS", cursive';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('DODMONO', 0, -12);
  ctx.fillText('DODMONO', 0, -12);

  ctx.fillStyle = '#FFE066';
  ctx.font = 'bold 28px "Patrick Hand", "Comic Sans MS", sans-serif';
  ctx.fillText('★ CLASSIC 3D MONOPOLY ★', 0, 56);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dark obsidian cryptographic lattice desk texture for the Zama Cipher Vault 3D theme.
 */
export function createZamaDeskSurfaceTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = ZAMA_PALETTE.deskVoid;
  ctx.fillRect(0, 0, size, size);

  // Subtle cryptographic lattice grid
  ctx.strokeStyle = 'rgba(255, 210, 8, 0.055)';
  ctx.lineWidth = 1.5;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Glowing gold/cyan lattice intersection nodes
  for (let x = 0; x < size; x += step * 2) {
    for (let y = 0; y < size; y += step * 2) {
      ctx.fillStyle = (x + y) % 256 === 0 ? 'rgba(255, 210, 8, 0.22)' : 'rgba(45, 212, 191, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-craft obsidian & Zama Gold center court artwork for the Zama Cipher Vault board.
 */
export function createZamaVaultTableTexture(): THREE.CanvasTexture {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Radial obsidian vault surface
  const bg = ctx.createRadialGradient(size / 2, size / 2, 120, size / 2, size / 2, size * 0.72);
  bg.addColorStop(0, '#182136');
  bg.addColorStop(0.6, '#111726');
  bg.addColorStop(1, '#0B0F1A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Fine hexagonal / orthogonal circuit lattice traces
  ctx.strokeStyle = 'rgba(255, 210, 8, 0.07)';
  ctx.lineWidth = 2;
  for (let i = 128; i < size; i += 96) {
    ctx.beginPath();
    ctx.moveTo(i, 96);
    ctx.lineTo(i, size - 96);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(96, i);
    ctx.lineTo(size - 96, i);
    ctx.stroke();
  }

  // Concentric Zama FHE homomorphic rings around center core
  const cx = size / 2;
  const cy = size / 2;
  for (const [r, col, dash] of [
    [290, 'rgba(255, 210, 8, 0.35)', [18, 12]],
    [430, 'rgba(45, 212, 191, 0.22)', [10, 14]],
    [590, 'rgba(255, 210, 8, 0.14)', []],
  ] as Array<[number, string, number[]]>) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 8 radial gold energy conduits toward perimeter districts
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.strokeStyle = k % 2 === 0 ? 'rgba(255, 210, 8, 0.22)' : 'rgba(45, 212, 191, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 290, cy + Math.sin(a) * 290);
    ctx.lineTo(cx + Math.cos(a) * 760, cy + Math.sin(a) * 760);
    ctx.stroke();
  }

  // Inner vault border frame
  ctx.strokeStyle = 'rgba(255, 210, 8, 0.42)';
  ctx.lineWidth = 6;
  ctx.strokeRect(216, 216, size - 432, size - 432);

  // Diagonal gilded DODMONO X — ZAMA FHEVM banner
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);

  ctx.fillStyle = 'rgba(7, 10, 18, 0.86)';
  ctx.strokeStyle = ZAMA_PALETTE.zamaGold;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(-430, -118, 860, 236, 28);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(45, 212, 191, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-412, -100, 824, 200, 20);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 104px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DODMONO', -46, -18);

  ctx.fillStyle = ZAMA_PALETTE.zamaGold;
  ctx.font = '900 112px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText('X', 292, -16);

  ctx.fillStyle = '#2DD4BF';
  ctx.font = '700 28px "Consolas", "Courier New", monospace';
  ctx.fillText('ZAMA FHEVM  •  CONFIDENTIAL GAMING  •  ERC-7984', 0, 60);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates sleek Zama Vault card deck artwork for Mystery Vault & Cipher Chance 3D decks.
 */
export function createZamaCardDeckTopTexture(deck: 'chance' | 'chest'): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const isChance = deck === 'chance';

  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (isChance) {
    grad.addColorStop(0, '#1D1836');
    grad.addColorStop(1, '#101627');
  } else {
    grad.addColorStop(0, '#13272D');
    grad.addColorStop(1, '#0E1624');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const accent = isChance ? ZAMA_PALETTE.zamaGold : ZAMA_PALETTE.cyan;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(30, 30, w - 60, h - 60);
  ctx.setLineDash([]);

  ctx.fillStyle = '#0B0F1A';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.42, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = '800 58px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isChance ? '?' : '◈', w / 2, h * 0.43);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 28px "Trebuchet MS", sans-serif';
  ctx.fillText(isChance ? 'CIPHER CHANCE' : 'MYSTERY VAULT (euint8)', w / 2, h * 0.8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
