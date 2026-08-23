// Authoritative client-side mirror of robot/telemetry/command state.
// Fed by the socket layer in a later phase — this store never generates
// state itself, it only reflects whatever the backend last reported.
import { create } from 'zustand';

const initialRobotState = {
  position: { x: 0, y: 0 },
  heading: 0,
  speed: 0,
  battery: 100,
  connectionStatus: 'CONNECTED',
  activeCommand: null,
  lastUpdated: null,
};

const initialCommandState = {
  id: null,
  type: null,
  status: null,
  createdAt: null,
  acknowledgedAt: null,
  startedAt: null,
  completedAt: null,
};

export const useRobotStore = create((set) => ({
  robot: initialRobotState,
  command: initialCommandState,
  // The frontend's own Socket.IO connection status — distinct from
  // robot.connectionStatus, which mirrors the backend's simulated link.
  connectionStatus: 'DISCONNECTED',

  setRobotTelemetry: (telemetry) => set({ robot: telemetry }),
  setCommand: (command) => set({ command }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
}));
