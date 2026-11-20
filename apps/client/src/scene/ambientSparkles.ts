import * as THREE from 'three';

/** Soft drifting golden motes above the tabletop for a living, magical atmosphere. */
export class AmbientSparkles {
  public readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly speeds: Float32Array;
  private readonly phases: Float32Array;
  private readonly count: number;
  private readonly material: THREE.PointsMaterial;
  private readonly sprite: THREE.CanvasTexture;

  constructor(count = 70) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    this.phases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) this.respawn(i, true);

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,248,210,1)');
    grad.addColorStop(0.35, 'rgba(255,210,90,0.65)');
    grad.addColorStop(1, 'rgba(255,200,60,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    this.sprite = new THREE.CanvasTexture(canvas);
    this.sprite.colorSpace = THREE.SRGBColorSpace;

    this.material = new THREE.PointsMaterial({
      map: this.sprite,
      size: 0.32,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  private respawn(i: number, randomHeight: boolean): void {
    this.positions[i * 3] = (Math.random() - 0.5) * 24;
    this.positions[i * 3 + 1] = randomHeight ? Math.random() * 6 : 0.4;
    this.positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
    this.speeds[i] = 0.12 + Math.random() * 0.22;
    this.phases[i] = Math.random() * Math.PI * 2;
  }

  public update(dtSec: number, elapsedSec: number, reducedMotion: boolean): void {
    this.points.visible = !reducedMotion;
    if (reducedMotion) return;
    for (let i = 0; i < this.count; i += 1) {
      this.positions[i * 3 + 1] += this.speeds[i] * dtSec;
      this.positions[i * 3] += Math.sin(elapsedSec * 0.6 + this.phases[i]) * 0.12 * dtSec;
      this.positions[i * 3 + 2] += Math.cos(elapsedSec * 0.5 + this.phases[i]) * 0.12 * dtSec;
      if (this.positions[i * 3 + 1] > 6.5) this.respawn(i, false);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = 0.65 + Math.sin(elapsedSec * 1.7) * 0.15;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
    this.sprite.dispose();
  }
}
