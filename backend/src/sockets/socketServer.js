import { Server } from 'socket.io';

let io = null;

// Attaches Socket.IO to the given HTTP server, logs connect/disconnect, and
// wires the command:start/command:stop events plus command lifecycle
// broadcasts to the given CommandManager. Telemetry is registered by other
// modules in a later phase.
export function initSocketServer(httpServer, corsOrigin, commandManager) {
  io = new Server(httpServer, {
    cors: { origin: corsOrigin },
  });

  commandManager?.onUpdate((command) => {
    io.emit('command:update', command);
  });

  io.on('connection', (socket) => {
    console.log(`[socket] client connected: ${socket.id}`);

    // Sent only to this socket, not broadcast — every other connected
    // client already has whatever history it received on its own connect.
    socket.emit('command:history', commandManager?.getCommandHistory() ?? []);

    socket.on('command:start', (payload) => {
      const result = commandManager.startCommand(payload?.type);
      socket.emit('command:result', result);
    });

    socket.on('command:stop', () => {
      const result = commandManager.stopActiveCommand();
      socket.emit('command:result', result);
    });

    // Ack-based response (not broadcast) — only the requesting client needs
    // the updated history, same as the connect-time command:history sync.
    socket.on('command:clear-history', (ack) => {
      const history = commandManager.clearHistory();
      if (typeof ack === 'function') {
        ack(history);
      }
    });

    // Lightweight round-trip latency probe: the client stamps its own send
    // time and measures elapsed time on ack receipt, so no clock sync or
    // payload is needed here — just ack immediately.
    socket.on('ping:latency', (ack) => {
      if (typeof ack === 'function') {
        ack();
      }
    });

    socket.on('disconnect', () => {
      console.log(`[socket] client disconnected: ${socket.id}`);
    });
  });

  return io;
}

export function getIO() {
  if (!io) {
    throw new Error('Socket.IO server has not been initialized. Call initSocketServer() first.');
  }
  return io;
}
