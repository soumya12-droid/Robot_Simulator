// Socket.IO client connection layer: receives backend events and updates
// the Zustand store. Emitting command:start/command:stop is exposed here
// for future control UI components to call.
import { createRobotSocketClient } from './socketClient.js';

const url = import.meta.env.VITE_BACKEND_WS_URL || 'http://localhost:4000';

export const robotSocketClient = createRobotSocketClient(url);
export { createRobotSocketClient };
