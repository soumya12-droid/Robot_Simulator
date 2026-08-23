import { TELEMETRY_INTERVAL_MS } from './constants.js';

// Periodically broadcasts the robot simulator's current state to all
// connected Socket.IO clients. Reads state only through the simulator's
// public getState() — never touches its internals directly.
export class TelemetryBroadcaster {
  #robotSimulator;
  #io;
  #intervalId = null;

  constructor(robotSimulator, io) {
    this.#robotSimulator = robotSimulator;
    this.#io = io;
  }

  start() {
    if (this.#intervalId !== null) {
      return;
    }
    this.#intervalId = setInterval(() => {
      this.#io.emit('robot:telemetry', this.#robotSimulator.getState());
    }, TELEMETRY_INTERVAL_MS);
  }

  stop() {
    if (this.#intervalId === null) {
      return;
    }
    clearInterval(this.#intervalId);
    this.#intervalId = null;
  }
}
