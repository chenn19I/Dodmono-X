import * as THREE from 'three';
import { DOODLE_PALETTE } from './palette.js';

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

/**
 * Returns a cached or customized MeshToonMaterial without expensive per-frame
 * screen-space shader hooks, eliminating GPU shader swaps and shimmer.
 */
export function createDoodleToonMaterial(
  options: THREE.MeshToonMaterialParameters = {},
): THREE.MeshToonMaterial {
  const canCache =
    !options.map &&
    !options.transparent &&
    options.opacity === undefined &&
    options.side === undefined &&
    options.emissive === undefined;
  const key = canCache ? `col:${String(options.color ?? '#ffffff')}` : '';

  if (canCache && cachedMaterials.has(key)) {
    return cachedMaterials.get(key)!;
  }

  const mat = new THREE.MeshToonMaterial({
    gradientMap: getToonGradientMap(),
    ...options,
  });

  if (canCache) {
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
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = DOODLE_PALETTE.deskWood;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal wood planks & warm tonal variation
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(130,90,45,0.05)';
    ctx.fillRect(0, y, 512, 64);
    ctx.strokeStyle = 'rgba(92, 64, 34, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Soft wavy wood fibers
  ctx.strokeStyle = 'rgba(130, 88, 42, 0.09)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 42; i++) {
    const baseY = (i / 42) * 512;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 32; x <= 512; x += 64) {
      const wave = Math.sin(x * 0.02 + i * 1.3) * 6;
      ctx.lineTo(x, baseY + wave);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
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

  // Outer perimeter track backing tray (±11.42 in 24.4-unit paper plane -> inset ~130px)
  const outerMargin = 132;
  ctx.fillStyle = '#F7EFE0';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(outerMargin, outerMargin, size - outerMargin * 2, size - outerMargin * 2, 24);
  ctx.fill();
  ctx.stroke();

  // Classic Monopoly Pale Mint Center Court (±9.74 inside 24.4 plane -> inset ~220px)
  const courtInset = 224;
  const courtSpan = size - courtInset * 2;
  ctx.fillStyle = '#DCF0D4';
  ctx.beginPath();
  ctx.roundRect(courtInset, courtInset, courtSpan, courtSpan, 14);
  ctx.fill();
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 9;
  ctx.stroke();

  // Inner subtle classic border frame
  ctx.strokeStyle = 'rgba(36, 34, 45, 0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(courtInset + 22, courtInset + 22, courtSpan - 44, courtSpan - 44);

  // Diagonal dashed Community Chest deck slot (Top-Left of center court)
  const drawDeckSlot = (cx: number, cy: number, fill: string, tag: string, title: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = fill;
    ctx.strokeStyle = DOODLE_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.roundRect(-165, -108, 330, 216, 20);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = DOODLE_PALETTE.ink;
    ctx.font = 'bold 54px "Gaegu", "Patrick Hand", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, 0, -24);
    ctx.font = 'bold 34px "Patrick Hand", "Comic Sans MS", sans-serif';
    ctx.fillText(title, 0, 38);
    ctx.restore();
  };

  drawDeckSlot(size * 0.305, size * 0.305, 'rgba(124, 198, 254, 0.26)', '▣', 'PETI KAS');
  drawDeckSlot(size * 0.695, size * 0.695, 'rgba(255, 143, 177, 0.28)', '?', 'KESEMPATAN');

  // Classic diagonal red Monopoly ribbon crest at exact center
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-Math.PI / 4);

  // Soft drop shadow under ribbon
  ctx.fillStyle = 'rgba(36, 34, 45, 0.18)';
  ctx.beginPath();
  ctx.roundRect(-390 + 12, -102 + 14, 780, 204, 24);
  ctx.fill();

  // Cream outer ribbon plaque + crimson inner banner
  ctx.fillStyle = '#FFF9E8';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(-390, -102, 780, 204, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#E63946';
  ctx.beginPath();
  ctx.roundRect(-370, -82, 740, 164, 16);
  ctx.fill();
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = DOODLE_PALETTE.ink;
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.font = 'bold 110px "Gaegu", "Patrick Hand", "Comic Sans MS", cursive';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('DODMONO', 0, -10);
  ctx.fillText('DODMONO', 0, -10);

  ctx.fillStyle = '#FFE066';
  ctx.font = 'bold 28px "Patrick Hand", "Comic Sans MS", sans-serif';
  ctx.fillText('★ MONOPOLI KLASIK 3D ★', 0, 56);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
