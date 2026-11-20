import * as THREE from 'three';

export type CameraMode = 'showcase' | 'overview' | 'follow' | 'challenge' | 'victory';

export class DoodleCameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly currentTarget = new THREE.Vector3(0, 0, 2);
  private readonly desiredTarget = new THREE.Vector3(0, 0, 2);
  private readonly followTarget = new THREE.Vector3(0, 0, 2);
  private readonly tmpDesiredPos = new THREE.Vector3();
  private mode: CameraMode = 'showcase';
  private shakeTime = 0;
  private cinematicTime = 0;
  private cinematicDuration = 1.9;
  private readonly cinematicTarget = new THREE.Vector3();
  private shakeDuration = 0.25;
  private shakeIntensity = 0.28;
  private victoryOrbitAngle = 0;
  private showcaseOrbitAngle = 0.35;

  // User drag-orbit & wheel-zoom offsets (bounded for tabletop comfort)
  private userYaw = 0;
  private userPitch = 0;
  private userZoom = 1;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 110);
    this.camera.position.set(0, 17, 13.5);
    this.camera.lookAt(this.currentTarget);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // Slightly widen FOV on narrow portrait phones so board edges stay clear
    this.camera.fov = aspect < 0.78 ? 50 : aspect < 1.0 ? 46 : 42;
    this.camera.updateProjectionMatrix();
  }

  public setFollowPoint(pos: THREE.Vector3): void {
    this.followTarget.copy(pos);
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'victory') {
      this.victoryOrbitAngle = 0;
    }
    if (mode === 'challenge') {
      this.userYaw *= 0.25;
      this.userPitch *= 0.25;
    }
  }

  public addOrbitDelta(dxPx: number, dyPx: number): void {
    this.userYaw = THREE.MathUtils.clamp(this.userYaw - dxPx * 0.0045, -0.68, 0.68);
    this.userPitch = THREE.MathUtils.clamp(this.userPitch + dyPx * 0.0032, -0.22, 0.28);
  }

  public addZoomDelta(deltaY: number): void {
    this.userZoom = THREE.MathUtils.clamp(this.userZoom + deltaY * 0.0008, 0.72, 1.38);
  }

  public resetUserOrbit(): void {
    this.userYaw = 0;
    this.userPitch = 0;
    this.userZoom = 1;
  }

  public triggerShake(durationSec = 0.25, intensity = 0.26): void {
    this.shakeTime = durationSec;
    this.shakeDuration = durationSec;
    this.shakeIntensity = intensity;
  }

  /** Short cinematic low-angle orbit around a world point (e.g. when a grand hotel is built). */
  public playCinematic(target: THREE.Vector3, durationSec = 1.9): void {
    this.cinematicTarget.copy(target);
    this.cinematicTime = durationSec;
    this.cinematicDuration = durationSec;
  }

  public isCinematicActive(): boolean {
    return this.cinematicTime > 0;
  }

  public update(dtSec: number, elapsedSec: number, reducedMotion: boolean): void {
    if (reducedMotion) this.cinematicTime = 0;
    if (this.cinematicTime > 0) {
      this.cinematicTime = Math.max(0, this.cinematicTime - dtSec);
      const prog = 1 - this.cinematicTime / this.cinematicDuration;
      const ease = Math.sin(prog * Math.PI); // 0 -> 1 -> 0 so the move blends in and out
      const angle = -0.9 + prog * 1.9;
      const dist = THREE.MathUtils.lerp(9.6, 4.6, ease);
      const height = THREE.MathUtils.lerp(13.2, 3.4, ease);
      this.desiredTarget.set(this.cinematicTarget.x, 0.5 + ease * 0.7, this.cinematicTarget.z);
      this.currentTarget.lerp(this.desiredTarget, 1 - Math.exp(-dtSec / 0.12));
      this.tmpDesiredPos.set(
        this.currentTarget.x + Math.sin(angle) * dist,
        this.currentTarget.y + height,
        this.currentTarget.z + Math.cos(angle) * dist,
      );
      this.camera.position.lerp(this.tmpDesiredPos, 1 - Math.exp(-dtSec / 0.14));
      this.camera.lookAt(this.currentTarget);
      return;
    }
    const aspectPullback = this.camera.aspect < 0.85 ? 1.24 : 1.0;

    let baseDist = 14.2 * aspectPullback;
    let baseHeight = 20.2 * aspectPullback;

    if (this.mode === 'showcase') {
      this.desiredTarget.set(-1.4, 0.4, 0.6);
      this.showcaseOrbitAngle += dtSec * (reducedMotion ? 0.04 : 0.14);
      baseDist = 20.8 * aspectPullback;
      baseHeight = 16.8 * aspectPullback;
    } else if (this.mode === 'overview') {
      this.desiredTarget.set(0, 0, 0.85);
      baseDist = 20.4 * aspectPullback;
      baseHeight = 30.0 * aspectPullback;
    } else if (this.mode === 'follow') {
      const zBias = this.followTarget.z > 6 ? 0.9 : 0.35;
      this.desiredTarget.set(
        THREE.MathUtils.clamp(this.followTarget.x * 0.84, -9.0, 9.0),
        0.25,
        THREE.MathUtils.clamp(this.followTarget.z * 0.84 + zBias, -9.0, 9.4),
      );
      baseDist = 9.6 * aspectPullback;
      baseHeight = 13.2 * aspectPullback;
    } else if (this.mode === 'challenge') {
      this.desiredTarget.copy(this.followTarget);
      baseDist = (10.2 / 1.15) * aspectPullback;
      baseHeight = (14.4 / 1.15) * aspectPullback;
    } else if (this.mode === 'victory') {
      this.desiredTarget.copy(this.followTarget);
      this.victoryOrbitAngle += dtSec * (reducedMotion ? 0.15 : 0.65);
      baseDist = 7.4;
      baseHeight = 6.2;
    }

    const damping = this.mode === 'follow' ? 0.25 : 0.32;
    const alpha = 1 - Math.exp(-dtSec / damping);
    this.currentTarget.lerp(this.desiredTarget, alpha);

    const swayAmt = reducedMotion ? 0 : 0.22;
    const swayX = Math.sin(elapsedSec * 0.45) * swayAmt;
    const swayY = Math.cos(elapsedSec * 0.35) * swayAmt * 0.5;

    let desiredCamX: number;
    let desiredCamY: number;
    let desiredCamZ: number;

    if (this.mode === 'victory') {
      desiredCamX = this.currentTarget.x + Math.sin(this.victoryOrbitAngle) * baseDist;
      desiredCamZ = this.currentTarget.z + Math.cos(this.victoryOrbitAngle) * baseDist;
      desiredCamY = this.currentTarget.y + baseHeight;
    } else if (this.mode === 'showcase') {
      const orbit = this.showcaseOrbitAngle + this.userYaw;
      const distZ = baseDist * this.userZoom;
      desiredCamX = this.currentTarget.x + Math.sin(orbit) * distZ;
      desiredCamZ = this.currentTarget.z + Math.cos(orbit) * distZ;
      desiredCamY = this.currentTarget.y + baseHeight * (1 + this.userPitch);
    } else {
      const radiusHoriz = baseDist * this.userZoom;
      const yaw = this.userYaw;
      desiredCamX = this.currentTarget.x + Math.sin(yaw) * radiusHoriz + swayX;
      desiredCamZ = this.currentTarget.z + Math.cos(yaw) * radiusHoriz;
      desiredCamY = this.currentTarget.y + baseHeight * this.userZoom * (1 + this.userPitch) + swayY;
    }

    this.tmpDesiredPos.set(desiredCamX, desiredCamY, desiredCamZ);
    this.camera.position.lerp(this.tmpDesiredPos, alpha);

    if (this.shakeTime > 0 && !reducedMotion) {
      this.shakeTime = Math.max(0, this.shakeTime - dtSec);
      const ratio = this.shakeTime / this.shakeDuration;
      const amp = this.shakeIntensity * ratio;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp * 0.7;
    }

    this.camera.lookAt(this.currentTarget);
  }
}
