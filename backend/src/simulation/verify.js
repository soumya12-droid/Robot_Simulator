// Manual verification script for the robot simulation engine.
// Run directly: node backend/src/simulation/verify.js
// Not imported by application code. Uses fresh RobotSimulator instances per
// scenario so behaviors stay isolated from one another.
import { RobotSimulator } from './robotSimulator.js';
import { MOVEMENT_INTENTS } from './constants.js';

const EPSILON = 1e-6;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function approxEqual(a, b, epsilon = EPSILON) {
  return Math.abs(a - b) < epsilon;
}

function assert(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} - ${message}`);
  return condition;
}

async function verifyForward() {
  console.log('\n--- FORWARD at heading 0 ---');
  const sim = new RobotSimulator();
  sim.start();
  const before = sim.getState().position;

  sim.setMovementIntent(MOVEMENT_INTENTS.FORWARD);
  await wait(300);
  const after = sim.getState().position;
  sim.stop();

  console.log({ before, after });
  assert(approxEqual(after.x, before.x), 'FORWARD: x remains approximately unchanged');
  assert(after.y > before.y, 'FORWARD: y increases');
}

async function verifyBackward() {
  console.log('\n--- BACKWARD at heading 0 ---');
  const sim = new RobotSimulator();
  sim.start();
  const before = sim.getState().position;

  sim.setMovementIntent(MOVEMENT_INTENTS.BACKWARD);
  await wait(300);
  const after = sim.getState().position;
  sim.stop();

  console.log({ before, after });
  assert(approxEqual(after.x, before.x), 'BACKWARD: x remains approximately unchanged');
  assert(after.y < before.y, 'BACKWARD: y decreases');
}

async function verifyLeft() {
  console.log('\n--- LEFT ---');
  const sim = new RobotSimulator();
  sim.start();
  // Start away from 0/360 wraparound so "decreases" is unambiguous.
  sim.state.heading = 180;
  const beforeHeading = sim.getState().heading;
  const beforePosition = sim.getState().position;

  sim.setMovementIntent(MOVEMENT_INTENTS.LEFT);
  await wait(300);
  const afterHeading = sim.getState().heading;
  const afterPosition = sim.getState().position;
  sim.stop();

  console.log({ beforeHeading, afterHeading, beforePosition, afterPosition });
  assert(afterHeading < beforeHeading, 'LEFT: heading decreases');
  assert(
    afterPosition.x === beforePosition.x && afterPosition.y === beforePosition.y,
    'LEFT: position remains unchanged',
  );
}

async function verifyRight() {
  console.log('\n--- RIGHT ---');
  const sim = new RobotSimulator();
  sim.start();
  sim.state.heading = 180;
  const beforeHeading = sim.getState().heading;
  const beforePosition = sim.getState().position;

  sim.setMovementIntent(MOVEMENT_INTENTS.RIGHT);
  await wait(300);
  const afterHeading = sim.getState().heading;
  const afterPosition = sim.getState().position;
  sim.stop();

  console.log({ beforeHeading, afterHeading, beforePosition, afterPosition });
  assert(afterHeading > beforeHeading, 'RIGHT: heading increases');
  assert(
    afterPosition.x === beforePosition.x && afterPosition.y === beforePosition.y,
    'RIGHT: position remains unchanged',
  );
}

async function verifyStop() {
  console.log('\n--- STOP ---');
  const sim = new RobotSimulator();
  sim.start();
  sim.setMovementIntent(MOVEMENT_INTENTS.FORWARD);
  await wait(200);

  sim.setMovementIntent(MOVEMENT_INTENTS.STOP);
  await wait(50);
  const stateAtStop = sim.getState();
  assert(stateAtStop.speed === 0, 'STOP: speed becomes 0');

  await wait(300);
  const stateAfterWait = sim.getState();
  sim.stop();

  console.log({ positionAtStop: stateAtStop.position, positionAfterWait: stateAfterWait.position });
  assert(
    stateAfterWait.position.x === stateAtStop.position.x &&
      stateAfterWait.position.y === stateAtStop.position.y,
    'STOP: position remains unchanged after waiting for additional ticks',
  );
}

async function verifyBatteryDrains() {
  console.log('\n--- Battery: decreases while translating ---');
  const sim = new RobotSimulator();
  sim.start();
  const before = sim.getState().battery;

  sim.setMovementIntent(MOVEMENT_INTENTS.FORWARD);
  await wait(300);
  const after = sim.getState().battery;
  sim.stop();

  console.log({ before, after });
  assert(after < before, 'Battery: decreases while translating');
}

async function verifyBatteryFloorAndAutoStop() {
  console.log('\n--- Battery: never negative, auto-stop at 0 ---');
  const sim = new RobotSimulator();
  sim.start();
  // Test-specific setup only (does not touch production constants): start
  // near empty so the floor/auto-stop behavior is reachable quickly.
  sim.state.battery = 0.05;

  sim.setMovementIntent(MOVEMENT_INTENTS.FORWARD);
  await wait(300);
  const state = sim.getState();
  sim.stop();

  console.log(state);
  assert(state.battery >= 0, 'Battery: never becomes negative');
  assert(state.battery === 0, 'Battery: reaches exactly 0 (clamped)');
  assert(state.speed === 0, 'Battery: robot auto-stops (speed 0) at 0 battery');
  assert(
    state.activeCommand === MOVEMENT_INTENTS.STOP,
    'Battery: activeCommand becomes STOP at 0 battery',
  );
}

async function run() {
  await verifyForward();
  await verifyBackward();
  await verifyLeft();
  await verifyRight();
  await verifyStop();
  await verifyBatteryDrains();
  await verifyBatteryFloorAndAutoStop();

  console.log('\nVerification complete.');
}

run();
