// 10 Hz: smooth for a live dashboard, well below the simulator's 50ms tick
// rate so we are not broadcasting on every simulation tick.
export const TELEMETRY_INTERVAL_MS = 100;
