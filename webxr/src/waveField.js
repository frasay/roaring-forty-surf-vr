import * as THREE from 'three';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function posMod(a, m) {
  return ((a % m) + m) % m;
}

export const NUM_SET_WAVES = 4;

/**
 * Roaring Forty — Jacks Point, Timaru (South Island NZ) Glassy Hollow Point Break:
 * - Deep Southern Ocean (16m) surging sharply onto a dark South Canterbury basalt boulder reef (1.15m)
 * - Concave offshore-groomed right-hand point peel supporting a dedicated parametric 3D glass barrel arch
 * - Bit-for-bit parity with OCEAN_VERTEX_SHADER, OCEAN_FRAGMENT_SHADER, and the 3D barrel arch geometry
 */
export class WaveField {
  constructor(settings) {
    this.settings = settings;
    this.simTime = 8.6;

    this.baseWaveHeight = 2.90;
    this.waveSpeed = 6.10;
    this.setPeriod = 64.0;
    this.waveSpacing = 13.4;
    this.zSpawn = -86.0;
    this.zFadeOut = 232.0;

    this.reefOriginX = 24.0;
    this.reefOriginZ = -14.0;
    this.reefSlope = 0.66;

    // Offshore Canterbury nor'wester-groomed 3-swell Southern Ocean corduroy
    this.swellAmp1 = 0.18;
    this.swellAmp2 = 0.10;
    this.swellAmp3 = 0.055;

    this._uniforms = null;
    if (this.settings) {
      this.settings.onChange(() => this.pushUniforms());
    }
  }

  get breakDirection() {
    return this.settings ? this.settings.breakDirection : 1.0;
  }

  get heightScale() {
    return this.settings ? this.settings.getWaveHeightScale() : 1.00;
  }

  get steepness() {
    return this.settings && this.settings.getWaveSteepness ? this.settings.getWaveSteepness() : 1.18;
  }

  bindUniforms(uniforms) {
    this._uniforms = uniforms;
    this.pushUniforms();
  }

  pushUniforms() {
    if (!this._uniforms) return;
    this._uniforms.u_time.value = this.simTime;
    this._uniforms.u_break_dir.value = this.breakDirection;
    this._uniforms.u_base_height.value = this.baseWaveHeight * this.heightScale;
    this._uniforms.u_steepness.value = this.steepness;
    this._uniforms.u_wave_speed.value = this.waveSpeed;
    this._uniforms.u_set_period.value = this.setPeriod;
    this._uniforms.u_wave_spacing.value = this.waveSpacing;
    this._uniforms.u_z_spawn.value = this.zSpawn;
    this._uniforms.u_z_fade_out.value = this.zFadeOut;
    this._uniforms.u_reef_origin.value.set(this.reefOriginX, this.reefOriginZ);
    this._uniforms.u_reef_slope.value = this.reefSlope;
    this._uniforms.u_swell_amps.value.set(this.swellAmp1, this.swellAmp2, this.swellAmp3);
  }

  step(delta) {
    this.simTime += delta;
    if (this._uniforms) {
      this._uniforms.u_time.value = this.simTime;
    }
    if (this.settings) {
      this.settings.nextWaveEta = this.getNextWaveEtaAtLineup();
    }
  }

  _jacksPointState(z) {
    const dz = z - this.reefOriginZ;
    // Concave basalt reef ledge that bows gently into the Southern Ocean bay for long hollow tubes
    const dzNorm = clamp(dz / 215.0, 0.0, 1.2);
    const reefBend = 14.0 * dzNorm * dzNorm;
    const hollowShelf = Math.exp(-Math.pow((dz - 65.0) / 52.0, 2.0));
    const bxPeel = (this.reefOriginX - 5.0) - dz / this.reefSlope - reefBend;
    return { dz, hollowShelf, bxPeel };
  }

  /**
   * South Island dark basalt boulder reef depth (meters):
   * Deep Southern Ocean (16.0m) -> sharp dark basalt reef shelf (1.15m).
   */
  sampleReefDepth(worldX, worldZ) {
    const bx = worldX * this.breakDirection;
    const { dz, hollowShelf, bxPeel } = this._jacksPointState(worldZ);
    const across = bx - bxPeel;
    const shelfMask = smoothstep(-22.0, 9.0, across) * smoothstep(-26.0, 14.0, dz);
    const baseDepth = lerp(16.0, 1.30, shelfMask);
    return clamp(baseDepth - hollowShelf * 0.18 * shelfMask, 1.10, 16.5);
  }

