import * as THREE from 'three';
import {
  FREE_PARKING_TILE,
  GO_TO_JAIL_TILE,
  JAIL_TILE,
  PLAYER_COLORS,
  PROPERTIES,
  getPropertyAt,
  getTileGridCoord,
  ownsFullGroup,
  type GameState,
} from '@doodle-dash/shared';
import { DOODLE_PALETTE } from './palette.js';
import {
  addOutlineMesh,
  createDoodleToonMaterial,
  type DoodleOutlineController,
} from './doodleMaterials.js';
import type { BoardVisuals } from './boardBuilder.js';

export interface MonopolyVisuals {
  group: THREE.Group;
  syncBoardState: (state: GameState | null) => void;
  animateHousePop: (tileId: number) => void;
  updateIdle: (elapsedSec: number, reducedMotion: boolean) => void;
}

interface PropertyVisualSlot {
  tileId: number;
  root: THREE.Group;
  flagMat: THREE.MeshToonMaterial;
  flagGroup: THREE.Group;
  monopolyStar: THREE.Mesh;
  mortgageBadge: THREE.Mesh;
  buildingAnchor: THREE.Group;
  buildingLevels: Array<THREE.Group | null>;
  level: number;
  popTimer: number;
}

export interface BuildingMats {
  wall: THREE.Material;
  wallWarm: THREE.Material;
  wallHotel: THREE.Material;
  roof: THREE.Material;
  roofVilla: THREE.Material;
  roofHotel: THREE.Material;
  accent: THREE.Material;
  gold: THREE.Material;
  glass: THREE.Material;
  glassWarm: THREE.Material;
  door: THREE.Material;
  base: THREE.Material;
  lawn: THREE.Material;
  outline: THREE.Material;
}

/** One shared rooftop "HOTEL" sign texture for level-5 buildings. */
let hotelSignTexture: THREE.CanvasTexture | null = null;
function getHotelSignTexture(): THREE.CanvasTexture {
  if (hotelSignTexture) return hotelSignTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2B2B33';
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 72, 16);
  ctx.fill();
  ctx.strokeStyle = '#FFD43B';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#FFD43B';
  ctx.font = '800 44px "Baloo 2", "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOTEL', 128, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  hotelSignTexture = tex;
  return tex;
}

function addBoxPart(
  parent: THREE.Group,
  width: number,
  height: number,
  depth: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  outlineMat: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  addOutlineMesh(mesh, outlineMat);
  parent.add(mesh);
  return mesh;
}

function addPitchedRoof(
  parent: THREE.Group,
  radius: number,
  height: number,
  y: number,
  roofMat: THREE.Material,
  outlineMat: THREE.Material,
): THREE.Mesh {
  const roof = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = y;
  roof.castShadow = true;
  addOutlineMesh(roof, outlineMat);
  parent.add(roof);
  return roof;
}

/** Columns of windows on both the front (+Z) and back (-Z) faces. */
function addWindowGrid(
  parent: THREE.Group,
  glassMat: THREE.Material,
  outlineMat: THREE.Material,
  cols: number,
  rows: number,
  y0: number,
  gapY: number,
  spread: number,
  z: number,
  winW = 0.07,
  winH = 0.07,
): void {
  const gapX = spread / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -spread / 2 + gapX * (c + 0.5);
      const y = y0 + r * gapY;
      addBoxPart(parent, winW, winH, 0.024, glassMat, x, y, z, outlineMat, false);
      addBoxPart(parent, winW, winH, 0.024, glassMat, x, y, -z, outlineMat, false);
    }
  }
}

/** Level 1 — Cozy Cottage (emerald roof, lawn garden base, warm windows & chimney). */
function buildCottage(mats: BuildingMats): THREE.Group {
  const g = new THREE.Group();
  addBoxPart(g, 0.54, 0.06, 0.44, mats.lawn, 0, 0.03, 0, mats.outline);
  addBoxPart(g, 0.4, 0.28, 0.32, mats.wall, 0, 0.2, 0, mats.outline);
  addPitchedRoof(g, 0.32, 0.22, 0.45, mats.roof, mats.outline);
  // Cozy brick chimney
  addBoxPart(g, 0.065, 0.16, 0.065, mats.accent, 0.11, 0.48, -0.04, mats.outline, false);
  addBoxPart(g, 0.095, 0.155, 0.026, mats.door, 0, 0.14, 0.168, mats.outline, false);
  addBoxPart(g, 0.068, 0.068, 0.026, mats.glassWarm, -0.125, 0.225, 0.168, mats.outline, false);
  addBoxPart(g, 0.068, 0.068, 0.026, mats.glassWarm, 0.125, 0.225, 0.168, mats.outline, false);
  addBoxPart(g, 0.068, 0.068, 0.026, mats.glassWarm, -0.125, 0.225, -0.168, mats.outline, false);
  addBoxPart(g, 0.068, 0.068, 0.026, mats.glassWarm, 0.125, 0.225, -0.168, mats.outline, false);
  return g;
}

