import { BOARD_QUIVER, getBoardSpec } from './boardQuiver.js';

/**
 * Roaring Forty — SURF VR Settings (Jacks Point, Timaru, South Island NZ):
 * - 4 glassy hollow Southern Ocean barrel presets (2.2m -> 5.0m)
 * - Right-Hander default peeling over dark South Canterbury basalt reef
 * - 10-board universal SURF VR quiver (defaults to 6'6" Step-Up Quad)
 */
export const WAVE_PRESETS = [
  { name: 'Curio Bay (2.2m)', scale: 0.72, steepness: 1.06 },
  { name: 'Catlins Bombora (3.1m)', scale: 1.00, steepness: 1.16 },
  { name: 'Sou\'west Swell (4.2m)', scale: 1.35, steepness: 1.22 },
  { name: 'Roaring 40s Bomb (5.6m)', scale: 1.80, steepness: 1.28 },
];

export class GameSettings {
  constructor() {
    this.wavePresetIndex = 1; // Jacks Point (2.9m) default
    this.breakDirection = 1.0; // +1 = Right-Hander
    this.carveSensitivity = 1.0;
    this.horizonTiltFactor = 0.0;
    this.soundEnabled = true;
    this.songEnabled = true;
    this.songTitle = 'Roaring Forty';

    this.rideState = 'OUT BACK';
    this.boardSpeedMps = 0.0;
    this.topSpeedMps = 0.0;
    this.currentRideTime = 0.0;
    this.bestRideTime = 0.0;
    this.currentRideDistance = 0.0;
    this.bestRideDistance = 0.0;
    this.wavesCaught = 0;
    this.nextWaveEta = 0.0;
    this.isVrActive = false;

    this.defaultBoardId = 'quad-66';
    this.selectedBoardId = this.defaultBoardId;
    this._listeners = [];
  }

  onChange(fn) {
    this._listeners.push(fn);
  }

  _emit() {
    for (const fn of this._listeners) fn(this);
  }

  getWavePreset() {
    return WAVE_PRESETS[this.wavePresetIndex] || WAVE_PRESETS[1];
  }

  getWavePresetName() {
    return this.getWavePreset().name;
  }

  getWaveHeightScale() {
    return this.getWavePreset().scale;
  }

  getWaveSteepness() {
    return this.getWavePreset().steepness;
  }

  cycleWavePreset() {
    this.wavePresetIndex = (this.wavePresetIndex + 1) % WAVE_PRESETS.length;
    this._emit();
  }

  toggleBreakDirection() {
    this.breakDirection *= -1.0;
    this._emit();
  }

  cycleCarveSensitivity() {
    const vals = [0.75, 1.0, 1.3, 1.65];
    const idx = vals.findIndex((v) => Math.abs(v - this.carveSensitivity) < 0.06);
    this.carveSensitivity = vals[(idx + 1) % vals.length];
    this._emit();
  }

  cycleHorizonTilt() {
    const vals = [0.0, 0.15, 0.30];
    const idx = vals.findIndex((v) => Math.abs(v - this.horizonTiltFactor) < 0.04);
    this.horizonTiltFactor = vals[(idx + 1) % vals.length];
    this._emit();
  }

  toggleSound() {
    this.soundEnabled = !this.soundEnabled;
    this._emit();
  }

  toggleSong() {
    this.songEnabled = !this.songEnabled;
    this._emit();
  }

  recordRideFinished() {
    if (this.currentRideTime > this.bestRideTime) this.bestRideTime = this.currentRideTime;
    if (this.currentRideDistance > this.bestRideDistance) this.bestRideDistance = this.currentRideDistance;
    this.currentRideTime = 0.0;
    this.currentRideDistance = 0.0;
  }

  getBoardSpec() {
    return getBoardSpec(this.selectedBoardId || this.defaultBoardId);
  }

  setBoardById(boardId) {
    if (!boardId || boardId === this.selectedBoardId) return;
    this.selectedBoardId = boardId;
    this._emit();
  }

  cycleBoard(dir = 1) {
    const idx = BOARD_QUIVER.findIndex((b) => b.id === this.selectedBoardId);
    const next = ((idx + dir) % BOARD_QUIVER.length + BOARD_QUIVER.length) % BOARD_QUIVER.length;
    this.selectedBoardId = BOARD_QUIVER[next].id;
    this._emit();
  }
}
