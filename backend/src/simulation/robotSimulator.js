import {
  TICK_RATE_MS,
  MOVEMENT_SPEED,
  TURN_SPEED,
  BATTERY_DRAIN_RATE,
  MOVEMENT_INTENTS,
} from './constants.js';

function normalizeHeading(heading) {
  return ((heading % 360) + 360) % 360;
}

function createInitialState() {
  return {
    position: { x: 0, y: 0 },
    heading: 0,
    speed: 0,
    battery: 100,
    connectionStatus: 'CONNECTED',
    activeCommand: null,
    lastUpdated: null,
  };
}

export class RobotSimulator {
  constructor() {
    this.state = createInitialState();
    this.intervalId = null;
    this.lastTickAt = null;
  }

  start() {
    if (this.intervalId !== null) {
      return;
    }
    this.lastTickAt = Date.now();
    this.intervalId = setInterval(() => this.#tick(), TICK_RATE_MS);
  }

  stop() {
    if (this.intervalId === null) {
      return;
    }
    clearInterval(this.intervalId);
    this.intervalId = null;
    this.lastTickAt = null;
  }

  getState() {
    return {
      ...this.state,
      position: { ...this.state.position },
    };
  }

  setMovementIntent(intent) {
    if (!Object.values(MOVEMENT_INTENTS).includes(intent)) {
      return;
    }
    this.state.activeCommand = intent;
  }

  #tick() {
    const now = Date.now();
    const deltaTime = (now - this.lastTickAt) / 1000;
    this.lastTickAt = now;

    this.#applyMovement(deltaTime);
    this.#applyBattery(deltaTime);

    this.state.heading = normalizeHeading(this.state.heading);
    this.state.lastUpdated = now;
  }

  #applyMovement(deltaTime) {
    const { activeCommand } = this.state;

    if (activeCommand === MOVEMENT_INTENTS.LEFT) {
      this.state.speed = 0;
      this.state.heading -= TURN_SPEED * deltaTime;
      return;
    }

    if (activeCommand === MOVEMENT_INTENTS.RIGHT) {
      this.state.speed = 0;
      this.state.heading += TURN_SPEED * deltaTime;
      return;
    }

    if (activeCommand === MOVEMENT_INTENTS.FORWARD || activeCommand === MOVEMENT_INTENTS.BACKWARD) {
      const direction = activeCommand === MOVEMENT_INTENTS.FORWARD ? 1 : -1;
      this.state.speed = MOVEMENT_SPEED;

      const headingRad = (this.state.heading * Math.PI) / 180;
      const distance = MOVEMENT_SPEED * deltaTime;

      this.state.position.x += Math.sin(headingRad) * distance * direction;
      this.state.position.y += Math.cos(headingRad) * distance * direction;
      return;
    }

    this.state.speed = 0;
  }

  #applyBattery(deltaTime) {
    const isTranslating =
      this.state.activeCommand === MOVEMENT_INTENTS.FORWARD ||
      this.state.activeCommand === MOVEMENT_INTENTS.BACKWARD;

    if (!isTranslating || this.state.battery <= 0) {
      return;
    }

    this.state.battery = Math.max(0, this.state.battery - BATTERY_DRAIN_RATE * deltaTime);

    if (this.state.battery === 0) {
      this.state.speed = 0;
      this.state.activeCommand = MOVEMENT_INTENTS.STOP;
    }
  }
}
