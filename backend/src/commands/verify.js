// Manual verification script for the command lifecycle module.
// Run directly: node backend/src/commands/verify.js
// Not imported by application code. Each scenario uses a fresh
// RobotSimulator + CommandManager pair so behaviors stay isolated.
import { RobotSimulator } from '../simulation/robotSimulator.js';
import { CommandManager } from './commandManager.js';
import { COMMAND_STATES, canTransition } from './commandStates.js';
import { ACK_DELAY_MS, EXEC_DELAY_MS } from './constants.js';

const BUFFER_MS = 40;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assert(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} - ${message}`);
  return condition;
}

function samePosition(a, b) {
  return a.x === b.x && a.y === b.y;
}

async function verifyLifecycleProgression() {
  console.log('\n--- Lifecycle progression: SENT -> ACKNOWLEDGED -> EXECUTING -> COMPLETED ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);

  const startResult = mgr.startCommand('FORWARD');
  assert(startResult.success && startResult.command.status === COMMAND_STATES.SENT, '1. New command starts in SENT');

  const positionAtSent = sim.getState().position;
  assert(
    sim.getState().speed === 0 && samePosition(positionAtSent, { x: 0, y: 0 }),
    '2. Robot does not move while command is SENT',
  );

  await wait(ACK_DELAY_MS + BUFFER_MS);
  const afterAck = mgr.getActiveCommand();
  assert(afterAck.status === COMMAND_STATES.ACKNOWLEDGED, '3. Command transitions to ACKNOWLEDGED');
  const positionAtAck = sim.getState().position;
  assert(
    sim.getState().speed === 0 && samePosition(positionAtAck, { x: 0, y: 0 }),
    '   (still) robot does not move while ACKNOWLEDGED',
  );

  await wait(EXEC_DELAY_MS + BUFFER_MS);
  const afterExec = mgr.getActiveCommand();
  assert(afterExec.status === COMMAND_STATES.EXECUTING, '4. Command transitions to EXECUTING');
  assert(sim.getState().activeCommand === 'FORWARD', '5. Simulator receives FORWARD only once EXECUTING');

  await wait(150);
  const positionWhileExecuting = sim.getState().position;
  assert(
    !samePosition(positionWhileExecuting, { x: 0, y: 0 }),
    '5. Robot has started moving now that it is EXECUTING',
  );

  const stopResult = mgr.stopActiveCommand();
  assert(
    stopResult.success && stopResult.command.status === COMMAND_STATES.COMPLETED,
    '6. Stopping an EXECUTING command completes it',
  );

  await wait(BUFFER_MS + 20);
  assert(sim.getState().speed === 0, '6. Robot speed becomes 0 after stop');
  const positionAtStop = sim.getState().position;

  await wait(300);
  const positionAfterWait = sim.getState().position;
  assert(samePosition(positionAtStop, positionAfterWait), '6. Robot position stops changing afterward');
  assert(mgr.getActiveCommand() === null, '   active command cleared after completion');

  sim.stop();
}

async function verifyEarlyRelease() {
  console.log('\n--- Stopping before EXECUTING ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);

  mgr.startCommand('LEFT');
  const stopResult = mgr.stopActiveCommand();
  assert(
    stopResult.success && stopResult.command.status === COMMAND_STATES.CANCELLED,
    '7. Releasing before EXECUTING changes the command to CANCELLED',
  );

  // Wait past when ACK + EXEC would have fired if timers were not cancelled.
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);
  assert(mgr.getActiveCommand() === null, '7. Command never later reaches EXECUTING (pending timers cancelled)');
  assert(
    sim.getState().heading === 0 && sim.getState().speed === 0,
    '7. Robot never started moving/turning',
  );

  sim.stop();
}

async function verifyConcurrentCommandRejected() {
  console.log('\n--- Concurrent command rejection ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);

  const first = mgr.startCommand('FORWARD');
  const second = mgr.startCommand('LEFT');
  assert(
    first.success && !second.success && second.error === 'ANOTHER_COMMAND_ACTIVE',
    '8. Starting a second movement command while one is active is rejected',
  );

  mgr.stopActiveCommand();
  sim.stop();
}

async function verifyInvalidTransitions() {
  console.log('\n--- Invalid lifecycle transitions ---');
  assert(canTransition(COMMAND_STATES.SENT, COMMAND_STATES.ACKNOWLEDGED), '   sanity: SENT -> ACKNOWLEDGED is valid');
  assert(!canTransition(COMMAND_STATES.SENT, COMMAND_STATES.EXECUTING), '9. SENT -> EXECUTING is rejected');
  assert(
    !canTransition(COMMAND_STATES.COMPLETED, COMMAND_STATES.EXECUTING),
    '9. COMPLETED -> EXECUTING is rejected',
  );
  assert(
    !canTransition(COMMAND_STATES.CANCELLED, COMMAND_STATES.ACKNOWLEDGED),
    '9. CANCELLED -> ACKNOWLEDGED is rejected',
  );

  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);
  mgr.startCommand('FORWARD');
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);
  mgr.stopActiveCommand();
  assert(
    mgr.getActiveCommand() === null,
    '9. A completed command cannot be retrieved/mutated back into EXECUTING (structurally impossible)',
  );
  sim.stop();
}

async function verifyGetActiveCommandIsSafeCopy() {
  console.log('\n--- getActiveCommand() encapsulation ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);

  mgr.startCommand('RIGHT');
  const snapshot = mgr.getActiveCommand();
  snapshot.status = 'HACKED';
  snapshot.id = 'tampered';

  const freshRead = mgr.getActiveCommand();
  assert(
    freshRead.status === COMMAND_STATES.SENT && freshRead.id !== 'tampered',
    '10. Mutating a returned command snapshot does not affect internal state',
  );

  mgr.stopActiveCommand();
  sim.stop();
}

async function verifyStaleTimerSafety() {
  console.log('\n--- Stale timer safety: cancelled command A vs. fresh command B ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim);

  const startA = mgr.startCommand('LEFT');
  const cancelA = mgr.stopActiveCommand();
  assert(
    startA.success && cancelA.success && cancelA.command.status === COMMAND_STATES.CANCELLED,
    'Command A is cancelled before reaching EXECUTING',
  );

  const startB = mgr.startCommand('FORWARD');
  assert(startB.success && startB.command.status === COMMAND_STATES.SENT, 'Command B starts immediately after');

  // Longer than A's original ACK + EXEC delays (and enough for B to reach EXECUTING).
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);

  const active = mgr.getActiveCommand();
  assert(
    active !== null && active.id === startB.command.id && active.status === COMMAND_STATES.EXECUTING,
    'Only command B progresses to EXECUTING',
  );
  assert(sim.getState().activeCommand === 'FORWARD', 'Simulator only ever receives B\'s FORWARD intent');
  assert(
    sim.getState().heading === 0,
    'A (LEFT) never affected the robot after cancellation (heading unchanged)',
  );

  mgr.stopActiveCommand();
  sim.stop();
}

async function run() {
  await verifyLifecycleProgression();
  await verifyEarlyRelease();
  await verifyConcurrentCommandRejected();
  await verifyInvalidTransitions();
  await verifyGetActiveCommandIsSafeCopy();
  await verifyStaleTimerSafety();

  console.log('\nVerification complete.');
}

run();
