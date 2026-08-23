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
  useRobotStore.getState().setCommand(command);
  const afterCommand = useRobotStore.getState();
  assert(afterCommand.command === command, 'command reflects the exact command object passed in');
  assert(afterCommand.command.status === 'EXECUTING', 'command.status updated');
  assert(afterCommand.robot === afterTelemetry.robot, 'robot state untouched by a command update');

  console.log('\n4. Connection status update');
  useRobotStore.getState().setConnectionStatus('CONNECTED');
  assert(useRobotStore.getState().connectionStatus === 'CONNECTED', "frontend connectionStatus updates to 'CONNECTED'");
  useRobotStore.getState().setConnectionStatus('RECONNECTING');
  assert(
    useRobotStore.getState().connectionStatus === 'RECONNECTING',
    "frontend connectionStatus updates to 'RECONNECTING'",
  );
  assert(
    useRobotStore.getState().robot === afterCommand.robot && useRobotStore.getState().command === afterCommand.command,
    'robot/command state untouched by a connection status update',
  );

  console.log('\nVerification complete.');
}

run();