/** Level 2 — Two-Story Duplex Villa with teal roof, balcony, chimney & awning. */
function buildDuplex(mats: BuildingMats): THREE.Group {
  const g = new THREE.Group();
  addBoxPart(g, 0.6, 0.06, 0.46, mats.base, 0, 0.03, 0, mats.outline);
  addBoxPart(g, 0.48, 0.52, 0.36, mats.wallWarm, 0, 0.32, 0, mats.outline);
  addBoxPart(g, 0.52, 0.045, 0.4, mats.roofVilla, 0, 0.38, 0, mats.outline, false);
  addPitchedRoof(g, 0.37, 0.22, 0.68, mats.roofVilla, mats.outline);
  addBoxPart(g, 0.07, 0.18, 0.07, mats.accent, 0.14, 0.69, -0.02, mats.outline, false);
  addWindowGrid(g, mats.glassWarm, mats.outline, 2, 2, 0.25, 0.2, 0.3, 0.185, 0.075, 0.085);
  addBoxPart(g, 0.11, 0.165, 0.026, mats.door, 0, 0.145, 0.185, mats.outline, false);
  addBoxPart(g, 0.36, 0.05, 0.1, mats.accent, 0, 0.29, 0.215, mats.outline, false);
  return g;
}

/** Level 3 — Three-Story Commercial Townhouse / Boutique Building with terrace & sign. */
function buildTownhouse(mats: BuildingMats): THREE.Group {
  const g = new THREE.Group();
  addBoxPart(g, 0.68, 0.06, 0.5, mats.base, 0, 0.03, 0, mats.outline);
  addBoxPart(g, 0.58, 0.76, 0.42, mats.wallWarm, 0, 0.44, 0, mats.outline);
  addBoxPart(g, 0.63, 0.055, 0.47, mats.accent, 0, 0.83, 0, mats.outline, false);
  addBoxPart(g, 0.54, 0.05, 0.38, mats.roofVilla, 0, 0.88, 0, mats.outline, false);
  // Rooftop parapet railing + skylight
  addBoxPart(g, 0.54, 0.055, 0.03, mats.roofVilla, 0, 0.93, 0.175, mats.outline, false);
  addBoxPart(g, 0.54, 0.055, 0.03, mats.roofVilla, 0, 0.93, -0.175, mats.outline, false);
  addBoxPart(g, 0.03, 0.055, 0.32, mats.roofVilla, 0.255, 0.93, 0, mats.outline, false);
  addBoxPart(g, 0.03, 0.055, 0.32, mats.roofVilla, -0.255, 0.93, 0, mats.outline, false);
  addBoxPart(g, 0.22, 0.08, 0.16, mats.glass, 0, 0.94, 0, mats.outline, false);
  addWindowGrid(g, mats.glassWarm, mats.outline, 2, 3, 0.27, 0.21, 0.34, 0.215, 0.08, 0.09);
  addBoxPart(g, 0.11, 0.17, 0.026, mats.door, 0, 0.145, 0.215, mats.outline, false);
  addBoxPart(g, 0.44, 0.055, 0.11, mats.accent, 0, 0.27, 0.235, mats.outline, false);
  addBoxPart(g, 0.3, 0.085, 0.03, mats.gold, 0, 0.72, 0.22, mats.outline, false);
  return g;
}

