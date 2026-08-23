// Manual verification script for the Socket.IO server setup.
// Run directly: node backend/src/sockets/verify.js
// Not imported by application code. Each scenario spins up its own
// HTTP+Socket.IO server (and, where needed, its own RobotSimulator +
// CommandManager) on an ephemeral port so scenarios stay isolated.
import { createServer } from 'node:http';
import { io as ioClient } from 'socket.io-client';
import { initSocketServer } from './socketServer.js';
import { RobotSimulator } from '../simulation/robotSimulator.js';
import { CommandManager } from '../commands/commandManager.js';
import { COMMAND_STATES } from '../commands/commandStates.js';
import { ACK_DELAY_MAX_MS, EXEC_DELAY_MAX_MS } from '../commands/constants.js';

const BUFFER_MS = 40;

function assert(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} - ${message}`);
  return condition;
}

function waitForEvent(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startTestServer(commandManager) {
  const httpServer = createServer();
  const io = initSocketServer(httpServer, '*', commandManager);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  return { httpServer, io, port };
}

async function stopTestServer(io) {
  await new Promise((resolve) => io.close(() => resolve()));
}

async function verifyConnectionLifecycle() {
  console.log('\n--- Connection lifecycle ---');
  const { io, port } = await startTestServer();

  console.log('\n1. Connect a temporary client');
  const client = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const connectedPromise = waitForEvent(client, 'connect');
  client.connect();
  await connectedPromise;

  console.log('\n2. Verify the client connects');
  assert(client.connected, 'Client reports connected');
  assert(io.sockets.sockets.size === 1, 'Server has exactly one connected socket');

  console.log('\n3. Disconnect the client');
  const serverSideDisconnectPromise = new Promise((resolve) => {
    const [, socket] = [...io.sockets.sockets][0];
    socket.once('disconnect', resolve);
  });
  client.disconnect();
  await serverSideDisconnectPromise;
  // Engine-level cleanup (clientsCount) settles shortly after the
  // socket-level 'disconnect' event fires.
  await new Promise((resolve) => setTimeout(resolve, 200));

  console.log('\n4. Verify the server remains clean');
  assert(!client.connected, 'Client reports disconnected');
  assert(io.sockets.sockets.size === 0, 'Server has no lingering connected sockets');
  assert(io.engine.clientsCount === 0, 'Underlying engine reports no active clients');

  await stopTestServer(io);
}

async function verifyCommandStartSuccess() {
  console.log('\n--- command:start with a valid type (FORWARD) ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const resultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  const result = await resultPromise;

  console.log(result);
  assert(result.success === true, "command:result reports success for FORWARD");
  assert(result.command.status === COMMAND_STATES.SENT, 'Returned command has status SENT');
  assert(
    sim.getState().speed === 0 && sim.getState().position.x === 0 && sim.getState().position.y === 0,
    'Simulator has not started moving yet',
  );

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandStartInvalidType() {
  console.log('\n--- command:start with an invalid type ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const resultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FLY' });
  const result = await resultPromise;

  console.log(result);
  assert(result.success === false, 'command:result reports failure for an invalid command type');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandStopWhileExecuting() {
  console.log('\n--- command:stop while EXECUTING ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  await startResultPromise;

  // Wait past ACK + EXEC delays so the command has reached EXECUTING and
  // the robot has had time to actually move.
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS + 150);
  const positionBeforeStop = sim.getState().position;
  assert(
    positionBeforeStop.x !== 0 || positionBeforeStop.y !== 0,
    'Sanity check: robot moved while EXECUTING',
  );

  const stopResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:stop');
  const stopResult = await stopResultPromise;

  console.log(stopResult);
  assert(stopResult.success === true, 'command:result reports success for stop while EXECUTING');
  assert(stopResult.command.status === COMMAND_STATES.COMPLETED, 'Returned command status is COMPLETED');

  await wait(BUFFER_MS + 20);
  assert(sim.getState().speed === 0, 'Simulator speed becomes 0');

  const positionAtStop = sim.getState().position;
  await wait(300);
  const positionAfterWait = sim.getState().position;
  assert(
    positionAtStop.x === positionAfterWait.x && positionAtStop.y === positionAfterWait.y,
    'Robot position stops changing afterward',
  );

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandStopWithNoActiveCommand() {
  console.log('\n--- command:stop with no active command ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const resultPromise = waitForEvent(client, 'command:result');
  client.emit('command:stop');
  const result = await resultPromise;

  console.log(result);
  assert(result.success === false, 'command:result reports failure when there is no active command');
  assert(result.error === 'NO_ACTIVE_COMMAND', "error is 'NO_ACTIVE_COMMAND'");

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandStopBeforeExecuting() {
  console.log('\n--- command:stop immediately, before EXECUTING ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'LEFT' });
  await startResultPromise;

  const stopResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:stop');
  const stopResult = await stopResultPromise;

  console.log(stopResult);
  assert(stopResult.success === true, 'Stop succeeds when issued before EXECUTING');
  assert(stopResult.command.status === COMMAND_STATES.CANCELLED, 'Returned command status is CANCELLED');
  assert(sim.getState().heading === 0 && sim.getState().speed === 0, 'Robot never starts moving');

  // Wait past when ACK + EXEC would have fired if timers were not cancelled.
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  assert(commandManager.getActiveCommand() === null, 'Command never later reaches EXECUTING');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandUpdateOrderOnStart() {
  console.log('\n--- command:update order on FORWARD (SENT -> ACKNOWLEDGED -> EXECUTING) ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const updates = [];
  client.on('command:update', (update) => updates.push(update));

  const resultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  const result = await resultPromise;
  assert(
    result.success && result.command.status === COMMAND_STATES.SENT,
    'command:result returns SENT',
  );

  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);

  assert(updates.length === 2, `Client received exactly 2 lifecycle updates (got ${updates.length})`);
  assert(updates[0]?.status === COMMAND_STATES.ACKNOWLEDGED, 'First command:update is ACKNOWLEDGED');
  assert(updates[1]?.status === COMMAND_STATES.EXECUTING, 'Second command:update is EXECUTING');
  assert(
    updates[0]?.id === result.command.id && updates[1]?.id === result.command.id,
    'Both updates reference the same command id',
  );

  console.log('\nMutation safety: mutating a received command:update payload');
  updates[1].status = 'HACKED';
  updates[1].type = 'BACKWARD';
  const internalActive = commandManager.getActiveCommand();
  assert(
    internalActive.status === COMMAND_STATES.EXECUTING && internalActive.type === 'FORWARD',
    'Mutating a received command:update cannot mutate CommandManager internal state',
  );

  client.close();
  commandManager.stopActiveCommand();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandUpdateOnStopWhileExecuting() {
  console.log('\n--- command:update COMPLETED on stop while EXECUTING ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const updates = [];
  client.on('command:update', (update) => updates.push(update));

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  await startResultPromise;

  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  assert(
    updates.some((update) => update.status === COMMAND_STATES.EXECUTING),
    'Sanity check: EXECUTING update received before stop',
  );

  const stopResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:stop');
  await stopResultPromise;
  await wait(BUFFER_MS);

  const lastUpdate = updates[updates.length - 1];
  assert(lastUpdate?.status === COMMAND_STATES.COMPLETED, 'Client receives command:update with COMPLETED');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandUpdateOnImmediateCancel() {
  console.log('\n--- command:update CANCELLED on immediate stop, never EXECUTING ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const updates = [];
  client.on('command:update', (update) => updates.push(update));

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'LEFT' });
  await startResultPromise;

  const stopResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:stop');
  await stopResultPromise;

  // Wait past when ACK + EXEC would have fired if timers were not cancelled.
  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);

  assert(
    updates.length === 1 && updates[0]?.status === COMMAND_STATES.CANCELLED,
    'Client receives exactly one command:update, with CANCELLED',
  );
  assert(
    !updates.some((update) => update.status === COMMAND_STATES.EXECUTING),
    'Client never receives a command:update with EXECUTING',
  );

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyFailedCommandBroadcastsUpdateAndHistory() {
  console.log('\n--- A FAILED command reaches clients via command:update and command:history ---');
  const sim = new RobotSimulator();
  sim.start();
  // Deterministic failure so this test isn't flaky.
  const commandManager = new CommandManager(sim, { failureProbability: 1 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const updatePromise = waitForEvent(client, 'command:update');
  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  const startResult = await startResultPromise;
  const update = await updatePromise;

  assert(
    update.id === startResult.command.id && update.status === COMMAND_STATES.FAILED,
    '21. command:update reaches the client with status FAILED',
  );

  const reconnectClient = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyPromise = waitForEvent(reconnectClient, 'command:history');
  reconnectClient.connect();
  const freshHistory = await historyPromise;

  assert(
    freshHistory.some((entry) => entry.id === startResult.command.id && entry.status === COMMAND_STATES.FAILED),
    '21. A new client\'s command:history includes the FAILED command automatically',
  );

  client.close();
  reconnectClient.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyNewClientReceivesCommandHistory() {
  console.log('\n--- command:history sent on connect ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyPromise = waitForEvent(client, 'command:history');
  client.connect();
  const history = await historyPromise;

  assert(Array.isArray(history) && history.length === 0, '1. A new client receives command:history (empty, no commands yet)');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandHistoryContainsPriorCommands() {
  console.log('\n--- command:history contains commands created before connecting ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  // Created directly via CommandManager, before any socket client connects
  // — simulates commands issued by an earlier client.
  const first = commandManager.startCommand('FORWARD');
  commandManager.stopActiveCommand();
  const second = commandManager.startCommand('LEFT');
  commandManager.stopActiveCommand();

  const client = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyPromise = waitForEvent(client, 'command:history');
  client.connect();
  const history = await historyPromise;

  console.log(history);
  assert(history.length === 2, '2. History contains both pre-existing commands');
  assert(
    history[0].id === first.command.id && history[1].id === second.command.id,
    '2. History preserves creation order and matches the actual command ids',
  );
  assert(
    history[0].status === COMMAND_STATES.CANCELLED && history[1].status === COMMAND_STATES.CANCELLED,
    '2. History reflects each command\'s final status',
  );

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifySecondClientReceivesSameHistoryIndependently() {
  console.log('\n--- Two clients each receive the same history independently ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  commandManager.startCommand('FORWARD');
  commandManager.stopActiveCommand();

  const clientA = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyAPromise = waitForEvent(clientA, 'command:history');
  clientA.connect();
  const historyA = await historyAPromise;

  const clientB = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyBPromise = waitForEvent(clientB, 'command:history');
  clientB.connect();
  const historyB = await historyBPromise;

  assert(historyA.length === 1 && historyB.length === 1, '3. Both clients receive the same single-entry history');
  assert(historyA[0].id === historyB[0].id, '3. Both clients see the identical command id');

  // Mutating the array/object one client received must not leak into what
  // the other already has (each is its own emitted/serialized payload).
  historyA[0].status = 'HACKED';
  historyA.push({ id: 'injected' });
  assert(
    historyB.length === 1 && historyB[0].status !== 'HACKED',
    '3. Mutating client A\'s received history does not affect client B\'s',
  );

  clientA.close();
  clientB.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandHistoryDoesNotBroadcast() {
  console.log('\n--- command:history is NOT broadcast to already-connected clients ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  const clientA = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const firstHistoryPromise = waitForEvent(clientA, 'command:history');
  clientA.connect();
  await firstHistoryPromise;

  let clientAHistoryEventCount = 1;
  clientA.on('command:history', () => {
    clientAHistoryEventCount += 1;
  });

  // A second client connecting must only affect that new client.
  const clientB = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const historyBPromise = waitForEvent(clientB, 'command:history');
  clientB.connect();
  await historyBPromise;
  await wait(50);

  assert(
    clientAHistoryEventCount === 1,
    'Existing client does not receive another command:history when a new client connects',
  );

  clientA.close();
  clientB.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyClearHistoryAcksUpdatedHistory() {
  console.log('\n--- command:clear-history acks the updated (remaining) history ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  commandManager.startCommand('FORWARD');
  commandManager.stopActiveCommand();
  commandManager.startCommand('LEFT');
  commandManager.stopActiveCommand();
  assert(commandManager.getCommandHistory().length === 2, 'Sanity: two commands in history before clearing');

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const ackPromise = new Promise((resolve) => client.emit('command:clear-history', resolve));
  const acked = await ackPromise;

  assert(Array.isArray(acked) && acked.length === 0, '18. Ack callback receives the updated (empty) history');
  assert(commandManager.getCommandHistory().length === 0, '18. Backend history is actually cleared, not just the client-side view');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyClearHistoryDoesNotAffectActiveCommand() {
  console.log('\n--- command:clear-history does not affect an active command ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  commandManager.startCommand('FORWARD');
  commandManager.stopActiveCommand();
  const active = commandManager.startCommand('RIGHT');
  assert(active.success, 'Sanity: a second command is active');

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const ackPromise = new Promise((resolve) => client.emit('command:clear-history', resolve));
  const acked = await ackPromise;

  assert(
    acked.length === 1 && acked[0].id === active.command.id,
    '19. Ack history keeps the active command, drops only completed/cancelled ones',
  );
  assert(
    commandManager.getActiveCommand()?.id === active.command.id,
    '19. Active command is still tracked internally after clearing',
  );

  await wait(ACK_DELAY_MAX_MS + EXEC_DELAY_MAX_MS + BUFFER_MS * 2);
  assert(
    commandManager.getActiveCommand()?.status === COMMAND_STATES.EXECUTING,
    '19. Active command continues its lifecycle normally after the clear',
  );

  client.close();
  commandManager.stopActiveCommand();
  sim.stop();
  await stopTestServer(io);
}

async function verifyReconnectAfterClearDoesNotRestoreHistory() {
  console.log('\n--- Reconnecting after a clear does not restore the cleared commands ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim, { failureProbability: 0 });
  const { io, port } = await startTestServer(commandManager);

  commandManager.startCommand('FORWARD');
  commandManager.stopActiveCommand();

  const client = ioClient(`http://localhost:${port}`, { autoConnect: false });
  const firstHistoryPromise = waitForEvent(client, 'command:history');
  client.connect();
  const firstHistory = await firstHistoryPromise;
  assert(firstHistory.length === 1, 'Sanity: client receives the one pre-existing command on first connect');

  await new Promise((resolve) => client.emit('command:clear-history', resolve));

  client.disconnect();
  const reconnectHistoryPromise = waitForEvent(client, 'command:history');
  client.connect();
  const reconnectHistory = await reconnectHistoryPromise;

  assert(
    Array.isArray(reconnectHistory) && reconnectHistory.length === 0,
    '20. Reconnecting after a clear receives an empty history, not the cleared commands',
  );

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyPingLatencyAcksImmediately() {
  console.log('\n--- command:ping:latency acks so the client can measure round-trip time ---');
  const { io, port } = await startTestServer();

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const sentAt = Date.now();
  const ackReceivedAt = await new Promise((resolve) => {
    client.emit('ping:latency', () => resolve(Date.now()));
  });

  assert(ackReceivedAt >= sentAt, '23. ping:latency ack is received (round trip completes)');
  assert(ackReceivedAt - sentAt < 1000, '23. Round trip on localhost is fast (well under 1s)');

  client.close();
  await stopTestServer(io);
}

async function run() {
  await verifyConnectionLifecycle();
  await verifyCommandStartSuccess();
  await verifyCommandStartInvalidType();
  await verifyCommandStopWhileExecuting();
  await verifyCommandStopWithNoActiveCommand();
  await verifyCommandStopBeforeExecuting();
  await verifyCommandUpdateOrderOnStart();
  await verifyCommandUpdateOnStopWhileExecuting();
  await verifyCommandUpdateOnImmediateCancel();
  await verifyNewClientReceivesCommandHistory();
  await verifyCommandHistoryContainsPriorCommands();
  await verifySecondClientReceivesSameHistoryIndependently();
  await verifyCommandHistoryDoesNotBroadcast();
  await verifyClearHistoryAcksUpdatedHistory();
  await verifyClearHistoryDoesNotAffectActiveCommand();
  await verifyReconnectAfterClearDoesNotRestoreHistory();
  await verifyFailedCommandBroadcastsUpdateAndHistory();
  await verifyPingLatencyAcksImmediately();

  console.log('\nVerification complete.');
}

run();
