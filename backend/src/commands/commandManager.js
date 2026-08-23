import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { MOVEMENT_INTENTS } from '../simulation/constants.js';
import { COMMAND_STATES, canTransition } from './commandStates.js';
import {
  ACK_DELAY_MIN_MS,
  ACK_DELAY_MAX_MS,
  EXEC_DELAY_MIN_MS,
  EXEC_DELAY_MAX_MS,
  COMMAND_FAILURE_PROBABILITY,
  STARTABLE_COMMAND_TYPES,
} from './constants.js';

const UPDATE_EVENT = 'update';

function randomDelay(minMs, maxMs) {
  return minMs + Math.random() * (maxMs - minMs);
}

export class CommandManager {
  #robotSimulator;
  #failureProbability;
  #activeCommand = null;
  #pendingTimer = null;
  #emitter = new EventEmitter();
  // Every command ever created, in creation order. Holds the SAME object
  // reference that #activeCommand points to while it's live — lifecycle
  // transitions mutate that one object in place, so it's stored once and
  // never duplicated. Never removed from, so history survives COMPLETED/
  // CANCELLED (unlike #activeCommand, which is cleared to null).
  #history = [];

  constructor(robotSimulator, { failureProbability = COMMAND_FAILURE_PROBABILITY } = {}) {
    this.#robotSimulator = robotSimulator;
    this.#failureProbability = failureProbability;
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

    this.#reconcileWithSimulator();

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
    this.#history.push(command);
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

  // Every command ever created, oldest first, as safe snapshot copies —
  // mutating the returned array/objects cannot affect internal state.
  getCommandHistory() {
    return this.#history.map((command) => this.#snapshot(command));
  }

  // Drops completed/cancelled commands from history. A live #activeCommand
  // (same object reference) is kept so an in-progress command is never lost.
  clearHistory() {
    this.#history = this.#activeCommand ? [this.#activeCommand] : [];
    return this.getCommandHistory();
  }

  #scheduleAcknowledge(command) {
    this.#pendingTimer = setTimeout(() => {
      // Guard against a stale timer firing for a command that was cancelled
      // (or otherwise superseded) after this timer was scheduled.
      if (this.#activeCommand !== command) {
        return;
      }
      if (Math.random() < this.#failureProbability) {
        this.#fail(command);
        return;
      }
      if (!this.#transition(command, COMMAND_STATES.ACKNOWLEDGED)) {
        return;
      }
      command.acknowledgedAt = Date.now();
      this.#notify(command);
      this.#scheduleExecute(command);
    }, randomDelay(ACK_DELAY_MIN_MS, ACK_DELAY_MAX_MS));
  }

  #scheduleExecute(command) {
    this.#pendingTimer = setTimeout(() => {
      if (this.#activeCommand !== command) {
        return;
      }
      if (Math.random() < this.#failureProbability) {
        this.#fail(command);
        return;
      }
      if (!this.#transition(command, COMMAND_STATES.EXECUTING)) {
        return;
      }
      command.startedAt = Date.now();
      this.#robotSimulator.setMovementIntent(command.type);
      this.#notify(command);
    }, randomDelay(EXEC_DELAY_MIN_MS, EXEC_DELAY_MAX_MS));
  }

  // Packet-loss/failure path: the command never reaches (or never completes)
  // the simulator, so setMovementIntent is never called for it.
  #fail(command) {
    this.#transition(command, COMMAND_STATES.FAILED);
    command.completedAt = Date.now();
    this.#notify(command);
    this.#activeCommand = null;
  }

  // RobotSimulator can stop movement on its own (e.g. battery depleted)
  // without CommandManager ever being told — it just sets its internal
  // activeCommand to STOP. Without this check, a tracked EXECUTING command
  // would stay "active" forever, permanently rejecting every future
  // startCommand() with ANOTHER_COMMAND_ACTIVE. Detect that mismatch and
  // complete the stale command so the robot can be commanded again.
  #reconcileWithSimulator() {
    const command = this.#activeCommand;
    if (!command || command.status !== COMMAND_STATES.EXECUTING) {
      return;
    }

    if (this.#robotSimulator.getState().activeCommand !== command.type) {
      this.#clearPendingTimer();
      this.#transition(command, COMMAND_STATES.COMPLETED);
      command.completedAt = Date.now();
      this.#notify(command);
      this.#activeCommand = null;
    }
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
