import * as THREE from 'three';
import { createOutlineController, type DoodleOutlineController } from './doodleMaterials.js';
import { buildBuildingLevel, createBuildingMats, type BuildingMats } from './monopolyVisuals.js';

/**
 * Renders the same 3D buildings used on the board (cottage -> duplex -> townhouse -> tower -> grand hotel)
 * into small cached PNG data-URLs so HTML modals (buy / inspect / build) can show a real 3D preview
 * without owning extra live WebGL contexts.
 */
const SIZE = 192;
const cache = new Map<number, string>();
let failed = false;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let outlineCtrl: DoodleOutlineController | null = null;
let mats: BuildingMats | null = null;

function ensureStage(): boolean {
  if (renderer) return true;
  if (failed) return false;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    scene.add(
      new THREE.HemisphereLight('#FFFDF9', '#E6D4BA', 1.3),
      Object.assign(new THREE.DirectionalLight('#FFF6E3', 1.2), { position: new THREE.Vector3(3, 5, 4) }),
      Object.assign(new THREE.DirectionalLight('#DCEBFF', 0.5), { position: new THREE.Vector3(-3, 2.5, -3) }),
    );
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.82, 0.1, 32),
      new THREE.MeshToonMaterial({ color: '#FFF8E8' }),
    );
    plinth.position.y = -0.05;
    scene.add(plinth);
    outlineCtrl = createOutlineController(0.028);
    mats = createBuildingMats(outlineCtrl.material);
    return true;
  } catch {
    failed = true;
    renderer = null;
    return false;
  }
}

/** Returns a data-URL PNG of the building for the given level (1..5), or '' when WebGL is unavailable. */
export function getBuildingSnapshot(level: number): string {
  const lv = Math.max(1, Math.min(5, Math.round(level)));
  const hit = cache.get(lv);
  if (hit !== undefined) return hit;
  if (!ensureStage() || !renderer || !scene || !camera || !mats) return '';
  try {
    const building = buildBuildingLevel(lv, mats);
    building.rotation.y = -0.6;
    scene.add(building);
    const box = new THREE.Box3().setFromObject(building);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(0.8, size.y);
    const dist = Math.max(2.6, height * 2.6 + size.x);
    camera.position.set(dist * 0.55, height * 0.75 + 0.5, dist);
    camera.lookAt(0, height * 0.45, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    scene.remove(building);
    building.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !m.geometry.userData?.shared) m.geometry.dispose();
    });
    cache.set(lv, url);
    return url;
  } catch {
    cache.set(lv, '');
    return '';
  }
}

export const BUILDING_LEVEL_NAMES: Record<number, { en: string; id: string }> = {
  1: { en: 'Cottage', id: 'Rumah Kecil' },
  2: { en: 'Duplex Villa', id: 'Vila Duplex' },
  3: { en: 'Townhouse', id: 'Ruko 3 Lantai' },
  4: { en: 'Skyscraper', id: 'Gedung Tinggi' },
  5: { en: 'Grand Hotel', id: 'Hotel Megah' },
};

/** HTML for a single 3D building thumbnail card. */
export function renderBuildingThumbHtml(level: number, en: boolean, highlight = false, caption?: string): string {
  const url = getBuildingSnapshot(level);
  const name = BUILDING_LEVEL_NAMES[Math.max(1, Math.min(5, level))];
  const label = caption ?? `Lv.${level} ${en ? name.en : name.id}`;
  return `<figure class="bldg-thumb${highlight ? ' is-highlight' : ''}">
    ${url ? `<img src="${url}" alt="${label}" width="72" height="72" draggable="false" />` : '<div class="bldg-thumb-fallback"></div>'}
    <figcaption>${label}</figcaption>
  </figure>`;
}
