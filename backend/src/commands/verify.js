// Manual verification script for the command lifecycle module.
// Run directly: node backend/src/commands/verify.js
// Not imported by application code. Each scenario uses a fresh
// RobotSimulator + CommandManager pair so behaviors stay isolated.
import { RobotSimulator } from '../simulation/robotSimulator.js';
import { CommandManager } from './commandManager.js';
import { COMMAND_STATES, canTransition } from './commandStates.js';
import {
  ACK_DELAY_MIN_MS,
  ACK_DELAY_MAX_MS,
  EXEC_DELAY_MIN_MS,
  EXEC_DELAY_MAX_MS,
} from './constants.js';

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
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  const startResult = mgr.startCommand('FORWARD');
  assert(startResult.success && startResult.command.status === COMMAND_STATES.SENT, '1. New command starts in SENT');

  const positionAtSent = sim.getState().position;
  assert(
    sim.getState().speed === 0 && samePosition(positionAtSent, { x: 0, y: 0 }),
    '2. Robot does not move while command is SENT',
  );

  await wait(ACK_DELAY_MAX_MS + BUFFER_MS);
  const afterAck = mgr.getActiveCommand();
  assert(afterAck.status === COMMAND_STATES.ACKNOWLEDGED, '3. Command transitions to ACKNOWLEDGED');
  const positionAtAck = sim.getState().position;
  assert(
    sim.getState().speed === 0 && samePosition(positionAtAck, { x: 0, y: 0 }),
    '   (still) robot does not move while ACKNOWLEDGED',
  );

  await wait(EXEC_DELAY_MAX_MS + BUFFER_MS);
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
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  mgr.startCommand('LEFT');
  const stopResult = mgr.stopActiveCommand();
  assert(
    stopResult.success && stopResult.command.status === COMMAND_STATES.CANCELLED,
    '7. Releasing before EXECUTING changes the command to CANCELLED',
  );

  // Wait past when ACK + EXEC would have fired if timers were not cancelled.
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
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
  const mgr = new CommandManager(sim, { failureProbability: 0 });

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
  const mgr = new CommandManager(sim, { failureProbability: 0 });
  mgr.startCommand('FORWARD');
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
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
  const mgr = new CommandManager(sim, { failureProbability: 0 });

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
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  const startA = mgr.startCommand('LEFT');
  const cancelA = mgr.stopActiveCommand();
  assert(
    startA.success && cancelA.success && cancelA.command.status === COMMAND_STATES.CANCELLED,
    'Command A is cancelled before reaching EXECUTING',
  );

  const startB = mgr.startCommand('FORWARD');
  assert(startB.success && startB.command.status === COMMAND_STATES.SENT, 'Command B starts immediately after');

  // Longer than A's original ACK + EXEC delays (and enough for B to reach EXECUTING).
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);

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

