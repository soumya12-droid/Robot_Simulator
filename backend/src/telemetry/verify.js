// Manual verification script for the telemetry broadcaster.
// Run directly: node backend/src/telemetry/verify.js
// Not imported by application code. Each scenario uses a fresh
// RobotSimulator + TelemetryBroadcaster + Socket.IO server, decoupled from
// the sockets/commands modules, so it stays isolated.
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { RobotSimulator } from '../simulation/robotSimulator.js';
import { TelemetryBroadcaster } from './telemetryBroadcaster.js';
import { TELEMETRY_INTERVAL_MS } from './constants.js';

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

async function verifyTelemetryPayloadShape() {
  console.log('\n--- Client receives robot:telemetry with expected fields ---');
  const sim = new RobotSimulator();
  sim.start();
  const { io, port } = await startTestServer();
  const broadcaster = new TelemetryBroadcaster(sim, io);
  broadcaster.start();

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const telemetry = await waitForEvent(client, 'robot:telemetry');
  console.log(telemetry);

  assert(telemetry !== undefined, '1. Client receives robot:telemetry');
  const expectedKeys = [
    'position',
    'heading',
    'speed',
    'battery',
    'connectionStatus',
    'activeCommand',
    'lastUpdated',
  ];
  assert(
    expectedKeys.every((key) => key in telemetry),
    '2. Payload contains all expected simulator state fields',
  );
  assert(
    typeof telemetry.position === 'object' &&
      typeof telemetry.position.x === 'number' &&
      typeof telemetry.position.y === 'number',
    '2. position is a valid {x, y} object',
  );

  client.close();
  broadcaster.stop();
  sim.stop();
  await stopTestServer(io);
}

async function verifyTelemetryReflectsMovementAndStop() {
  console.log('\n--- Telemetry reflects FORWARD movement, then STOP ---');
  const sim = new RobotSimulator();
  sim.start();
  const { io, port } = await startTestServer();
  const broadcaster = new TelemetryBroadcaster(sim, io);
  broadcaster.start();

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const telemetryLog = [];
  client.on('robot:telemetry', (t) => telemetryLog.push(t));

  await waitForEvent(client, 'robot:telemetry');
  const initial = telemetryLog[0];
  assert(
    initial.position.x === 0 && initial.position.y === 0,
    'Sanity: robot starts stationary at (0, 0)',
  );

  console.log('\n3. Start the simulator and move the robot FORWARD');
  sim.setMovementIntent('FORWARD');
  await wait(TELEMETRY_INTERVAL_MS * 4);

  const latestMoving = telemetryLog[telemetryLog.length - 1];
  assert(
    latestMoving.position.x !== 0 || latestMoving.position.y !== 0,
    '4. Later telemetry shows position changing',
  );
  assert(latestMoving.speed > 0, '4. Later telemetry shows nonzero speed while moving');

  console.log('\n5. Stop the robot');
  sim.setMovementIntent('STOP');
  await wait(TELEMETRY_INTERVAL_MS * 3);

  const latestStopped = telemetryLog[telemetryLog.length - 1];
  assert(latestStopped.speed === 0, '5. Telemetry reflects STOP with speed 0');

  client.close();
  broadcaster.stop();
  sim.stop();
  await stopTestServer(io);
}

async function verifyStartIsIdempotent() {
  console.log('\n--- start() called twice does not create duplicate broadcast loops ---');
  const sim = new RobotSimulator();
  sim.start();
  const { io, port } = await startTestServer();
  const broadcaster = new TelemetryBroadcaster(sim, io);

  broadcaster.start();
  broadcaster.start();

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const telemetryLog = [];
  client.on('robot:telemetry', (t) => telemetryLog.push(t));

  const windowMs = TELEMETRY_INTERVAL_MS * 5 + 50;
  await wait(windowMs);

  const expectedApprox = Math.floor(windowMs / TELEMETRY_INTERVAL_MS);
  assert(
    telemetryLog.length <= expectedApprox + 1,
    `Received ${telemetryLog.length} telemetry events over ${windowMs}ms (~${expectedApprox} expected at single-loop rate) — calling start() twice did not double the rate`,
  );

  client.close();
  broadcaster.stop();
  sim.stop();
  await stopTestServer(io);
}

async function verifyStopHaltsBroadcasts() {
  console.log('\n--- stop() halts further telemetry broadcasts ---');
  const sim = new RobotSimulator();
  sim.start();
  const { io, port } = await startTestServer();
  const broadcaster = new TelemetryBroadcaster(sim, io);
  broadcaster.start();

  const client = ioClient(`http://localhost:${port}`);
  await waitForEvent(client, 'connect');

  const telemetryLog = [];
  client.on('robot:telemetry', (t) => telemetryLog.push(t));

  await wait(TELEMETRY_INTERVAL_MS * 3 + 30);
  broadcaster.stop();
  const countAtStop = telemetryLog.length;
  assert(countAtStop > 0, 'Sanity: broadcaster emitted telemetry before stop()');

  await wait(TELEMETRY_INTERVAL_MS * 3 + 30);
  const countAfterWait = telemetryLog.length;
  assert(countAfterWait === countAtStop, 'stop() halts further robot:telemetry broadcasts');

  client.close();
  sim.stop();
  await stopTestServer(io);
}

async function run() {
  await verifyTelemetryPayloadShape();
  await verifyTelemetryReflectsMovementAndStop();
  await verifyStartIsIdempotent();
  await verifyStopHaltsBroadcasts();

  console.log('\nVerification complete.');
}

run();