/** Level 4 — Modern Stepped Glass Office Skyscraper with fins, crown & spinning star spire. */
function buildTower(mats: BuildingMats): THREE.Group {
  const g = new THREE.Group();
  addBoxPart(g, 0.72, 0.065, 0.52, mats.base, 0, 0.032, 0, mats.outline);
  addBoxPart(g, 0.62, 0.46, 0.44, mats.wall, 0, 0.295, 0, mats.outline);
  addBoxPart(g, 0.46, 0.92, 0.36, mats.base, 0, 0.97, 0, mats.outline);
  addBoxPart(g, 0.5, 0.055, 0.4, mats.roofVilla, 0, 0.64, 0, mats.outline, false);
  addBoxPart(g, 0.5, 0.055, 0.4, mats.gold, 0, 1.2, 0, mats.outline, false);
  addBoxPart(g, 0.52, 0.065, 0.42, mats.roofVilla, 0, 1.46, 0, mats.outline, false);
  // Sleek corner fins
  addBoxPart(g, 0.055, 0.98, 0.065, mats.roofVilla, 0.255, 0.98, 0.2, mats.outline, false);
  addBoxPart(g, 0.055, 0.98, 0.065, mats.roofVilla, -0.255, 0.98, 0.2, mats.outline, false);
  // Spire + spinning star
  addBoxPart(g, 0.032, 0.28, 0.032, mats.door, 0, 1.63, 0, mats.outline, false);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mats.gold);
  star.position.y = 1.81;
  addOutlineMesh(star, mats.outline);
  g.add(star);
  g.userData.finial = star;
  addWindowGrid(g, mats.glass, mats.outline, 3, 1, 0.29, 0.2, 0.44, 0.225, 0.08, 0.1);
  addWindowGrid(g, mats.glass, mats.outline, 2, 4, 0.74, 0.18, 0.28, 0.185, 0.085, 0.085);
  addBoxPart(g, 0.13, 0.18, 0.026, mats.door, 0, 0.155, 0.225, mats.outline, false);
  return g;
}

/** Level 5 — Classic Monopoly Grand Art-Deco Hotel (Crimson & Gold flagship with wings, neon sign & spire). */
function buildGrandHotel(mats: BuildingMats): THREE.Group {
  const g = new THREE.Group();
  addBoxPart(g, 0.98, 0.075, 0.62, mats.base, 0, 0.037, 0, mats.outline);
  addBoxPart(g, 0.62, 0.96, 0.48, mats.wallHotel, 0, 0.555, 0, mats.outline);
  // Side wings
  addBoxPart(g, 0.21, 0.64, 0.42, mats.wallHotel, 0.4, 0.395, 0, mats.outline);
  addBoxPart(g, 0.21, 0.64, 0.42, mats.wallHotel, -0.4, 0.395, 0, mats.outline);
  addBoxPart(g, 0.25, 0.065, 0.46, mats.gold, 0.4, 0.74, 0, mats.outline, false);
  addBoxPart(g, 0.25, 0.065, 0.46, mats.gold, -0.4, 0.74, 0, mats.outline, false);
  // Gold cornice + penthouse setback + crown roof
  addBoxPart(g, 0.68, 0.065, 0.54, mats.gold, 0, 1.06, 0, mats.outline, false);
  addBoxPart(g, 0.46, 0.32, 0.4, mats.wallWarm, 0, 1.25, 0, mats.outline);
  addBoxPart(g, 0.54, 0.07, 0.46, mats.roofHotel, 0, 1.44, 0, mats.outline, false);
  // Spire + spinning golden crown star
  addBoxPart(g, 0.04, 0.34, 0.04, mats.gold, 0, 1.64, 0, mats.outline, false);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mats.gold);
  star.position.y = 1.86;
  addOutlineMesh(star, mats.outline);
  g.add(star);
  g.userData.finial = star;
  // Glowing rooftop beacon
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#FFE066', toneMapped: false });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), beaconMat);
  beacon.position.set(0, 1.5, 0.16);
  g.add(beacon);
  g.userData.beacon = beacon;
  // Warm golden illuminated hotel windows
  addWindowGrid(g, mats.glassWarm, mats.outline, 3, 4, 0.31, 0.2, 0.44, 0.245, 0.085, 0.095);
  // Wing windows
  for (const sx of [-0.4, 0.4]) {
    for (let r = 0; r < 2; r++) {
      addBoxPart(g, 0.075, 0.085, 0.024, mats.glassWarm, sx, 0.31 + r * 0.21, 0.215, mats.outline, false);
      addBoxPart(g, 0.075, 0.085, 0.024, mats.glassWarm, sx, 0.31 + r * 0.21, -0.215, mats.outline, false);
    }
  }
  // Grand gold canopy entrance
  addBoxPart(g, 0.16, 0.19, 0.026, mats.door, 0, 0.17, 0.245, mats.outline, false);
  addBoxPart(g, 0.4, 0.055, 0.14, mats.gold, 0, 0.31, 0.275, mats.outline, false);
  // Rooftop HOTEL neon sign (front & back so readable from any angle!)
  const signMat = new THREE.MeshBasicMaterial({ map: getHotelSignTexture(), toneMapped: false });
  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.125), signMat);
  signFront.position.set(0, 1.25, 0.208);
  g.add(signFront);
  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.125), signMat);
  signBack.position.set(0, 1.25, -0.208);
  signBack.rotation.y = Math.PI;
  g.add(signBack);
  return g;
}

