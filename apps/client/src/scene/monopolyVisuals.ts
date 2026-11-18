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
  housesGroup: THREE.Group;
  houseMeshes: THREE.Group[];
  hotelMesh: THREE.Group;
  popTimer: number;
}

function buildDoodleHouse(
  bodyMat: THREE.Material,
  roofMat: THREE.Material,
  outlineMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.2 * scale, 0.22 * scale), bodyMat);
  base.position.y = 0.1 * scale;
  base.castShadow = true;
  addOutlineMesh(base, outlineMat);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.2 * scale, 0.16 * scale, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.27 * scale;
  roof.castShadow = true;
  addOutlineMesh(roof, outlineMat);

  g.add(base, roof);
  return g;
}

function buildDoodleHotel(outlineMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.coral });
  const roofMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.yellow });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.32), bodyMat);
  body.position.y = 0.17;
  body.castShadow = true;
  addOutlineMesh(body, outlineMat);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.2, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.44;
  addOutlineMesh(roof, outlineMat);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), roofMat);
  star.position.y = 0.59;
  addOutlineMesh(star, outlineMat);

  g.add(body, roof, star);
  return g;
}

/**
 * Builds 3D Monopoly visual layers cleanly anchored outside tile centers:
 * - Corner landmarks (Jail bars @26, Free Parking coin pot @51, Police Siren @76)
 * - Ownership flags, mortgage emblems, and 1..4 Houses / 5 Hotel on owned tiles
 */
export function buildMonopolyVisuals(
  board: BoardVisuals,
  outlineCtrl: DoodleOutlineController,
): MonopolyVisuals {
  const group = new THREE.Group();
  const propertySlots = new Map<number, PropertyVisualSlot>();

  const houseWallMat = createDoodleToonMaterial({ color: '#FFFDF7' });
  const houseRoofMat = createDoodleToonMaterial({ color: '#2FBE86' });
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

    // Owner pennant flag tucked in front-left outer corner of rectangular Monopoly card
    const flagGroup = new THREE.Group();
    flagGroup.position.set(-0.27, 0, 0.57);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.44, 6), poleMat);
    pole.position.y = 0.22;
    addOutlineMesh(pole, outlineCtrl.material);

    const flagMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.pink });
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

    // 1-4 Doodle Houses tucked cleanly inside the colored top header band (-Z facing center)
    const housesGroup = new THREE.Group();
    housesGroup.position.set(0, 0, -0.57);
    const houseMeshes: THREE.Group[] = [];
    for (let h = 0; h < 4; h++) {
      const hm = buildDoodleHouse(houseWallMat, houseRoofMat, outlineCtrl.material, 0.62);
      hm.position.set(-0.255 + h * 0.17, 0, 0);
      hm.visible = false;
      housesGroup.add(hm);
      houseMeshes.push(hm);
    }

    const hotelMesh = buildDoodleHotel(outlineCtrl.material);
    hotelMesh.scale.setScalar(0.78);
    hotelMesh.position.set(0, 0, 0);
    hotelMesh.visible = false;
    housesGroup.add(hotelMesh);

    root.add(flagGroup, mortgageBadge, housesGroup);
    group.add(root);

    propertySlots.set(prop.tileId, {
      tileId: prop.tileId,
      root,
      flagMat,
      flagGroup,
      monopolyStar,
      mortgageBadge,
      housesGroup,
      houseMeshes,
      hotelMesh,
      popTimer: 0,
    });
  }

  // --- Corner 26 (Bottom-Left): Jail Cage Corner Pillar ---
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

  // --- Corner 51 (Top-Left): Free Parking Golden Coin Pot ---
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
    coin.position.set((i % 2 === 0 ? -0.05 : 0.06), 0.32 + i * 0.06, 0);
    coin.visible = false;
    addOutlineMesh(coin, outlineCtrl.material);
    parkingGroup.add(coin);
    potCoins.push(coin);
  }
  group.add(parkingGroup);

  // --- Corner 76 (Top-Right): Go-To-Jail Siren Post ---
  const cPolice = getTileGridCoord(GO_TO_JAIL_TILE);
  const policeTop = board.tileTopY[GO_TO_JAIL_TILE] ?? 0.45;
  const policeGroup = new THREE.Group();
  policeGroup.position.set(cPolice.x + 0.85, policeTop, cPolice.z - 0.85);
  const postMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.56, 8), poleMat);
  postMesh.position.y = 0.28;
  addOutlineMesh(postMesh, outlineCtrl.material);
  const sirenMat = createDoodleToonMaterial({ color: DOODLE_PALETTE.coral });
  const sirenDome = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), sirenMat);
  sirenDome.position.y = 0.62;
  addOutlineMesh(sirenDome, outlineCtrl.material);
  policeGroup.add(postMesh, sirenDome);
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

        const isHotel = ps.houses >= 5;
        slot.hotelMesh.visible = isHotel;
        for (let h = 0; h < 4; h++) {
          slot.houseMeshes[h].visible = !isHotel && h < ps.houses;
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
      if (slot) {
        slot.popTimer = 0.65;
      }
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
          const s = 1 + Math.sin(slot.popTimer * Math.PI * 3) * 0.28;
          slot.housesGroup.scale.set(s, s, s);
        } else {
          slot.housesGroup.scale.set(1, 1, 1);
        }
      }
      sirenDome.scale.setScalar(1 + Math.sin(elapsedSec * 5.2) * 0.1 * amp);
      parkingGroup.rotation.y = Math.sin(elapsedSec * 1.1) * 0.12 * amp;
    },
  };
}
