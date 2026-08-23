import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { MOVEMENT_INTENTS } from '../simulation/constants.js';
import { COMMAND_STATES, canTransition } from './commandStates.js';
import { ACK_DELAY_MS, EXEC_DELAY_MS, STARTABLE_COMMAND_TYPES } from './constants.js';

const UPDATE_EVENT = 'update';

export class CommandManager {
  #robotSimulator;
  #activeCommand = null;
  #pendingTimer = null;
  #emitter = new EventEmitter();

  constructor(robotSimulator) {
    this.#robotSimulator = robotSimulator;
  }

  // Subscribes to command lifecycle changes (ACKNOWLEDGED, EXECUTING,
  // COMPLETED, CANCELLED). Returns an unsubscribe function.
  onUpdate(listener) {
    this.#emitter.on(UPDATE_EVENT, listener);
    return () => this.#emitter.off(UPDATE_EVENT, listener);
  }

  startCommand(type) {
    if (!STARTABLE_COMMAND_TYPES.includes(type)) {
      return { success: false, error: `Invalid command type: ${type}` };
    }

    if (this.#activeCommand) {
      return {
        success: false,
        error: 'ANOTHER_COMMAND_ACTIVE',
        activeCommand: this.getActiveCommand(),
      };
    }

    const command = {
      id: randomUUID(),
      type,
      status: COMMAND_STATES.SENT,
      createdAt: Date.now(),
      acknowledgedAt: null,
      startedAt: null,
      completedAt: null,
    };

    this.#activeCommand = command;
    this.#scheduleAcknowledge(command);

    return { success: true, command: this.#snapshot(command) };
  }

  stopActiveCommand() {
    const command = this.#activeCommand;
    if (!command) {
      return { success: false, error: 'NO_ACTIVE_COMMAND' };
    }

    this.#clearPendingTimer();

    if (command.status === COMMAND_STATES.EXECUTING) {
      this.#transition(command, COMMAND_STATES.COMPLETED);
      command.completedAt = Date.now();
      this.#robotSimulator.setMovementIntent(MOVEMENT_INTENTS.STOP);
      this.#notify(command);
    } else {
      this.#transition(command, COMMAND_STATES.CANCELLED);
      command.completedAt = Date.now();
      this.#notify(command);
    }

    this.#activeCommand = null;
    return { success: true, command: this.#snapshot(command) };
  }

  getActiveCommand() {
    return this.#activeCommand ? this.#snapshot(this.#activeCommand) : null;
  }

  #scheduleAcknowledge(command) {
    this.#pendingTimer = setTimeout(() => {
      // Guard against a stale timer firing for a command that was cancelled
      // (or otherwise superseded) after this timer was scheduled.
      if (this.#activeCommand !== command) {
        return;
      }
      if (!this.#transition(command, COMMAND_STATES.ACKNOWLEDGED)) {
        return;
      }
      command.acknowledgedAt = Date.now();
      this.#notify(command);
      this.#scheduleExecute(command);
    }, ACK_DELAY_MS);
  }

  #scheduleExecute(command) {
    this.#pendingTimer = setTimeout(() => {
      if (this.#activeCommand !== command) {
        return;
      }
      if (!this.#transition(command, COMMAND_STATES.EXECUTING)) {
        return;
      }
      command.startedAt = Date.now();
      this.#robotSimulator.setMovementIntent(command.type);
      this.#notify(command);
    }, EXEC_DELAY_MS);
  }

  #transition(command, newStatus) {
    if (!canTransition(command.status, newStatus)) {
      return false;
    }
    command.status = newStatus;
    return true;
  }

  #clearPendingTimer() {
    if (this.#pendingTimer !== null) {
      clearTimeout(this.#pendingTimer);
      this.#pendingTimer = null;
    }
  }

  #snapshot(command) {
    return { ...command };
  }

  #notify(command) {
    this.#emitter.emit(UPDATE_EVENT, this.#snapshot(command));
  }
}
