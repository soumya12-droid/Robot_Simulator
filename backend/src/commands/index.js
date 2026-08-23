// Command lifecycle: SENT -> ACKNOWLEDGED -> EXECUTING -> COMPLETED, with
// FAILED/CANCELLED terminal states, driving the robot simulator's movement
// intent once a command reaches EXECUTING.
import { CommandManager } from './commandManager.js';
import { robotSimulator } from '../simulation/index.js';

export const commandManager = new CommandManager(robotSimulator);
export { CommandManager };
export { COMMAND_STATES } from './commandStates.js';