export function createBuildingMats(outline: THREE.Material): BuildingMats {
  return {
    wall: createDoodleToonMaterial({ color: '#FFFDF7' }),
    wallWarm: createDoodleToonMaterial({ color: '#FFF3D9' }),
    wallHotel: createDoodleToonMaterial({ color: '#D93B48' }),
    roof: createDoodleToonMaterial({ color: '#2FBE86' }),
    roofVilla: createDoodleToonMaterial({ color: '#3A86C8' }),
    roofHotel: createDoodleToonMaterial({ color: '#9E1F2E' }),
    accent: createDoodleToonMaterial({ color: DOODLE_PALETTE.coral }),
    gold: createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow }),
    glass: createDoodleToonMaterial({ color: '#7ED3F7' }),
    glassWarm: new THREE.MeshBasicMaterial({ color: '#FFE999', toneMapped: false }),
    door: createDoodleToonMaterial({ color: '#6B4B3A' }),
    base: createDoodleToonMaterial({ color: '#E4E9F2' }),
    lawn: createDoodleToonMaterial({ color: '#70D6A3' }),
    outline,
  };
}

export function buildBuildingLevel(level: number, mats: BuildingMats): THREE.Group {
  switch (level) {
    case 1:
      return buildCottage(mats);
    case 2:
      return buildDuplex(mats);
    case 3:
      return buildTownhouse(mats);
    case 4:
      return buildTower(mats);
    default:
      return buildGrandHotel(mats);
  }
}

/**
 * Builds 3D Monopoly visual layers cleanly anchored outside tile centers:
 * - Corner landmarks (Jail cage @11, Free Parking coin pot @21, Siren @31)
 * - Ownership flags, mortgage emblems, and one evolving building per property
 *   (1 cottage → 2 duplex → 3 townhouse → 4 tower → 5 grand hotel)
 */
