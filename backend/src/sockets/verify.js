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
import { ACK_DELAY_MS, EXEC_DELAY_MS } from '../commands/constants.js';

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
  const commandManager = new CommandManager(sim);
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
  const commandManager = new CommandManager(sim);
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
  const commandManager = new CommandManager(sim);
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  await startResultPromise;

  // Wait past ACK + EXEC delays so the command has reached EXECUTING and
  // the robot has had time to actually move.
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS + 150);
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
  const commandManager = new CommandManager(sim);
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
  const commandManager = new CommandManager(sim);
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
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);
  assert(commandManager.getActiveCommand() === null, 'Command never later reaches EXECUTING');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function verifyCommandUpdateOrderOnStart() {
  console.log('\n--- command:update order on FORWARD (SENT -> ACKNOWLEDGED -> EXECUTING) ---');
  const sim = new RobotSimulator();
  sim.start();
  const commandManager = new CommandManager(sim);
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

  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);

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
  const commandManager = new CommandManager(sim);
  const { io, port } = await startTestServer(commandManager);

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const updates = [];
  client.on('command:update', (update) => updates.push(update));

  const startResultPromise = waitForEvent(client, 'command:result');
  client.emit('command:start', { type: 'FORWARD' });
  await startResultPromise;

  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);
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
  const commandManager = new CommandManager(sim);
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
  await wait(ACK_DELAY_MS + EXEC_DELAY_MS + BUFFER_MS * 2);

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

  console.log('\nVerification complete.');
}

run();
