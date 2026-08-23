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
  // Every command the backend has told us about, oldest first. Loaded in
  // full on command:history (see sockets/socketClient.js), then kept in
  // sync by setCommand: a command:update with an id already in this array
  // replaces that entry in place, a new id is appended — never duplicated.
  commandHistory: [],
  // The frontend's own Socket.IO connection status — distinct from
  // robot.connectionStatus, which mirrors the backend's simulated link.
  // Driven by telemetry health (see sockets/socketClient.js), not just the
  // raw Socket.IO connect/disconnect events.
  connectionStatus: 'DISCONNECTED',
  // Timestamp of the most recent command:update (ACKNOWLEDGED/EXECUTING/
  // COMPLETED/CANCELLED) receipt — distinct from robot.lastUpdated, which
  // changes on every telemetry tick.
  lastCommandUpdateAt: null,
  // Real measured Socket.IO round-trip time in ms (see sockets/socketClient.js
  // ping:latency probe) — null until the first measurement completes, and
  // reset to null on disconnect. Never a fabricated/placeholder number.
  connectionLatencyMs: null,

  setRobotTelemetry: (telemetry) => set({ robot: telemetry }),
  setCommand: (command) =>
    set((state) => {
      const existingIndex = state.commandHistory.findIndex((entry) => entry.id === command.id);
      const commandHistory =
        existingIndex === -1
          ? [...state.commandHistory, command]
          : state.commandHistory.map((entry, index) => (index === existingIndex ? command : entry));

      return { command, commandHistory, lastCommandUpdateAt: Date.now() };
    }),
  // Full replace — used only for the one-time command:history sync on
  // connect. Subsequent updates go through setCommand's upsert instead.
  setCommandHistory: (commandHistory) => set({ commandHistory }),
  // Applies the backend's post-clear history (see sockets/socketClient.js
  // clearCommandHistory) — called only once the backend confirms, never
  // optimistically.
  clearCommandHistory: (commandHistory) => set({ commandHistory }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setConnectionLatencyMs: (connectionLatencyMs) => set({ connectionLatencyMs }),
}));