export function buildMonopolyVisuals(
  board: BoardVisuals,
  outlineCtrl: DoodleOutlineController,
): MonopolyVisuals {
  const group = new THREE.Group();
  const propertySlots = new Map<number, PropertyVisualSlot>();

  const buildingMats = createBuildingMats(outlineCtrl.material);

  const mortgageMat = createDoodleToonMaterial({ color: '#6E7488' });
  const poleMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.ink });
  const starFinialMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow });

  for (const prop of PROPERTIES) {
    const coord = getTileGridCoord(prop.tileId);
    const topY = board.tileTopY[prop.tileId] ?? 0.45;

    const root = new THREE.Group();
    root.position.set(coord.x, topY, coord.z);
    root.rotation.y = coord.angleY;
    root.visible = false;

    // Owner pennant flag tucked in front-left outer corner of Monopoly card
    const flagGroup = new THREE.Group();
    flagGroup.position.set(-0.27, 0, 0.57);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.44, 6), poleMat);
    pole.position.y = 0.22;
    addOutlineMesh(pole, outlineCtrl.material);

    // Unique per-slot flag material so owner color updates NEVER affect other meshes or pawns
    const flagMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.pink, unique: true });
    const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.035), flagMat);
    pennant.position.set(0.1, 0.37, 0);
    pennant.castShadow = true;
    addOutlineMesh(pennant, outlineCtrl.material);

    const monopolyStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starFinialMat);
    monopolyStar.position.set(0, 0.51, 0);
    monopolyStar.visible = false;
    addOutlineMesh(monopolyStar, outlineCtrl.material);
    flagGroup.add(pole, pennant, monopolyStar);

    // Mortgaged tilted X block
    const mortgageBadge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.16), mortgageMat);
    mortgageBadge.position.set(0, 0.04, 0.36);
    mortgageBadge.rotation.y = 0.28;
    mortgageBadge.visible = false;
    addOutlineMesh(mortgageBadge, outlineCtrl.material);

    // Evolving building sits on the colored header band (local -Z faces board center)
    const buildingAnchor = new THREE.Group();
    buildingAnchor.position.set(0, 0, -0.5);

    root.add(flagGroup, mortgageBadge, buildingAnchor);
    group.add(root);

    propertySlots.set(prop.tileId, {
      tileId: prop.tileId,
      root,
      flagMat,
      flagGroup,
      monopolyStar,
      mortgageBadge,
      buildingAnchor,
      buildingLevels: [null, null, null, null, null],
      level: 0,
      popTimer: 0,
    });
  }

  // --- Corner 11 (Bottom-Left): Jail Cage Corner Pillar ---
  const cJail = getTileGridCoord(JAIL_TILE);
  const jailTop = board.tileTopY[JAIL_TILE] ?? 0.45;
  const jailGroup = new THREE.Group();
  jailGroup.position.set(cJail.x - 0.85, jailTop, cJail.z + 0.85);
  const jailBaseMat = createDoodleToonMaterial({ color: '#7E8DA0' });
  const barMat = createDoodleToonMaterial({ color: '#394053' });
  const jailBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.54), jailBaseMat);
  jailBase.position.y = 0.04;
  addOutlineMesh(jailBase, outlineCtrl.material);
  jailGroup.add(jailBase);
  for (let i = -1; i <= 1; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.58, 6), barMat);
    bar.position.set(i * 0.16, 0.34, 0.18);
    addOutlineMesh(bar, outlineCtrl.material);
    jailGroup.add(bar);
  }
  const jailTopCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.56), jailBaseMat);
  jailTopCap.position.y = 0.64;
  addOutlineMesh(jailTopCap, outlineCtrl.material);
  jailGroup.add(jailTopCap);
  group.add(jailGroup);

  // --- Corner 21 (Top-Left): Free Parking Golden Coin Pot ---
  const cPark = getTileGridCoord(FREE_PARKING_TILE);
  const parkTop = board.tileTopY[FREE_PARKING_TILE] ?? 0.45;
  const parkingGroup = new THREE.Group();
  parkingGroup.position.set(cPark.x - 0.85, parkTop, cPark.z - 0.85);
  const potMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.blue });
  const coinMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow });
  const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.32, 10), potMat);
  potBody.position.y = 0.16;
  addOutlineMesh(potBody, outlineCtrl.material);
  parkingGroup.add(potBody);

  const potCoins: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.055, 10), coinMat);
    coin.position.set(i % 2 === 0 ? -0.05 : 0.06, 0.32 + i * 0.06, 0);
    coin.visible = false;
    addOutlineMesh(coin, outlineCtrl.material);
    parkingGroup.add(coin);
    potCoins.push(coin);
  }
  group.add(parkingGroup);

  // --- Corner 31 (Top-Right): Go-To-Jail Dual Red/Blue Police Beacon Post ---
  const cPolice = getTileGridCoord(GO_TO_JAIL_TILE);
  const policeTop = board.tileTopY[GO_TO_JAIL_TILE] ?? 0.45;
  const policeGroup = new THREE.Group();
  policeGroup.position.set(cPolice.x + 0.85, policeTop, cPolice.z - 0.85);
  const postMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.62, 8), poleMat);
  postMesh.position.y = 0.31;
  addOutlineMesh(postMesh, outlineCtrl.material);
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.14), jailBaseMat);
  lightBar.position.y = 0.64;
  addOutlineMesh(lightBar, outlineCtrl.material);
  const sirenRedMat = new THREE.MeshBasicMaterial({ color: '#FF4D5E', toneMapped: false });
  const sirenBlueMat = new THREE.MeshBasicMaterial({ color: '#4DA6FF', toneMapped: false });
  const sirenDome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), sirenRedMat);
  sirenDome.position.set(-0.12, 0.72, 0);
  addOutlineMesh(sirenDome, outlineCtrl.material);
  const sirenBlueDome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), sirenBlueMat);
  sirenBlueDome.position.set(0.12, 0.72, 0);
  addOutlineMesh(sirenBlueDome, outlineCtrl.material);
  policeGroup.add(postMesh, lightBar, sirenDome, sirenBlueDome);
  group.add(policeGroup);

  return {
    group,
    syncBoardState: (state: GameState | null) => {
      if (!state) {
        for (const slot of propertySlots.values()) {
          slot.root.visible = false;
        }
        potCoins.forEach((c) => (c.visible = false));
        return;
      }

      const colorByPlayer = new Map<string, string>();
      for (const p of state.players) {
        colorByPlayer.set(p.id, PLAYER_COLORS[p.color]?.hex ?? DOODLE_PALETTE.pink);
      }

      for (const slot of propertySlots.values()) {
        const ps = state.properties[slot.tileId];
        if (!ps) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        slot.flagMat.color.set(colorByPlayer.get(ps.ownerId) ?? DOODLE_PALETTE.pink);
        slot.flagGroup.rotation.z = ps.mortgaged ? -0.45 : 0;
        slot.mortgageBadge.visible = ps.mortgaged;
        const propDef = getPropertyAt(slot.tileId);
        slot.monopolyStar.visible = Boolean(
          propDef?.kind === 'street' && propDef.groupId && ownsFullGroup(state, ps.ownerId, propDef.groupId),
        );

        const level = Math.min(5, Math.max(0, ps.houses));
        if (level > slot.level && level > 0) slot.popTimer = 0.75;
        slot.level = level;

        for (let i = 0; i < 5; i++) {
          const built = slot.buildingLevels[i];
          if (built) built.visible = i === level - 1;
        }
        if (level > 0 && !slot.buildingLevels[level - 1]) {
          const built = buildBuildingLevel(level, buildingMats);
          built.visible = true;
          slot.buildingAnchor.add(built);
          slot.buildingLevels[level - 1] = built;
        }
      }

      // Show dynamic stack of coins in the Free Parking pot
      const coinsLit = state.parkingPot <= 0 ? 0 : Math.min(5, Math.max(1, Math.ceil(state.parkingPot / 1000)));
      potCoins.forEach((c, idx) => {
        c.visible = idx < coinsLit;
      });
    },
    animateHousePop: (tileId: number) => {
      const slot = propertySlots.get(tileId);
      if (slot) slot.popTimer = 0.85;
    },
    updateIdle: (elapsedSec: number, reducedMotion: boolean) => {
      const amp = reducedMotion ? 0.15 : 1;
      for (const slot of propertySlots.values()) {
        if (!slot.root.visible) continue;
        slot.flagGroup.rotation.y = Math.sin(elapsedSec * 2.3 + slot.tileId * 0.4) * 0.22 * amp;
        if (slot.monopolyStar.visible) {
          slot.monopolyStar.rotation.y = elapsedSec * 2.6 * amp;
          slot.monopolyStar.position.y = 0.56 + Math.sin(elapsedSec * 3.8 + slot.tileId) * 0.03 * amp;
        }
        if (slot.popTimer > 0) {
          slot.popTimer = Math.max(0, slot.popTimer - 0.016);
          const progress = 1 - slot.popTimer / 0.85;
          const elastic =
            progress < 0.35
              ? 0.25 + (progress / 0.35) * 1.02
              : 1 + Math.sin((progress - 0.35) * Math.PI * 3.5) * (1 - progress) * 0.28;
          slot.buildingAnchor.scale.set(elastic, elastic, elastic);
          slot.buildingAnchor.rotation.y = Math.sin(slot.popTimer * Math.PI * 2) * 0.14 * amp;
        } else {
          slot.buildingAnchor.scale.set(1, 1, 1);
          slot.buildingAnchor.rotation.y = 0;
        }
        const active = slot.buildingLevels[slot.level - 1];
        if (active) {
          const beacon = active.userData.beacon as THREE.Mesh | undefined;
          if (beacon) {
            const bs = 1 + Math.sin(elapsedSec * 5.4 + slot.tileId) * 0.22 * amp;
            beacon.scale.setScalar(bs);
          }
          const finial = active.userData.finial as THREE.Mesh | undefined;
          if (finial) finial.rotation.y = elapsedSec * 1.8 * amp;
        }
      }
      const flash = Math.sin(elapsedSec * 7.5);
      sirenDome.scale.setScalar(1 + Math.max(0, flash) * 0.22 * amp);
      sirenBlueDome.scale.setScalar(1 + Math.max(0, -flash) * 0.22 * amp);
      parkingGroup.rotation.y = Math.sin(elapsedSec * 1.1) * 0.12 * amp;
    },
  };
}
