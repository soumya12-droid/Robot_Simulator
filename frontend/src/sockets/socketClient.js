// Socket.IO client connection: receives backend events and mirrors them
// into the Zustand store. This module never decides robot state itself —
// the backend remains the source of truth.
import { io } from 'socket.io-client';
import { useRobotStore } from '../state/robotStore.js';

// connectionStatus reflects telemetry health, not the raw transport: a
// connected socket with no telemetry (e.g. backend still starting up, or
// silently stalled) must not read as CONNECTED, and a burst of missed
// telemetry ticks must not immediately read as DISCONNECTED either.
const TELEMETRY_TIMEOUT_MS = 1000;

// How often to re-measure round-trip latency while connected. This is a
// real client-timestamped ack round trip (see backend's ping:latency
// handler), not a fabricated/placeholder number.
const LATENCY_PING_INTERVAL_MS = 3000;

export function createRobotSocketClient(url, options = {}) {
  const socket = io(url, { autoConnect: false, ...options });
  let telemetryTimeoutId = null;
  let latencyIntervalId = null;

  const clearTelemetryTimeout = () => {
    if (telemetryTimeoutId !== null) {
      clearTimeout(telemetryTimeoutId);
      telemetryTimeoutId = null;
    }
  };

  const resetTelemetryTimeout = () => {
    clearTelemetryTimeout();
    telemetryTimeoutId = setTimeout(() => {
      useRobotStore.getState().setConnectionStatus('DISCONNECTED');
    }, TELEMETRY_TIMEOUT_MS);
  };

  const measureLatency = () => {
    const sentAt = Date.now();
    socket.emit('ping:latency', () => {
      useRobotStore.getState().setConnectionLatencyMs(Date.now() - sentAt);
    });
  };

  const stopLatencyProbe = () => {
    if (latencyIntervalId !== null) {
      clearInterval(latencyIntervalId);
      latencyIntervalId = null;
    }
  };

  socket.on('connect', () => {
    measureLatency();
    stopLatencyProbe();
    latencyIntervalId = setInterval(measureLatency, LATENCY_PING_INTERVAL_MS);
  });

  socket.on('disconnect', () => {
    clearTelemetryTimeout();
    stopLatencyProbe();
    useRobotStore.getState().setConnectionStatus('DISCONNECTED');
    useRobotStore.getState().setConnectionLatencyMs(null);
  });

  socket.on('robot:telemetry', (telemetry) => {
    useRobotStore.getState().setRobotTelemetry(telemetry);
    useRobotStore.getState().setConnectionStatus('CONNECTED');
    resetTelemetryTimeout();
  });

  socket.on('command:update', (command) => {
    useRobotStore.getState().setCommand(command);
  });

  socket.on('command:history', (history) => {
    useRobotStore.getState().setCommandHistory(history);
  });

  return {
    socket,
    connect: () => socket.connect(),
    disconnect: () => socket.disconnect(),
    startCommand: (type) => socket.emit('command:start', { type }),
    stopCommand: () => socket.emit('command:stop'),
    // Ack-based: only updates the store once the backend confirms the
    // clear, never optimistically.
    clearCommandHistory: () =>
      new Promise((resolve) => {
        socket.emit('command:clear-history', (history) => {
          useRobotStore.getState().clearCommandHistory(history);
          resolve(history);
        });
      }),
  };
}