  /**
   * Returns active wave barrel parameters for both the 3D parametric glass tube mesh
   * and SupBoard's green-room barrel detection.
   */
  getActiveBarrelWaves(t = this.simTime) {
    const bdir = this.breakDirection;
    const effHeight = this.baseWaveHeight * this.heightScale;
    const waves = [];
    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(t - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;
      const entryEnv = smoothstep(this.zSpawn + 6.0, this.zSpawn + 24.0, zCrest);
      const exitEnv = 1.0 - smoothstep(this.zFadeOut - 34.0, this.zFadeOut, zCrest);
      const lifeEnv = entryEnv * exitEnv;
      const { dz, hollowShelf, bxPeel } = this._jacksPointState(zCrest);
      const shoal = smoothstep(-22.0, 16.0, dz);
      const env = lifeEnv * shoal;
      if (env > 0.12 && zCrest > -24.0 && zCrest < this.zFadeOut - 10.0) {
        const tubeHeight = effHeight * env * (1.0 + 0.12 * hollowShelf);
        waves.push({
          index: i,
          zCrest,
          bxPeel,
          peelX: bxPeel * bdir,
          bdir,
          env,
          tubeHeight,
          hollowShelf,
        });
      }
    }
    return waves;
  }

  /**
   * Checks whether a board at (worldX, worldZ) is tucked inside the glowing green room
   * underneath the overarching parametric barrel lip.
   */
  sampleBarrelZone(worldX, worldZ, t = this.simTime) {
    const bdir = this.breakDirection;
    const bx = worldX * bdir;
    const waves = this.getActiveBarrelWaves(t);
    for (const w of waves) {
      const p = bx - w.bxPeel; // p > 0 is behind the pitching lip (inside the tube!)
      const dz = worldZ - w.zCrest;
      const tubeReach = clamp(w.tubeHeight * 1.42, 2.6, 6.2);
      if (p > -1.5 && p < 22.0 && dz > -0.8 && dz < tubeReach) {
        return { inBarrel: true, barrelDepth: clamp((p + 1.5) / 14.0, 0.0, 1.0), wave: w };
      }
    }
    return { inBarrel: false, barrelDepth: 0.0, wave: null };
  }

  evaluateRaw(worldX, worldZ, t = this.simTime) {
    const bdir = this.breakDirection;
    const bx = worldX * bdir;
    const effHeight = this.baseWaveHeight * this.heightScale;
    const steep = this.steepness;
    const sizeStretch = clamp(effHeight / 2.8, 0.78, 1.78);

    const ph1 = worldZ * 0.088 + bx * 0.020 - t * 0.78;
    const ph2 = worldZ * 0.158 - bx * 0.068 - t * 1.12;
    const ph3 = worldZ * 0.246 + bx * 0.112 + t * 1.40;
    let h =
      Math.sin(ph1) * this.swellAmp1 +
      Math.sin(ph2) * this.swellAmp2 +
      Math.sin(ph3) * this.swellAmp3;

    let foam = 0.0;
    let faceEnergy = 0.0;

    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(t - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;

      const { dz, hollowShelf, bxPeel } = this._jacksPointState(zCrest);

      const crestWobble = Math.sin(bx * 0.046 - t * 0.34 + i * 1.8) * 0.56;
      const wrapOffset = clamp((bx - (bxPeel - 5.0)) * 0.042, -4.6, 4.6) + crestWobble;
      const localZCrest = zCrest - wrapOffset;
      const u = worldZ - localZCrest;

      if (u < -68.0 || u > 58.0) continue;

      const entryEnv = smoothstep(this.zSpawn + 6.0, this.zSpawn + 24.0, zCrest);
      const exitEnv = 1.0 - smoothstep(this.zFadeOut - 34.0, this.zFadeOut, zCrest);
      const lifeEnv = entryEnv * exitEnv;
      if (lifeEnv <= 0.001) continue;

      const shoal = smoothstep(-34.0, 12.0, dz);
      const p = bx - bxPeel;
      const crestSpill = smoothstep(-2.4, 8.2, p) * shoal;
      const pocket = Math.exp(-Math.pow((p + 4.2) / (14.4 * sizeStretch), 2.0)) * shoal;
      const shoulderEnv = smoothstep(-136.0, -16.0, p);

      const sectionPulse = (1.0 + 0.07 * Math.sin(bx * 0.088 - t * 0.54 + i * 2.1) * shoal) * (1.0 + 0.12 * hollowShelf);
      let lineAmp = lerp(0.54, 1.0, shoulderEnv) * sectionPulse;
      lineAmp += 0.20 * pocket;
      lineAmp = lerp(lineAmp, 0.82, crestSpill * 0.58);
      const waveAmp = effHeight * lerp(0.50, 1.0, shoal) * lineAmp * lifeEnv;

      let wFront = (lerp(9.2, 6.0, shoal) * sizeStretch) / steep;
      wFront = lerp(wFront, (5.3 * sizeStretch) / steep, pocket * 0.56);
      const wBack = 14.8 * sizeStretch;
      const width = lerp(wBack, wFront, smoothstep(-3.2, 3.2, u));

      const crestBell = Math.exp(-Math.pow(u / width, 2.0));
      const troughDepth = 0.24 * clamp(steep, 0.98, 1.40);
      const trough = -troughDepth * shoal * Math.exp(-Math.pow((u - 1.42 * wFront) / (0.92 * wFront), 2.0));
      const peakLift = (0.13 * steep) * pocket * Math.exp(-Math.pow((u - 0.22 * sizeStretch) / (2.0 * sizeStretch / steep), 2.0));
      const faceRib = Math.sin(bx * 0.21 - u * 0.34 + t * 1.28) * 0.042 * crestBell * shoal;

      h += waveAmp * (crestBell + trough + peakLift) + faceRib;

      // Keep the inside barrel floor clean & glassy so the parametric 3D glass arch frames the green room!
      const foamWidth = (1.30 * sizeStretch) / Math.sqrt(steep);
      const topBand = Math.exp(-Math.pow((u - 0.36 * sizeStretch / steep) / foamWidth, 2.0));
      const spillFoam = smoothstep(2.0, 12.0, p) * (1.0 - smoothstep(18.0, 40.0, p)) * topBand * shoal * 0.82;
      const trailLace = smoothstep(8.0, 22.0, p) * shoal * Math.exp(-Math.pow((u - 1.20 * sizeStretch / steep) / (foamWidth * 1.35), 2.0)) * 0.42;
      foam = Math.max(foam, Math.max(spillFoam, trailLace) * lifeEnv);

      const onFrontFace = smoothstep(-1.1, 1.7, u) * (1.0 - smoothstep(wFront * 1.12, wFront * 1.90, u));
      const cleanFace = (1.0 - crestSpill * 0.10) * onFrontFace * shoal * lifeEnv * lineAmp;
      faceEnergy = Math.max(faceEnergy, cleanFace);
    }

    return {
      height: h,
      foam: clamp(foam, 0.0, 1.0),
      faceEnergy: clamp(faceEnergy, 0.0, 1.0),
      waterDepth: this.sampleReefDepth(worldX, worldZ),
    };
  }

