import assert from 'node:assert/strict';
import { GameSettings } from '../src/gameSettings.js';
import { WaveField } from '../src/waveField.js';
import { SupBoard } from '../src/supBoard.js';

function testJacksPointReefAndBarrelWaves() {
  const settings = new GameSettings();
  assert.equal(settings.breakDirection, 1.0, 'Expected Right-Hander default');
  assert.equal(settings.defaultBoardId, 'quad-66', 'Expected 6\'6" Step-Up Quad default');
  const wf = new WaveField(settings);
  assert.equal(wf.zFadeOut, 232.0, 'Expected 232m Jacks Point reef run');

  const pts0 = wf.getActivePeelPoints(14.0);
  const pts1 = wf.getActivePeelPoints(16.0);
  assert.ok(pts0.length > 0 && pts1.length > 0, 'Expected active Jacks Point peel points');
  const dx = pts1[0].x - pts0[0].x;
  const dz = pts1[0].z - pts0[0].z;
  assert.ok(dz > 10.5, `Expected Southern Ocean swell advance (got dz=${dz.toFixed(2)})`);
  assert.ok(dx < -12.0, `Expected Right-Hander peel moving toward -X (got dx=${dx.toFixed(2)})`);

  // Verify dark basalt reef shelf (< 1.8m) vs deep Southern Ocean (> 13m)
  const reefDepth = wf.sampleReefDepth(20.0, 20.0);
  const oceanDepth = wf.sampleReefDepth(-50.0, -32.0);
  assert.ok(reefDepth < 1.8, `Expected shallow dark basalt reef < 1.8m (got ${reefDepth.toFixed(2)}m)`);
  assert.ok(oceanDepth > 13.0, `Expected deep Southern Ocean > 13m (got ${oceanDepth.toFixed(2)}m)`);

  // Verify active parametric 3D glass barrel waves & barrel zone detection
  const barrels = wf.getActiveBarrelWaves(15.0);
  assert.ok(barrels.length > 0, 'Expected active parametric glass barrel waves');
  const b0 = barrels[0];
  const inside = wf.sampleBarrelZone((b0.bxPeel + 5.0) * b0.bdir, b0.zCrest + 1.5, 15.0);
  assert.equal(inside.inBarrel, true, 'Expected surfer tucked behind lip to register inBarrel = true');
  console.log(`PASS 1: Jacks Point reef & glass barrel zone (reef=${reefDepth.toFixed(2)}m vs deep=${oceanDepth.toFixed(2)}m, tubeH=${b0.tubeHeight.toFixed(2)}m)`);
}

function testCleanBarrelFloorFace() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const pts = wf.getActivePeelPoints(15.0);
  const p = pts[0];
  const sample = wf.evaluateRaw(p.x - 10.0, p.z + 4.0, 15.0);
  assert.ok(sample.foam < 0.14, `Expected glassy offshore barrel face foam < 0.14 (got ${sample.foam.toFixed(3)})`);
  assert.ok(sample.faceEnergy > 0.35, `Expected strong face energy > 0.35 (got ${sample.faceEnergy.toFixed(3)})`);
  console.log(`PASS 2: Glassy offshore barrel floor (foam=${sample.foam.toFixed(3)}, energy=${sample.faceEnergy.toFixed(2)})`);
}

function testQuadDropInAndBarrelRide() {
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
  assert.ok(maxSpeed > 8.5, `Expected fast 6'6" Quad speed > 8.5 m/s (got ${maxSpeed.toFixed(2)})`);
  assert.ok(travel > 28.0, `Expected long Jacks Point travel > 28m (got ${travel.toFixed(2)}m)`);
  console.log(`PASS 3: 6'6" Quad drop-in & barrel ride (maxSpeed=${maxSpeed.toFixed(2)} m/s, travel=${travel.toFixed(2)}m)`);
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
  assert.ok(hMax > hSmall * 2.0, `Expected Southern Bomb (${hMax.toFixed(2)}m) >> Nor'west Peel (${hSmall.toFixed(2)}m)`);
  console.log(`PASS 5: Quiver hot-swap & preset scaling (${hSmall.toFixed(2)}m -> ${hMax.toFixed(2)}m)`);
}

testJacksPointReefAndBarrelWaves();
testCleanBarrelFloorFace();
testQuadDropInAndBarrelRide();
testTriggerStallAndTrim();
testQuiverHotSwapAndPresets();
console.log('ALL ROARING FORTY TESTS PASSED');
