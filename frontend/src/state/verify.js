// Manual verification script for the robot Zustand store.
// Run directly: node frontend/src/state/verify.js
// Not imported by application code. Zustand stores work standalone outside
// React, so this exercises the store directly via getState()/actions.
import { useRobotStore } from './robotStore.js';

function assert(condition, message) {
  console.log(`${condition ? 'PASS' : 'FAIL'} - ${message}`);
  return condition;
}

function run() {
  console.log('\n1. Initial state');
  const initial = useRobotStore.getState();
  console.log(initial.robot, initial.command, initial.connectionStatus);

  assert(
    initial.robot.position.x === 0 && initial.robot.position.y === 0,
    'robot.position starts at (0, 0)',
  );
  assert(initial.robot.heading === 0, 'robot.heading starts at 0');
  assert(initial.robot.speed === 0, 'robot.speed starts at 0');
  assert(initial.robot.battery === 100, 'robot.battery starts at 100');
  assert(initial.robot.connectionStatus === 'CONNECTED', 'robot.connectionStatus starts CONNECTED');
  assert(initial.robot.activeCommand === null, 'robot.activeCommand starts null');
  assert(initial.robot.lastUpdated === null, 'robot.lastUpdated starts null');
  assert(
    initial.command.id === null &&
      initial.command.type === null &&
      initial.command.status === null,
    'command starts with null id/type/status',
  );
  assert(initial.connectionStatus === 'DISCONNECTED', "frontend connectionStatus starts 'DISCONNECTED'");
  assert(initial.lastCommandUpdateAt === null, 'lastCommandUpdateAt starts null');
  assert(Array.isArray(initial.commandHistory) && initial.commandHistory.length === 0, 'commandHistory starts as an empty array');
  assert(initial.connectionLatencyMs === null, 'connectionLatencyMs starts null (no fabricated default)');

  console.log('\n2. Telemetry update');
  const telemetry = {
    position: { x: 1.5, y: 2.25 },
    heading: 90,
    speed: 2,
    battery: 87.5,
    connectionStatus: 'CONNECTED',
    activeCommand: 'FORWARD',
    lastUpdated: 1700000000000,
  };
  useRobotStore.getState().setRobotTelemetry(telemetry);
  const afterTelemetry = useRobotStore.getState();
  assert(afterTelemetry.robot === telemetry, 'robot reflects the exact telemetry object passed in');
  assert(afterTelemetry.robot.position.x === 1.5, 'robot.position.x updated');
  assert(afterTelemetry.robot.heading === 90, 'robot.heading updated');
  assert(afterTelemetry.robot.activeCommand === 'FORWARD', 'robot.activeCommand updated');
  assert(afterTelemetry.command === initial.command, 'command state untouched by a telemetry update');

  console.log('\n3. Command update');
  const command = {
    id: 'abc-123',
    type: 'FORWARD',
    status: 'EXECUTING',
    createdAt: 1700000000000,
    acknowledgedAt: 1700000000100,
    startedAt: 1700000000200,
    completedAt: null,
  };
  const beforeSetCommand = Date.now();
  useRobotStore.getState().setCommand(command);
  const afterSetCommand = Date.now();
  const afterCommand = useRobotStore.getState();
  assert(afterCommand.command === command, 'command reflects the exact command object passed in');
  assert(afterCommand.command.status === 'EXECUTING', 'command.status updated');
  assert(afterCommand.robot === afterTelemetry.robot, 'robot state untouched by a command update');
  assert(
    afterCommand.lastCommandUpdateAt >= beforeSetCommand && afterCommand.lastCommandUpdateAt <= afterSetCommand,
    'lastCommandUpdateAt stamped at the moment setCommand() is called',
  );
  assert(
    afterCommand.commandHistory.length === 1 && afterCommand.commandHistory[0] === command,
    'A new command id is appended to commandHistory',
  );

  console.log('\n3a. Lifecycle update on the same id upserts, never duplicates');
  const acknowledgedThenExecuting = { ...command, status: 'COMPLETED', completedAt: 1700000000300 };
  useRobotStore.getState().setCommand(acknowledgedThenExecuting);
  const afterUpsert = useRobotStore.getState();
  assert(afterUpsert.commandHistory.length === 1, 'Same id updates the existing entry, not a new one');
  assert(
    afterUpsert.commandHistory[0] === acknowledgedThenExecuting && afterUpsert.commandHistory[0].status === 'COMPLETED',
    'The existing history entry reflects the latest status',
  );

  console.log('\n3b2. A second, different command id appends and preserves order');
  const secondCommand = {
    id: 'def-456',
    type: 'LEFT',
    status: 'SENT',
    createdAt: 1700000001000,
    acknowledgedAt: null,
    startedAt: null,
    completedAt: null,
  };
  useRobotStore.getState().setCommand(secondCommand);
  const afterSecond = useRobotStore.getState();
  assert(
    afterSecond.commandHistory.length === 2 &&
      afterSecond.commandHistory[0].id === 'abc-123' &&
      afterSecond.commandHistory[1] === secondCommand,
    'commandHistory preserves chronological (creation) order: first command stays first, new one appended',
  );

  console.log('\n3c. setCommandHistory() fully replaces the array');
  const fullHistory = [
    { id: 'h1', type: 'FORWARD', status: 'COMPLETED', createdAt: 1, acknowledgedAt: 2, startedAt: 3, completedAt: 4 },
    { id: 'h2', type: 'RIGHT', status: 'CANCELLED', createdAt: 5, acknowledgedAt: null, startedAt: null, completedAt: 6 },
  ];
  useRobotStore.getState().setCommandHistory(fullHistory);
  const afterHistoryLoad = useRobotStore.getState();
  assert(
    afterHistoryLoad.commandHistory === fullHistory && afterHistoryLoad.commandHistory.length === 2,
    'setCommandHistory() replaces commandHistory wholesale (used for the command:history sync on connect)',
  );
  assert(
    afterHistoryLoad.command === afterSecond.command,
    'setCommandHistory() does not touch the latest command field',
  );

  console.log('\n3d. clearCommandHistory() replaces commandHistory without touching command');
  useRobotStore.getState().clearCommandHistory([]);
  const afterClear = useRobotStore.getState();
  assert(afterClear.commandHistory.length === 0, 'clearCommandHistory([]) empties commandHistory');
  assert(afterClear.command === afterHistoryLoad.command, 'clearCommandHistory() does not touch the latest command field');

  console.log('\n3b. lastCommandUpdateAt unaffected by telemetry');
  const lastCommandUpdateAtBefore = useRobotStore.getState().lastCommandUpdateAt;
  useRobotStore.getState().setRobotTelemetry({ ...telemetry, position: { x: 9, y: 9 } });
  const afterExtraTelemetry = useRobotStore.getState();
  assert(
    afterExtraTelemetry.lastCommandUpdateAt === lastCommandUpdateAtBefore,
    'lastCommandUpdateAt does not change from a telemetry-only update',
  );

  console.log('\n3e. setConnectionLatencyMs() sets/resets the real measured latency');
  useRobotStore.getState().setConnectionLatencyMs(37);
  assert(useRobotStore.getState().connectionLatencyMs === 37, 'connectionLatencyMs reflects a real measurement');
  useRobotStore.getState().setConnectionLatencyMs(null);
  assert(useRobotStore.getState().connectionLatencyMs === null, 'connectionLatencyMs resets to null (e.g. on disconnect)');

  console.log('\n4. Connection status update');
  useRobotStore.getState().setConnectionStatus('CONNECTED');
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', "frontend connectionStatus updates to 'CONNECTED'");
  useRobotStore.getState().setConnectionStatus('RECONNECTING');
  assert(
    useRobotStore.getState().connectionStatus === 'RECONNECTING',
    "frontend connectionStatus updates to 'RECONNECTING'",
  );
  assert(
    useRobotStore.getState().robot === afterExtraTelemetry.robot &&
      useRobotStore.getState().command === afterSecond.command,
    'robot/command state untouched by a connection status update',
  );

  console.log('\nVerification complete.');
}

run();
