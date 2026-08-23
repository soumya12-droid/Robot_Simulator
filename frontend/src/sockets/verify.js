// Manual verification script for the frontend Socket.IO client layer.
// Run directly: node frontend/src/sockets/verify.js
// Not imported by application code. Spins up a small temporary Socket.IO
// server (not the real backend) so this stays isolated and repeatable.
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRobotSocketClient } from './socketClient.js';
import { useRobotStore } from '../state/robotStore.js';

function assert(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} - ${message}`);
  return condition;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForEvent(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}

async function startTestServer() {
  const httpServer = createServer();
  const io = new Server(httpServer, { cors: { origin: '*' } });
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  return { httpServer, io, port };
}

async function stopTestServer(io) {
  await new Promise((resolve) => io.close(() => resolve()));
}

async function verifyConnectUpdatesConnectionStatus() {
  console.log('\n--- connect -> frontend connectionStatus becomes CONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'Sanity: connectionStatus starts DISCONNECTED before connecting',
  );

  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  await wait(20);

  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', 'connectionStatus becomes CONNECTED');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyDisconnectUpdatesConnectionStatus() {
  console.log('\n--- disconnect -> frontend connectionStatus becomes DISCONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', 'Sanity: connected first');

  const disconnectedPromise = waitForEvent(client.socket, 'disconnect');
  client.disconnect();
  await disconnectedPromise;
  await wait(20);

  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'connectionStatus becomes DISCONNECTED',
  );

  await stopTestServer(io);
}

async function verifyTelemetryUpdatesStore() {
  console.log('\n--- robot:telemetry -> setRobotTelemetry() ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  const telemetry = {
    position: { x: 3, y: 4 },
    heading: 45,
    speed: 2,
    battery: 91,
    connectionStatus: 'CONNECTED',
    activeCommand: 'FORWARD',
    lastUpdated: 1700000000000,
  };
  io.emit('robot:telemetry', telemetry);
  await wait(50);

  const robot = useRobotStore.getState().robot;
  console.log(robot);
  assert(robot.position.x === 3 && robot.position.y === 4, 'robot.position updated from robot:telemetry');
  assert(robot.heading === 45, 'robot.heading updated from robot:telemetry');
  assert(robot.activeCommand === 'FORWARD', 'robot.activeCommand updated from robot:telemetry');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyCommandUpdateUpdatesStore() {
  console.log('\n--- command:update -> setCommand() ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  const command = {
    id: 'abc-123',
    type: 'LEFT',
    status: 'EXECUTING',
    createdAt: 1700000000000,
    acknowledgedAt: 1700000000100,
    startedAt: 1700000000200,
    completedAt: null,
  };
  io.emit('command:update', command);
  await wait(50);

  const storedCommand = useRobotStore.getState().command;
  console.log(storedCommand);
  assert(storedCommand.id === 'abc-123', 'command.id updated from command:update');
  assert(storedCommand.status === 'EXECUTING', 'command.status updated from command:update');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyEmitsCommandStartAndStop() {
  console.log('\n--- startCommand()/stopCommand() emit to the server ---');
  const { io, port } = await startTestServer();

  const received = [];
  io.on('connection', (socket) => {
    socket.on('command:start', (payload) => received.push({ event: 'command:start', payload }));
    socket.on('command:stop', () => received.push({ event: 'command:stop' }));
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  client.startCommand('FORWARD');
  client.stopCommand();
  await wait(150);

  console.log(received);
  assert(
    received[0]?.event === 'command:start' && received[0]?.payload?.type === 'FORWARD',
    'startCommand("FORWARD") emits command:start with { type: "FORWARD" }',
  );
  assert(received[1]?.event === 'command:stop', 'stopCommand() emits command:stop');

  client.disconnect();
  await stopTestServer(io);
}

async function run() {
  await verifyConnectUpdatesConnectionStatus();
  await verifyDisconnectUpdatesConnectionStatus();
  await verifyTelemetryUpdatesStore();
  await verifyCommandUpdateUpdatesStore();
  await verifyEmitsCommandStartAndStop();

  console.log('\nVerification complete.');
}

run();
