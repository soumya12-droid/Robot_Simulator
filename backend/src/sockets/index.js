// Socket.IO transport layer: connection wiring only. Command/telemetry
// event handlers are registered by other modules in a later phase.
export { initSocketServer, getIO } from './socketServer.js';
