import assert from 'node:assert/strict';
import { GameSettings } from '../src/gameSettings.js';
import { WaveField } from '../src/waveField.js';
import { SupBoard } from '../src/supBoard.js';

function testCatlinsBomboraAndLongshoreCurrent() {
  const settings = new GameSettings();
  assert.equal(settings.breakDirection, 1.0, 'Expected Right-Hander default');
  assert.equal(settings.defaultBoardId, 'quad-66', 'Expected 6\'6" Step-Up Quad default');
  const wf = new WaveField(settings);
  assert.equal(wf.zFadeOut, 248.0, 'Expected 248m Catlins bombora-to-kelp run');

  const pts0 = wf.getActivePeelPoints(14.0);
  const pts1 = wf.getActivePeelPoints(16.0);
  assert.ok(pts0.length > 0 && pts1.length > 0, 'Expected active Catlins peel points');
  const dx = pts1[0].x - pts0[0].x;
  const dz = pts1[0].z - pts0[0].z;
  assert.ok(dz > 11.0, `Expected powerful Southern Ocean swell advance (got dz=${dz.toFixed(2)})`);
  assert.ok(dx < -12.0, `Expected Right-Hander peel moving toward -X (got dx=${dx.toFixed(2)})`);

  // Verify 3-stage Catlins floor: shallow outer bombora (< 1.8m) -> deeper sweeping current channel (> 2.8m) -> shallow inside kelp reef (< 1.8m)
  const bomboraDepth = wf.sampleReefDepth(20.0, 26.0 + wf.reefOriginZ);
  const channelDepth = wf.sampleReefDepth(20.0, 98.0 + wf.reefOriginZ);
  const insideKelpDepth = wf.sampleReefDepth(20.0, 174.0 + wf.reefOriginZ);
  assert.ok(bomboraDepth < 1.8, `Expected shallow outer bombora < 1.8m (got ${bomboraDepth.toFixed(2)}m)`);
  assert.ok(channelDepth > 2.8, `Expected deeper current channel > 2.8m (got ${channelDepth.toFixed(2)}m)`);
  assert.ok(insideKelpDepth < 1.8, `Expected shallow inside kelp wall < 1.8m (got ${insideKelpDepth.toFixed(2)}m)`);

  // Verify genuine Southern Ocean longshore current in the mid-reef channel
  const chSample = wf.sampleFull(0.0, 98.0 + wf.reefOriginZ, 15.0);
  assert.ok(chSample.waterVelocity.x < -1.2, `Expected strong longshore current sweep (got vx=${chSample.waterVelocity.x.toFixed(2)})`);
  console.log(`PASS 1: Catlins 3-stage floor & current (bombora=${bomboraDepth.toFixed(2)}m -> channel=${channelDepth.toFixed(2)}m -> kelp=${insideKelpDepth.toFixed(2)}m, currentVx=${chSample.waterVelocity.x.toFixed(2)})`);
}

function testCleanSouthernOceanFace() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const pts = wf.getActivePeelPoints(15.0);
  const p = pts[0];
  const sample = wf.evaluateRaw(p.x - 10.0, p.z + 4.0, 15.0);
  assert.ok(sample.foam < 0.14, `Expected clean offshore-groomed face foam < 0.14 (got ${sample.foam.toFixed(3)})`);
  assert.ok(sample.faceEnergy > 0.35, `Expected strong face energy > 0.35 (got ${sample.faceEnergy.toFixed(3)})`);
  console.log(`PASS 2: Storm-cleared Southern Ocean face (foam=${sample.foam.toFixed(3)}, energy=${sample.faceEnergy.toFixed(2)})`);
}

function testQuadDropInAndBomboraRide() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const board = new SupBoard(wf, null, settings);

  let maxSpeed = 0;
  const startPos = board.position.clone();
  for (let i = 0; i < 650; i++) {
    wf.step(1 / 60);
    board.step(1 / 60);
    maxSpeed = Math.max(maxSpeed, board.velocity.length());
  }
  const travel = board.position.distanceTo(startPos);
  assert.ok(maxSpeed > 8.8, `Expected fast 6'6" Quad speed > 8.8 m/s (got ${maxSpeed.toFixed(2)})`);
  assert.ok(travel > 28.0, `Expected long Catlins travel > 28m (got ${travel.toFixed(2)}m)`);
  console.log(`PASS 3: 6'6" Quad bombora drop-in & ride (maxSpeed=${maxSpeed.toFixed(2)} m/s, travel=${travel.toFixed(2)}m)`);
}

function testTriggerStallAndTrim() {
  function runWithTriggers(stall, trim) {
    const settings = new GameSettings();
    const wf = new WaveField(settings);
    const board = new SupBoard(wf, null, settings);
    let activeFrames = 0;
    let sumSpeed = 0;
    let samples = 0;
    for (let i = 0; i < 480; i++) {
      wf.step(1 / 60);
      if (!board.isWaitingOutBack) {
        activeFrames++;
        board.stallInput = stall;
        board.trimInput = trim;
      }
      board.step(1 / 60);
      if (activeFrames >= 30 && activeFrames <= 150) {
        sumSpeed += board.velocity.length();
        samples++;
      }
    }
    return samples > 0 ? sumSpeed / samples : 0;
  }

  const vStall = runWithTriggers(0.95, 0.0);
  const vNeutral = runWithTriggers(0.0, 0.0);
  const vTrim = runWithTriggers(0.0, 0.95);
  assert.ok(vStall < vNeutral - 0.8, `Expected stall (${vStall.toFixed(2)}) slower than neutral (${vNeutral.toFixed(2)})`);
  assert.ok(vTrim > vNeutral + 0.25, `Expected trim (${vTrim.toFixed(2)}) faster than neutral (${vNeutral.toFixed(2)})`);
  console.log(`PASS 4: Trigger stall/trim (stall=${vStall.toFixed(2)}, neutral=${vNeutral.toFixed(2)}, trim=${vTrim.toFixed(2)} m/s)`);
}

function testQuiverHotSwapAndPresets() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const board = new SupBoard(wf, null, settings);

  settings.setBoardById('malibu-96');
  assert.ok(Math.abs(board.boardLength - 2.90) < 0.02, 'Expected 9\'6" Malibu swap');
  settings.setBoardById('alaia-54');
  assert.ok(Math.abs(board.boardLength - 1.63) < 0.02, 'Expected 5\'4" Alaia swap');

  settings.wavePresetIndex = 0;
  const pts0 = wf.getActivePeelPoints(15.0);
  const hSmall = wf.sampleHeight(pts0[0].x - 5.0, pts0[0].z, 15.0);
  settings.wavePresetIndex = 3;
  const pts3 = wf.getActivePeelPoints(15.0);
  const hMax = wf.sampleHeight(pts3[0].x - 5.0, pts3[0].z, 15.0);
  assert.ok(hMax > hSmall * 2.1, `Expected Roaring 40s Bomb (${hMax.toFixed(2)}m) >> Curio Bay (${hSmall.toFixed(2)}m)`);
  console.log(`PASS 5: Quiver hot-swap & preset scaling (${hSmall.toFixed(2)}m -> ${hMax.toFixed(2)}m)`);
}

testCatlinsBomboraAndLongshoreCurrent();
testCleanSouthernOceanFace();
testQuadDropInAndBomboraRide();
testTriggerStallAndTrim();
testQuiverHotSwapAndPresets();
console.log('ALL ROARING FORTY CATLINS TESTS PASSED');
