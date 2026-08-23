// Temporary debug/test page for verifying the real-time pipeline
// (socket connection, telemetry, command lifecycle). Not the final
// dashboard UI — safe to delete or replace once real components exist.
import { useEffect } from 'react';
import { useRobotStore } from '../state/robotStore.js';
import { robotSocketClient } from '../sockets/index.js';
import { createMovementHoldHandlers } from '../components/controls/movementHold.js';

const MOVEMENT_TYPES = ['FORWARD', 'BACKWARD', 'LEFT', 'RIGHT'];

function MovementButton({ type }) {
  const holdHandlers = createMovementHoldHandlers(type);

  return (
    <button
      type="button"
      {...holdHandlers}
      style={{ padding: '16px 24px', fontSize: '16px', touchAction: 'none' }}
    >
      {type}
    </button>
  );
}

export function DebugPage() {
  const connectionStatus = useRobotStore((state) => state.connectionStatus);
  const robot = useRobotStore((state) => state.robot);
  const command = useRobotStore((state) => state.command);

  useEffect(() => {
    robotSocketClient.connect();
    return () => robotSocketClient.disconnect();
  }, []);

  return (
    <div style={{ fontFamily: 'monospace', padding: '16px' }}>
      <h1>SolarOps Debug Page</h1>

      <section>
        <h2>Connection</h2>
        <div>frontend connectionStatus: {connectionStatus}</div>
        <div>robot connectionStatus: {robot.connectionStatus}</div>
      </section>

      <section>
        <h2>Telemetry</h2>
        <div>position: x={robot.position.x.toFixed(3)}, y={robot.position.y.toFixed(3)}</div>
        <div>heading: {robot.heading.toFixed(2)}</div>
        <div>speed: {robot.speed}</div>
        <div>battery: {robot.battery.toFixed(1)}</div>
        <div>activeCommand: {String(robot.activeCommand)}</div>
      </section>

      <section>
        <h2>Latest command</h2>
        <div>type: {String(command.type)}</div>
        <div>status: {String(command.status)}</div>
      </section>

      <section>
        <h2>Controls (press and hold)</h2>
        <div style={{ display: 'flex', gap: '8px' }}>
          {MOVEMENT_TYPES.map((type) => (
            <MovementButton key={type} type={type} />
          ))}
        </div>
      </section>
    </div>
  );
}
