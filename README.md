# SolarOps

A real-time robot control and monitoring console for a simulated solar-farm maintenance rover. An operator drives the rover with manual controls while watching it move inside a live 3D scene, with telemetry, command lifecycle, and connection health all surfaced in real time.

Built for the Team Lambda technical hiring challenge (Option 1: Frontend/App-heavy real-time robot control & monitoring application).

## Features

- **Manual drive controls** — a D-pad (Forward/Backward/Left/Right) sends movement commands over the socket; press-and-hold keeps the rover moving, release stops it.
- **Live 3D scene** — the rover renders in a 3D scene (grid environment) and moves in real time, driven entirely by telemetry from the backend (nothing about its position is computed on the frontend).
- **Telemetry strip** — position, heading, speed, and battery, refreshed 10 times a second straight from the simulator.
- **Battery simulation** — battery drains while the rover is moving and the rover auto-stops itself at 0%, independent of whatever command was active at the time.
- **Command lifecycle tracking** — every command an operator sends is visibly tracked through `SENT → ACKNOWLEDGED → EXECUTING → COMPLETED`, with `CANCELLED` (stopped early) and `FAILED` (simulated command failure — see below) as real, distinct outcomes rather than just success/failure.
- **Command Activity panel** — an expandable table of every command issued this session: time, command type, full lifecycle chain, final status (color-coded, with `FAILED` visually distinct from `CANCELLED`), and real ACK latency. Includes a Clear button that clears history on the backend first and only updates the UI once that's confirmed — never optimistically.
- **Connection health indicator** — reports CONNECTED only once telemetry is actually flowing, not just when the socket handshake succeeds, and correctly reflects reconnects and telemetry stalls.
- **Real measured connection latency** — the Latency figure in the top bar and System Status panel is an actual Socket.IO round-trip measurement (a lightweight `ping:latency` ack, re-measured every few seconds), not a fixed or simulated number. Shows `—` until the first real measurement lands.
- **Command Failure Rate** — the System Status panel derives this directly from command history (`FAILED` commands ÷ total), so it moves only when real failures happen; shows `—` until at least one command has been issued.
- **Simulated network conditions** — randomized command latency and a configurable command-failure probability, so the console behaves like it's talking to a rover over an imperfect link rather than a call that always succeeds instantly (see "How communication is simulated" below).
- **State survives reconnects** — a client that reconnects (tab refresh, dropped socket, etc.) gets the backend's current command history replayed to it, so commands issued while disconnected are restored as long as the backend process is still running.

## Setup

Requires Node.js 20+.

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Run both apps in separate terminals:

```bash
npm run dev:backend
npm run dev:frontend
```

- Backend: http://localhost:4000 (health check at `/health`)
- Frontend: http://localhost:5173

Lint and format:

```bash
npm run lint
npm run format
```

There's no automated test framework wired in — each backend/frontend module that needs behavioral verification ships with its own `verify.js` next to it (e.g. `backend/src/commands/verify.js`, `frontend/src/sockets/verify.js`). Run any of them directly with `node <path>/verify.js`; they spin up isolated instances (fresh simulator/command manager, or an ephemeral Socket.IO server) and print `PASS`/`FAIL` per assertion.

## Project structure

```
solarops/
├── backend/    Node + Express + Socket.IO server (all authoritative state)
│   └── src/
│       ├── simulation/   the rover itself — position, heading, battery
│       ├── commands/     command lifecycle state machine + history
│       ├── telemetry/    periodic state broadcast to clients
│       └── sockets/      Socket.IO wiring
├── frontend/   React + Vite dashboard (renders only, never simulates)
│   └── src/
│       ├── sockets/      Socket.IO client, mirrors backend events into the store
│       ├── state/        Zustand store — the single source of truth on the client
│       └── components/   layout, controls, telemetry strip, command activity panel, 3D scene
└── package.json   npm workspaces root
```

## Architecture

The rover and its command lifecycle live entirely on the backend. The frontend has no simulation logic of its own — it just renders whatever the backend last told it, so the 3D scene, telemetry strip, and command history are always a direct reflection of server state rather than something the UI is inferring or predicting.

```mermaid
flowchart LR
    subgraph Frontend
        UI[Operator UI\nControlPanel / TopBar]
        Store[Zustand store]
        Scene[3D Scene]
        Panel[Command Activity Panel]
    end

    subgraph Backend
        Sock[Socket.IO server]
        CM[CommandManager\nlifecycle state machine]
        Sim[RobotSimulator\nposition / heading / battery]
        TB[TelemetryBroadcaster]
    end

    UI -- "command:start / command:stop" --> Sock
    Sock --> CM
    CM -- "setMovementIntent()" --> Sim
    Sim -- "50ms tick" --> Sim
    TB -- "robot:telemetry @ 10Hz" --> Sock
    CM -- "command:update on every transition" --> Sock
    Sock -- "command:history on connect" --> Sock
    Sock --> Store
    Store --> Scene
    Store --> Panel
    Store --> UI
```

**Backend**, split by concern:
- `simulation/` — a tick-driven (50ms) rover model: position/heading integrate over time based on the current movement intent, battery drains while moving and the rover auto-stops at 0%.
- `commands/` — the command lifecycle state machine (`SENT → ACKNOWLEDGED → EXECUTING → COMPLETED`, with `CANCELLED`/`FAILED` branches). Only one command can be active at a time; a second `command:start` while one is in flight is rejected. Every command ever created is kept in an in-memory history, keyed by the same object reference the active command uses, so a lifecycle transition updates history in place instead of needing a second write path.
- `telemetry/` — a plain `setInterval` broadcasting the simulator's current state to every connected socket at 10Hz.
- `sockets/` — thin transport layer wiring the above into Socket.IO events. No business logic here on purpose — if you're looking for what a command actually *does*, that's in `commands/`, not `sockets/`.

