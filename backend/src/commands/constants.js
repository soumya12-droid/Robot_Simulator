import { MOVEMENT_INTENTS } from '../simulation/constants.js';

// Simulated network jitter: each command's ACK/EXEC delay is randomized
// within these ranges rather than fixed, so lifecycle timing varies like a
// real link would.
export const ACK_DELAY_MIN_MS = 60;
export const ACK_DELAY_MAX_MS = 180;
export const EXEC_DELAY_MIN_MS = 60;
export const EXEC_DELAY_MAX_MS = 180;

// Chance a command is lost/fails at either the ACK or EXEC stage (checked
// independently at each), simulating packet loss. Configurable per
// CommandManager instance via the constructor — see commandManager.js.
export const COMMAND_FAILURE_PROBABILITY = 0.05;

// STOP is not a startable lifecycle command — it is only reached through
// stopActiveCommand().
export const STARTABLE_COMMAND_TYPES = Object.freeze([
  MOVEMENT_INTENTS.FORWARD,
  MOVEMENT_INTENTS.BACKWARD,
  MOVEMENT_INTENTS.LEFT,
  MOVEMENT_INTENTS.RIGHT,
]);
