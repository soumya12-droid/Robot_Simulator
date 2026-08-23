// Socket.IO client connection: receives backend events and mirrors them
// into the Zustand store. This module never decides robot state itself —
// the backend remains the source of truth.
import { io } from 'socket.io-client';
import { useRobotStore } from '../state/robotStore.js';

export function createRobotSocketClient(url, options = {}) {
  const socket = io(url, { autoConnect: false, ...options });

  socket.on('connect', () => {
    useRobotStore.getState().setConnectionStatus('CONNECTED');
  });

  socket.on('disconnect', () => {
    useRobotStore.getState().setConnectionStatus('DISCONNECTED');
  });

  socket.on('robot:telemetry', (telemetry) => {
    useRobotStore.getState().setRobotTelemetry(telemetry);
  });

  socket.on('command:update', (command) => {
    useRobotStore.getState().setCommand(command);
  });

  return {
    socket,
    connect: () => socket.connect(),
    disconnect: () => socket.disconnect(),
    startCommand: (type) => socket.emit('command:start', { type }),
    stopCommand: () => socket.emit('command:stop'),
  };
}
