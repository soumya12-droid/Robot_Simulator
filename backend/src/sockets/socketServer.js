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

    socket.on('command:start', (payload) => {
      const result = commandManager.startCommand(payload?.type);
      socket.emit('command:result', result);
    });

    socket.on('command:stop', () => {
      const result = commandManager.stopActiveCommand();
      socket.emit('command:result', result);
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
