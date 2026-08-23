// Telemetry generation and broadcast: position, heading, speed, battery,
// connection health, and timestamps, sent to all connected clients on a
// fixed interval via robot:telemetry.
export { TelemetryBroadcaster } from './telemetryBroadcaster.js';
export { TELEMETRY_INTERVAL_MS } from './constants.js';