async function verifyReconcilesAfterSimulatorForcedStop() {
  console.log('\n--- Reconciliation: RobotSimulator force-stops on its own (battery depletion) ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  const updates = [];
  mgr.onUpdate((command) => updates.push(command));

  mgr.startCommand('FORWARD');
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  const executingCommand = mgr.getActiveCommand();
  assert(executingCommand?.status === COMMAND_STATES.EXECUTING, 'Sanity: FORWARD command reaches EXECUTING');

  // Test-specific setup only (does not touch production constants): force
  // the simulator to deplete the battery almost immediately, the same way
  // simulation/verify.js does, rather than waiting out the real drain rate.
  sim.state.battery = 0.05;
  await wait(150);
  assert(
    sim.getState().battery === 0 && sim.getState().activeCommand === 'STOP',
    'Sanity: simulator force-stops itself once battery reaches 0',
  );

  assert(
    mgr.getActiveCommand()?.status === COMMAND_STATES.EXECUTING,
    'Before reconciliation: CommandManager still (incorrectly) thinks the old command is EXECUTING',
  );

  const nextResult = mgr.startCommand('LEFT');
  assert(
    nextResult.success && nextResult.command.status === COMMAND_STATES.SENT,
    '11. A new command succeeds instead of being rejected with ANOTHER_COMMAND_ACTIVE',
  );
  assert(
    updates.some((u) => u.id === executingCommand.id && u.status === COMMAND_STATES.COMPLETED),
    '11. The stale command was auto-completed (visible via onUpdate) once reconciled',
  );

  mgr.stopActiveCommand();
  sim.stop();
}

async function verifyHistoryPreservedAfterCompletion() {
  console.log('\n--- History: preserved after COMPLETED and CANCELLED ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  assert(mgr.getCommandHistory().length === 0, 'Sanity: history starts empty');

  const start = mgr.startCommand('FORWARD');
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  const stop = mgr.stopActiveCommand();
  assert(stop.command.status === COMMAND_STATES.COMPLETED, 'Sanity: command completed');

  const historyAfterComplete = mgr.getCommandHistory();
  assert(
    historyAfterComplete.length === 1 && historyAfterComplete[0].id === start.command.id,
    '12. Completed command remains in history after #activeCommand is cleared',
  );
  assert(
    historyAfterComplete[0].status === COMMAND_STATES.COMPLETED,
    '12. History entry reflects the final COMPLETED status',
  );

  const startB = mgr.startCommand('LEFT');
  const cancelB = mgr.stopActiveCommand();
  assert(cancelB.command.status === COMMAND_STATES.CANCELLED, 'Sanity: second command cancelled');

  const historyAfterCancel = mgr.getCommandHistory();
  assert(
    historyAfterCancel.length === 2 && historyAfterCancel[1].id === startB.command.id,
    '12. Cancelled command also remains in history',
  );
  assert(
    historyAfterCancel[1].status === COMMAND_STATES.CANCELLED,
    '12. History entry reflects the final CANCELLED status',
  );

  sim.stop();
}

async function verifyHistoryPreservesSequentialOrder() {
  console.log('\n--- History: multiple sequential commands preserved in order ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  const types = ['FORWARD', 'LEFT', 'RIGHT', 'BACKWARD'];
  const startedIds = [];
  for (const type of types) {
    const result = mgr.startCommand(type);
    startedIds.push(result.command.id);
    mgr.stopActiveCommand();
  }

  const history = mgr.getCommandHistory();
  assert(history.length === 4, '13. All 4 sequential commands are present in history');
  assert(
    history.every((command, index) => command.id === startedIds[index] && command.type === types[index]),
    '13. History preserves creation order and matches each command\'s type/id',
  );

  sim.stop();
}

async function verifyNoDuplicateHistoryEntries() {
  console.log('\n--- History: lifecycle transitions do not create duplicate entries ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  mgr.startCommand('FORWARD');
  assert(mgr.getCommandHistory().length === 1, 'Sanity: one entry right after SENT');

  await wait(ACK_DELAY_MAX_MS + BUFFER_MS);
  assert(
    mgr.getCommandHistory().length === 1,
    '14. Still exactly one entry after the ACKNOWLEDGED transition (same object updated, not duplicated)',
  );

  await wait(EXEC_DELAY_MAX_MS + BUFFER_MS);
  assert(
    mgr.getCommandHistory().length === 1,
    '14. Still exactly one entry after the EXECUTING transition',
  );

  mgr.stopActiveCommand();
  assert(
    mgr.getCommandHistory().length === 1,
    '14. Still exactly one entry after COMPLETED — the same command object was updated in place throughout',
  );

  sim.stop();
}

async function verifyGetCommandHistoryIsSafeCopy() {
  console.log('\n--- getCommandHistory() encapsulation ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  mgr.startCommand('FORWARD');
  mgr.stopActiveCommand();

  const history = mgr.getCommandHistory();
  history.push({ id: 'injected', type: 'FAKE', status: 'HACKED' });
  history[0].status = 'TAMPERED';
  history[0].id = 'tampered-id';

  const freshHistory = mgr.getCommandHistory();
  assert(freshHistory.length === 1, '15. Pushing into the returned array does not affect internal state');
  assert(
    freshHistory[0].status === COMMAND_STATES.CANCELLED && freshHistory[0].id !== 'tampered-id',
    '15. Mutating a returned history entry does not affect internal state',
  );

  sim.stop();
}

async function verifyClearHistoryRemovesCompletedAndCancelled() {
  console.log('\n--- clearHistory(): removes completed/cancelled commands ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  mgr.startCommand('FORWARD');
  mgr.stopActiveCommand();
  mgr.startCommand('LEFT');
  mgr.stopActiveCommand();
  assert(mgr.getCommandHistory().length === 2, 'Sanity: two completed/cancelled commands in history');

  const cleared = mgr.clearHistory();
  assert(Array.isArray(cleared) && cleared.length === 0, '16. clearHistory() returns an empty array when nothing is active');
  assert(mgr.getCommandHistory().length === 0, '16. Internal history is actually cleared, not just the return value');

  sim.stop();
}

async function verifyClearHistoryPreservesActiveCommand() {
  console.log('\n--- clearHistory(): active command is not affected ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 0 });

  mgr.startCommand('FORWARD');
  mgr.stopActiveCommand();

  const active = mgr.startCommand('RIGHT');
  assert(active.success, 'Sanity: second command started and is active');

  const cleared = mgr.clearHistory();
  assert(
    cleared.length === 1 && cleared[0].id === active.command.id,
    '17. clearHistory() keeps the active command in the returned history',
  );
  assert(
    mgr.getActiveCommand()?.id === active.command.id && mgr.getActiveCommand()?.status === COMMAND_STATES.SENT,
    '17. Active command continues its lifecycle untouched (still tracked as active)',
  );

  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  assert(
    mgr.getActiveCommand()?.status === COMMAND_STATES.EXECUTING,
    '17. Active command still progresses through ACKNOWLEDGED -> EXECUTING after history was cleared',
  );

  mgr.stopActiveCommand();
  assert(mgr.getCommandHistory().length === 1, '17. Completed active command remains in history afterward');

  sim.stop();
}

async function verifyVariableLatency() {
  console.log('\n--- Simulated network jitter: ACK/EXEC delays vary within their configured ranges ---');
  const ackDelays = [];
  const execDelays = [];

  for (let i = 0; i < 6; i += 1) {
    const sim = new RobotSimulator();
    sim.start();
    const mgr = new CommandManager(sim, { failureProbability: 0 });

    const start = mgr.startCommand('FORWARD');
    await wait(ACK_DELAY_MAX_MS + 20);
    const afterAck = mgr.getActiveCommand();
    ackDelays.push(afterAck.acknowledgedAt - start.command.createdAt);

    await wait(EXEC_DELAY_MAX_MS + 20);
    const afterExec = mgr.getActiveCommand();
    execDelays.push(afterExec.startedAt - afterAck.acknowledgedAt);

    mgr.stopActiveCommand();
    sim.stop();
  }

  console.log('ACK delays:', ackDelays, 'EXEC delays:', execDelays);

  const withinRange = (values, min, max) =>
    values.every((value) => value >= min - 5 && value <= max + 25);
  assert(
    withinRange(ackDelays, ACK_DELAY_MIN_MS, ACK_DELAY_MAX_MS),
    `20. Every ACK delay falls within [${ACK_DELAY_MIN_MS}, ${ACK_DELAY_MAX_MS}]ms`,
  );
  assert(
    withinRange(execDelays, EXEC_DELAY_MIN_MS, EXEC_DELAY_MAX_MS),
    `20. Every EXEC delay falls within [${EXEC_DELAY_MIN_MS}, ${EXEC_DELAY_MAX_MS}]ms`,
  );
  assert(
    new Set(ackDelays).size > 1 || new Set(execDelays).size > 1,
    '20. Delays are randomized across commands, not a fixed constant',
  );
}

async function verifyCommandCanFail() {
  console.log('\n--- Packet loss: a command can transition to FAILED ---');
  const sim = new RobotSimulator();
  sim.start();
  // failureProbability: 1 forces the very first ACK-stage roll to fail,
  // giving a deterministic (non-flaky) FAILED transition to assert on.
  const mgr = new CommandManager(sim, { failureProbability: 1 });

  const updates = [];
  mgr.onUpdate((command) => updates.push(command));

  const start = mgr.startCommand('FORWARD');
  assert(start.success && start.command.status === COMMAND_STATES.SENT, 'Sanity: command starts in SENT');

  await wait(ACK_DELAY_MAX_MS + BUFFER_MS);

  assert(mgr.getActiveCommand() === null, '21. Failed command is no longer the active command');
  assert(
    updates.length === 1 && updates[0].id === start.command.id && updates[0].status === COMMAND_STATES.FAILED,
    '21. onUpdate reports the command transitioning to FAILED',
  );

  const history = mgr.getCommandHistory();
  assert(
    history.length === 1 && history[0].id === start.command.id && history[0].status === COMMAND_STATES.FAILED,
    '21. Command history automatically reflects the FAILED status (same object, no extra bookkeeping needed)',
  );

  sim.stop();
}

async function verifyFailedCommandNeverMovesRobot() {
  console.log('\n--- Packet loss: a FAILED command never moves or rotates the robot ---');
  const sim = new RobotSimulator();
  sim.start();
  const mgr = new CommandManager(sim, { failureProbability: 1 });

  mgr.startCommand('FORWARD');
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);

  assert(
    sim.getState().activeCommand === null || sim.getState().activeCommand === 'STOP',
    '22. Simulator never receives the FAILED command as a movement intent',
  );
  assert(sim.getState().speed === 0, '22. Robot speed remains 0');
  assert(
    sim.getState().position.x === 0 && sim.getState().position.y === 0,
    '22. Robot position never changes',
  );
  assert(sim.getState().heading === 0, '22. Robot heading never changes');

  // Wait further to make sure nothing was merely delayed.
  await wait(200);
  assert(
    sim.getState().position.x === 0 && sim.getState().position.y === 0 && sim.getState().speed === 0,
    '22. Still stationary after waiting longer (nothing was just delayed)',
  );

  sim.stop();
}

async function run() {
  await verifyLifecycleProgression();
  await verifyEarlyRelease();
  await verifyConcurrentCommandRejected();
  await verifyInvalidTransitions();
  await verifyGetActiveCommandIsSafeCopy();
  await verifyStaleTimerSafety();
  await verifyReconcilesAfterSimulatorForcedStop();
  await verifyHistoryPreservedAfterCompletion();
  await verifyHistoryPreservesSequentialOrder();
  await verifyNoDuplicateHistoryEntries();
  await verifyGetCommandHistoryIsSafeCopy();
  await verifyClearHistoryRemovesCompletedAndCancelled();
  await verifyClearHistoryPreservesActiveCommand();
  await verifyVariableLatency();
  await verifyCommandCanFail();
  await verifyFailedCommandNeverMovesRobot();

  console.log('\nVerification complete.');
}

run();
