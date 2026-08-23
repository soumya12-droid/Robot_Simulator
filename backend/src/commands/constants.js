import { MOVEMENT_INTENTS } from '../simulation/constants.js';

export const ACK_DELAY_MS = 100;
export const EXEC_DELAY_MS = 100;

// STOP is not a startable lifecycle command — it is only reached through
// stopActiveCommand().
export const STARTABLE_COMMAND_TYPES = Object.freeze([
  MOVEMENT_INTENTS.FORWARD,
  MOVEMENT_INTENTS.BACKWARD,
  MOVEMENT_INTENTS.LEFT,
  MOVEMENT_INTENTS.RIGHT,
]);
