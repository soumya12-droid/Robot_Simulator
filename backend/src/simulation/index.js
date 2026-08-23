// Robot simulation: position, heading, battery, and continuous movement
// over time, driven by a movement intent (FORWARD/BACKWARD/LEFT/RIGHT/STOP).
import { RobotSimulator } from './robotSimulator.js';

export const robotSimulator = new RobotSimulator();
export { RobotSimulator };
export { MOVEMENT_INTENTS } from './constants.js';
