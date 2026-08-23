// Manual verification script for the frontend Socket.IO client layer.
// Run directly: node frontend/src/sockets/verify.js
// Not imported by application code. Each scenario spins up its own
// temporary Socket.IO server (not the real backend) so this stays isolated
// and repeatable.
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRobotSocketClient } from './socketClient.js';
import { useRobotStore } from '../state/robotStore.js';

const TELEMETRY_TIMEOUT_MS = 1000;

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

function sampleTelemetry(overrides = {}) {
  return {
    position: { x: 3, y: 4 },
    heading: 45,
    speed: 2,
    battery: 91,
    connectionStatus: 'CONNECTED',
    activeCommand: 'FORWARD',
    lastUpdated: Date.now(),
    ...overrides,
  };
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

async function verifyConnectedWithoutTelemetryIsNotConnected() {
  console.log('\n--- 1. Socket connected but no telemetry -> not CONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  await wait(50);

  assert(client.socket.connected, 'Sanity: transport is actually connected');
  assert(
    useRobotStore.getState().connectionStatus !== 'CONNECTED',
    'connectionStatus is NOT CONNECTED with no telemetry received yet',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyTelemetryMakesConnected() {
  console.log('\n--- 2. Telemetry arriving -> CONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  const telemetry = sampleTelemetry();
  io.emit('robot:telemetry', telemetry);
  await wait(50);

  const state = useRobotStore.getState();
  assert(state.connectionStatus === 'CONNECTED', 'connectionStatus becomes CONNECTED once telemetry arrives');
  assert(state.robot.position.x === 3 && state.robot.position.y === 4, 'robot.position updated from telemetry');
  assert(state.robot.heading === 45, 'robot.heading updated from telemetry');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyTelemetryTimeoutDisconnects() {
  console.log('\n--- 3. Telemetry stops for >1000ms -> DISCONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  io.emit('robot:telemetry', sampleTelemetry());
  await wait(50);
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', 'Sanity: CONNECTED right after telemetry');

  await wait(TELEMETRY_TIMEOUT_MS + 150);
  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'connectionStatus becomes DISCONNECTED after telemetry silence exceeds 1000ms',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifySocketDisconnectImmediatelyDisconnects() {
  console.log('\n--- 4. Socket disconnect -> immediately DISCONNECTED ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  io.emit('robot:telemetry', sampleTelemetry());
  await wait(50);
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', 'Sanity: CONNECTED right after telemetry');

  const disconnectedPromise = waitForEvent(client.socket, 'disconnect');
  client.disconnect();
  await disconnectedPromise;
  await wait(20);

  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'connectionStatus becomes DISCONNECTED immediately on socket disconnect (well before the 1000ms telemetry timeout)',
  );

  // If the telemetry watchdog wasn't cleared on disconnect, this stray
  // timer firing later could otherwise mask a bug — but there's nothing
  // left to flip since the value is already DISCONNECTED, so we just
  // confirm no error occurs and the value is stable.
  await wait(TELEMETRY_TIMEOUT_MS + 150);
  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'connectionStatus remains DISCONNECTED (no stray timer changed it)',
  );

  await stopTestServer(io);
}

async function verifyTelemetryResumeReconnects() {
  console.log('\n--- 5. Telemetry resumes after reconnect -> CONNECTED again ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const firstConnect = waitForEvent(client.socket, 'connect');
  client.connect();
  await firstConnect;

  io.emit('robot:telemetry', sampleTelemetry());
  await wait(50);
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', 'Sanity: CONNECTED after first telemetry');

  const disconnectedPromise = waitForEvent(client.socket, 'disconnect');
  client.disconnect();
  await disconnectedPromise;
  await wait(20);
  assert(useRobotStore.getState().connectionStatus === 'DISCONNECTED', 'DISCONNECTED after disconnect');

  const reconnectPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await reconnectPromise;
  await wait(50);
  assert(
    useRobotStore.getState().connectionStatus === 'DISCONNECTED',
    'Still DISCONNECTED immediately after reconnecting, before new telemetry arrives',
  );

  io.emit('robot:telemetry', sampleTelemetry());
  await wait(50);
  assert(
    useRobotStore.getState().connectionStatus === 'CONNECTED',
    'connectionStatus becomes CONNECTED again once telemetry resumes',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyCommandUpdateUpdatesStore() {
  console.log('\n--- command:update -> setCommand() + lastCommandUpdateAt ---');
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
  const beforeEmit = Date.now();
  io.emit('command:update', command);
  await wait(50);
  const afterEmit = Date.now();

  const state = useRobotStore.getState();
  console.log(state.command, 'lastCommandUpdateAt:', state.lastCommandUpdateAt);
  assert(state.command.id === 'abc-123', 'command.id updated from command:update');
  assert(state.command.status === 'EXECUTING', 'command.status updated from command:update');
  assert(
    state.lastCommandUpdateAt >= beforeEmit && state.lastCommandUpdateAt <= afterEmit,
    'lastCommandUpdateAt stamped at receipt time',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyLastCommandUpdateAtUnaffectedByTelemetry() {
  console.log('\n--- 6. lastCommandUpdateAt unaffected by telemetry-only traffic ---');
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  io.emit('command:update', {
    id: 'cmd-1',
    type: 'FORWARD',
    status: 'ACKNOWLEDGED',
    createdAt: Date.now(),
    acknowledgedAt: Date.now(),
    startedAt: null,
    completedAt: null,
  });
  await wait(50);
  const afterCommand = useRobotStore.getState().lastCommandUpdateAt;
  assert(afterCommand !== null, 'Sanity: lastCommandUpdateAt set after a command:update');

  io.emit('robot:telemetry', sampleTelemetry());
  await wait(30);
  io.emit('robot:telemetry', sampleTelemetry());
  await wait(30);
  io.emit('robot:telemetry', sampleTelemetry());
  await wait(30);

  assert(
    useRobotStore.getState().lastCommandUpdateAt === afterCommand,
    'lastCommandUpdateAt does not change from telemetry-only traffic',
  );
  assert(
    useRobotStore.getState().robot.position.x === 3,
    'Sanity: telemetry itself is still being applied to robot state',
  );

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

async function verifyHistoryReceivedOnConnect() {
  console.log('\n--- 7. command:history on connect loads into commandHistory ---');
  useRobotStore.getState().setCommandHistory([]);
  const { io, port } = await startTestServer();

  const history = [
    { id: 'h1', type: 'FORWARD', status: 'COMPLETED', createdAt: 1, acknowledgedAt: 2, startedAt: 3, completedAt: 4 },
    { id: 'h2', type: 'LEFT', status: 'CANCELLED', createdAt: 5, acknowledgedAt: 6, startedAt: null, completedAt: 7 },
  ];
  io.on('connection', (socket) => {
    socket.emit('command:history', history);
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  await wait(50);

  const state = useRobotStore.getState();
  assert(
    state.commandHistory.length === 2 && state.commandHistory[0].id === 'h1' && state.commandHistory[1].id === 'h2',
    'commandHistory loaded from command:history on connect, in the order received',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyCommandUpdateUpsertsHistoryNoDuplicates() {
  console.log('\n--- 8. command:update upserts commandHistory by id, no duplicates ---');
  useRobotStore.getState().setCommandHistory([]);
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  io.emit('command:update', {
    id: 'cmd-a',
    type: 'FORWARD',
    status: 'SENT',
    createdAt: 1,
    acknowledgedAt: null,
    startedAt: null,
    completedAt: null,
  });
  await wait(50);
  assert(useRobotStore.getState().commandHistory.length === 1, 'First command:update appends one history entry');

  io.emit('command:update', {
    id: 'cmd-a',
    type: 'FORWARD',
    status: 'EXECUTING',
    createdAt: 1,
    acknowledgedAt: 2,
    startedAt: 3,
    completedAt: null,
  });
  await wait(50);
  const state = useRobotStore.getState();
  assert(state.commandHistory.length === 1, 'Same command id updates the existing entry rather than duplicating');
  assert(state.commandHistory[0].status === 'EXECUTING', 'The existing entry reflects the latest status');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyMultipleCommandsChronologicalOrder() {
  console.log('\n--- 9. Multiple distinct commands appear in chronological order ---');
  useRobotStore.getState().setCommandHistory([]);
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  io.emit('command:update', {
    id: 'cmd-1',
    type: 'FORWARD',
    status: 'COMPLETED',
    createdAt: 1,
    acknowledgedAt: 2,
    startedAt: 3,
    completedAt: 4,
  });
  await wait(30);
  io.emit('command:update', {
    id: 'cmd-2',
    type: 'RIGHT',
    status: 'EXECUTING',
    createdAt: 5,
    acknowledgedAt: 6,
    startedAt: 7,
    completedAt: null,
  });
  await wait(30);
  io.emit('command:update', {
    id: 'cmd-3',
    type: 'STOP',
    status: 'SENT',
    createdAt: 8,
    acknowledgedAt: null,
    startedAt: null,
    completedAt: null,
  });
  await wait(30);

  const state = useRobotStore.getState();
  assert(
    state.commandHistory.length === 3 &&
      state.commandHistory[0].id === 'cmd-1' &&
      state.commandHistory[1].id === 'cmd-2' &&
      state.commandHistory[2].id === 'cmd-3',
    'commandHistory preserves the order commands were received in',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyReconnectRestoresHistory() {
  console.log('\n--- 10. Reconnect restores backend history ---');
  useRobotStore.getState().setCommandHistory([]);
  const { io, port } = await startTestServer();

  let historyToSend = [
    { id: 'r1', type: 'FORWARD', status: 'COMPLETED', createdAt: 1, acknowledgedAt: 2, startedAt: 3, completedAt: 4 },
  ];
  io.on('connection', (socket) => {
    socket.emit('command:history', historyToSend);
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const firstConnect = waitForEvent(client.socket, 'connect');
  client.connect();
  await firstConnect;
  await wait(50);

  assert(
    useRobotStore.getState().commandHistory.length === 1 && useRobotStore.getState().commandHistory[0].id === 'r1',
    'Sanity: history loaded on first connect',
  );

  historyToSend = [
    { id: 'r1', type: 'FORWARD', status: 'COMPLETED', createdAt: 1, acknowledgedAt: 2, startedAt: 3, completedAt: 4 },
    { id: 'r2', type: 'LEFT', status: 'COMPLETED', createdAt: 5, acknowledgedAt: 6, startedAt: 7, completedAt: 8 },
  ];

  const disconnectedPromise = waitForEvent(client.socket, 'disconnect');
  client.disconnect();
  await disconnectedPromise;

  const reconnectPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await reconnectPromise;
  await wait(50);

  const state = useRobotStore.getState();
  assert(
    state.commandHistory.length === 2 && state.commandHistory[0].id === 'r1' && state.commandHistory[1].id === 'r2',
    'Reconnecting re-syncs commandHistory to whatever the backend sends on the new connection',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyFailedCommandFlowsIntoStore() {
  console.log('\n--- 13. A FAILED command:update updates command + commandHistory correctly ---');
  useRobotStore.getState().setCommandHistory([]);
  const { io, port } = await startTestServer();

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  const failedCommand = {
    id: 'failed-1',
    type: 'FORWARD',
    status: 'FAILED',
    createdAt: 1,
    acknowledgedAt: null,
    startedAt: null,
    completedAt: 2,
  };
  io.emit('command:update', failedCommand);
  await wait(50);

  const state = useRobotStore.getState();
  assert(state.command.status === 'FAILED', 'command reflects the real FAILED status from the backend');
  assert(
    state.commandHistory.length === 1 && state.commandHistory[0].status === 'FAILED',
    'commandHistory upserts the FAILED command like any other status (no special-casing needed)',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyClearCommandHistoryUpdatesStoreFromAck() {
  console.log('\n--- 11. clearCommandHistory() updates the store from the backend ack, not optimistically ---');
  useRobotStore.getState().setCommandHistory([
    { id: 'x1', type: 'FORWARD', status: 'COMPLETED', createdAt: 1, acknowledgedAt: 2, startedAt: 3, completedAt: 4 },
  ]);

  const { io, port } = await startTestServer();
  let ackDelivered = false;
  io.on('connection', (socket) => {
    socket.on('command:clear-history', (ack) => {
      // Delay the ack so we can assert the store has NOT changed yet —
      // proves the frontend waits for backend confirmation instead of
      // clearing optimistically the moment the button is clicked.
      setTimeout(() => {
        ackDelivered = true;
        ack([]);
      }, 40);
    });
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  const clearPromise = client.clearCommandHistory();
  await wait(10);
  assert(
    !ackDelivered && useRobotStore.getState().commandHistory.length === 1,
    'commandHistory is still untouched before the backend ack arrives (no optimistic clear)',
  );

  await clearPromise;
  assert(
    useRobotStore.getState().commandHistory.length === 0,
    'commandHistory becomes empty once the backend ack is received',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyClearCommandHistoryEmitsRequest() {
  console.log('\n--- 12. clearCommandHistory() emits command:clear-history to the server ---');
  const { io, port } = await startTestServer();

  let received = false;
  io.on('connection', (socket) => {
    socket.on('command:clear-history', (ack) => {
      received = true;
      ack([]);
    });
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;

  await client.clearCommandHistory();
  assert(received, 'clearCommandHistory() emits command:clear-history to the backend');

  client.disconnect();
  await stopTestServer(io);
}

async function verifyConnectMeasuresRealLatency() {
  console.log('\n--- 14. Connecting triggers a real ping:latency round trip, stored as a real number ---');
  const { io, port } = await startTestServer();

  let pingsReceived = 0;
  io.on('connection', (socket) => {
    socket.on('ping:latency', (ack) => {
      pingsReceived += 1;
      if (typeof ack === 'function') ack();
    });
  });

  useRobotStore.getState().setConnectionLatencyMs(null);
  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  await wait(80);

  assert(pingsReceived >= 1, 'The client actually emits ping:latency to the backend on connect');
  const state = useRobotStore.getState();
  assert(
    typeof state.connectionLatencyMs === 'number' && state.connectionLatencyMs >= 0,
    'connectionLatencyMs becomes a real measured number (not a placeholder) after connecting',
  );

  client.disconnect();
  await stopTestServer(io);
}

async function verifyDisconnectResetsLatencyToNull() {
  console.log('\n--- 15. Disconnecting resets connectionLatencyMs to null (no stale/fake value survives) ---');
  const { io, port } = await startTestServer();
  io.on('connection', (socket) => {
    socket.on('ping:latency', (ack) => {
      if (typeof ack === 'function') ack();
    });
  });

  const client = createRobotSocketClient(`http://localhost:${port}`);
  const connectedPromise = waitForEvent(client.socket, 'connect');
  client.connect();
  await connectedPromise;
  await wait(80);

  assert(
    typeof useRobotStore.getState().connectionLatencyMs === 'number',
    'Sanity: connectionLatencyMs is a real number while connected',
  );

  const disconnectedPromise = waitForEvent(client.socket, 'disconnect');
  client.disconnect();
  await disconnectedPromise;
  await wait(20);

  assert(
    useRobotStore.getState().connectionLatencyMs === null,
    'connectionLatencyMs resets to null on disconnect instead of showing a stale/fake reading',
  );

  await stopTestServer(io);
}

async function run() {
  await verifyConnectedWithoutTelemetryIsNotConnected();
  await verifyTelemetryMakesConnected();
  await verifyTelemetryTimeoutDisconnects();
  await verifySocketDisconnectImmediatelyDisconnects();
  await verifyTelemetryResumeReconnects();
  await verifyCommandUpdateUpdatesStore();
  await verifyLastCommandUpdateAtUnaffectedByTelemetry();
  await verifyEmitsCommandStartAndStop();
  await verifyHistoryReceivedOnConnect();
  await verifyCommandUpdateUpsertsHistoryNoDuplicates();
  await verifyMultipleCommandsChronologicalOrder();
  await verifyReconnectRestoresHistory();
  await verifyFailedCommandFlowsIntoStore();
  await verifyClearCommandHistoryUpdatesStoreFromAck();
  await verifyClearCommandHistoryEmitsRequest();
  await verifyConnectMeasuresRealLatency();
  await verifyDisconnectResetsLatencyToNull();

  console.log('\nVerification complete.');
}

run();