**Frontend**, split by concern:
- `state/robotStore.js` — the one Zustand store. It never generates state, only mirrors the last thing the backend said (telemetry, active command, command history, connection status).
- `sockets/socketClient.js` — the only place that touches `socket.io-client`. Listens for backend events and writes them into the store; exposes `startCommand`/`stopCommand`/`clearCommandHistory` for components to call.
- `components/scene/` — the 3D viewport (React Three Fiber). Reads position/heading/battery from the store on every telemetry tick; doesn't simulate anything.
- `components/controls/`, `components/layout/`, `components/telemetry/` — the D-pad, top bar, and the collapsible telemetry strip / command activity table.

### A few decisions worth calling out

- **Zustand over Redux/Context** — the scene re-renders on every telemetry tick (10Hz), so selective subscriptions mattered more than boilerplate-reduction. Components only subscribe to the store slices they actually read.
- **Socket.IO over raw WebSocket** — didn't want to hand-roll reconnection/backoff for what's meant to demonstrate resilient real-time behavior, and Socket.IO's ack callbacks turned out to be a clean fit for request/response-style events like clearing history (see below).
- **No REST API for state** — everything that changes over time goes through sockets. The one HTTP route that exists (`/health`) is a liveness check, not part of the app's data flow.
- **History lives in-memory, keyed by object reference** — the command lifecycle machine mutates the same command object in place as it transitions (SENT → ACK → EXECUTING → ...), and history holds that same reference. That means a lifecycle update never has to "find and patch" a history row on the backend — it already changed. The frontend does the equivalent upsert-by-id when a `command:update` arrives, so a lifecycle transition updates the existing row instead of duplicating it.

## How communication is simulated

The frontend and backend are separate processes talking over Socket.IO, but on localhost that link is fast and essentially never drops a message on its own. So the *unreliable* parts of a real robot's network link — variable latency and the occasional command that never makes it through — are simulated deliberately inside `CommandManager`, rather than relying on the actual network to misbehave:

- **Variable latency**: the ACK delay (SENT → ACKNOWLEDGED) and EXEC delay (ACKNOWLEDGED → EXECUTING) are each randomized within a configured range (60–180ms) instead of a fixed constant, so command timing looks like it's crossing an imperfect link rather than a deterministic local call.
- **Simulated command failure (not literal packet loss)**: at both the ACK and EXEC transition points, there's an independent chance (`COMMAND_FAILURE_PROBABILITY`, 5% by default) that the command fails instead of progressing — modeling "the rover never carried out this instruction" as an outcome, not a dropped Socket.IO packet at the transport level (Socket.IO's own transport is reliable; nothing here is intercepting or discarding real messages). When it happens the command transitions straight to `FAILED` and the robot simulator is never told to move — `setMovementIntent()` is only ever called from the success path, so a failed command has zero physical effect on the rover.
- **Configurable, not hardcoded**: `CommandManager` takes an optional `failureProbability` in its constructor. Production uses the real default; the verify scripts pass `0` or `1` explicitly where they need deterministic (non-flaky) behavior, rather than relying on getting lucky with `Math.random()`.
- **Connection health, separately**: the frontend doesn't treat "socket connected" as "robot connected" — `connectionStatus` only reports CONNECTED once telemetry is actually flowing, and flips back to DISCONNECTED if telemetry goes quiet for more than a second (a watchdog timer reset on every `robot:telemetry` tick). That's meant to simulate the difference between "the wire is up" and "the robot is actually alive and reporting."
- **Full command history on reconnect**: any client that (re)connects — first time or after a drop — gets the backend's current command history via a one-time `command:history` emit, so a UI refresh or reconnect never loses what already happened.

That's the *simulated* unreliability, layered on top of a real link. Separately, the Latency figure shown in the UI is not simulated at all — it's a genuine round trip: the client stamps a timestamp, emits `ping:latency`, and the backend just acks it immediately (see `socketServer.js`); elapsed time on ack receipt is the real number, re-measured every 3 seconds and reset to `—` on disconnect. Likewise, Command Failure Rate in the System Status panel isn't a knob or a copy of `COMMAND_FAILURE_PROBABILITY` — it's counted directly from real command history (`FAILED` ÷ total), so it only reflects failures that actually happened in this session.

## Known limitations and trade-offs

- **Single global rover, single active command** — there's one `RobotSimulator` and one `CommandManager` instance for the whole backend process. This is a single-operator console, not a multi-tenant fleet dashboard; adding more rovers would mean keying everything by robot ID instead of assuming one.
- **No persistence** — command history and rover state live in memory and reset on backend restart. Fine for a live console, not fine if you need an audit trail that survives a deploy.
- **No auth** — anyone who can reach the socket can drive the rover. Out of scope for this challenge, but the first thing I'd add before this touched a real device.
- **No automated CI test suite** — verification is the `verify.js` scripts described above, run manually. They're thorough (assert-per-behavior, isolated instances per scenario) but there's no test runner, coverage report, or CI gate wired up yet.
- **Failure path is not directly controllable from the UI** — command failure is probabilistic (5% by default). The backend behavior is covered deterministically in verification scripts, but triggering and demonstrating a `FAILED` command through the UI requires repeated commands or a development-only configuration override. A debug control would make this easier to demo.

- **No camera modes / limited 3D polish** — the 3D scene renders the rover and its live position/heading, but extras like Follow/Orbit/Overhead camera switching weren't built out.
- **Unbounded in-memory history** — `CommandManager` never trims `#history`, so a very long-running session would keep accumulating command records until the "Clear" button is used. Not a problem at demo scale, would need a cap or pagination for a long-lived deployment.