  sampleHeight(worldX, worldZ, t = this.simTime) {
    return this.evaluateRaw(worldX, worldZ, t).height;
  }

  sampleFull(worldX, worldZ, t = this.simTime) {
    const center = this.evaluateRaw(worldX, worldZ, t);
    const eps = 0.45;
    const hx = this.evaluateRaw(worldX + eps, worldZ, t).height;
    const hz = this.evaluateRaw(worldX, worldZ + eps, t).height;
    const dhdx = (hx - center.height) / eps;
    const dhdz = (hz - center.height) / eps;
    const normal = new THREE.Vector3(-dhdx, 1.0, -dhdz).normalize();
    const bdir = this.breakDirection;
    const waterVelocity = new THREE.Vector3(
      -bdir * this.waveSpeed * 0.25 * center.faceEnergy,
      0.0,
      0.35 + this.waveSpeed * (0.48 * center.faceEnergy + 0.65 * center.foam)
    );
    return {
      height: center.height,
      normal,
      foam: center.foam,
      faceEnergy: center.faceEnergy,
      waterVelocity,
      waterDepth: center.waterDepth,
    };
  }

  getActivePeelPoints(t = this.simTime) {
    const bdir = this.breakDirection;
    const effHeight = this.baseWaveHeight * this.heightScale;
    const points = [];
    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(t - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;
      if (zCrest < -30.0 || zCrest > this.zFadeOut - 8.0) continue;
      const { dz, bxPeel } = this._jacksPointState(zCrest);
      const shoal = smoothstep(-34.0, 12.0, dz);
      const exitEnv = 1.0 - smoothstep(this.zFadeOut - 34.0, this.zFadeOut, zCrest);
      const env = shoal * exitEnv;
      if (env > 0.14) {
        points.push({ x: bxPeel * bdir, z: zCrest, height: effHeight * env, env });
      }
    }
    return points;
  }

  getLineupSpawnPosition() {
    const wx = (this.reefOriginX - 10.0) * this.breakDirection;
    const wz = this.reefOriginZ - 4.0;
    const wy = this.sampleHeight(wx, wz, this.simTime);
    return new THREE.Vector3(wx, wy, wz);
  }

  getNextWaveEtaAtLineup() {
    const targetZ = -14.0;
    let bestEta = 99.0;
    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(this.simTime - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;
      if (zCrest <= targetZ + 2.0) {
        const eta = (targetZ - zCrest) / this.waveSpeed;
        if (eta >= 0.0 && eta < bestEta) bestEta = eta;
      }
    }
    return bestEta > 90.0 ? 0.0 : bestEta;
  }
}
