import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';

import { env } from './config/env.js';
import { initSocketServer } from './sockets/index.js';
import { commandManager } from './commands/index.js';
import { robotSimulator } from './simulation/index.js';
import { TelemetryBroadcaster } from './telemetry/index.js';

const app = express();
app.use(cors({ origin: env.corsOrigin }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const httpServer = createServer(app);
const io = initSocketServer(httpServer, env.corsOrigin, commandManager);

robotSimulator.start();
const telemetryBroadcaster = new TelemetryBroadcaster(robotSimulator, io);
telemetryBroadcaster.start();

httpServer.listen(env.port, () => {
  console.log(`SolarOps backend listening on port ${env.port}`);
});
