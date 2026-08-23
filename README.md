# SolarOps

A real-time robot control and monitoring console for a simulated solar-farm maintenance rover. An operator drives the rover through manual controls while watching it move inside a live 3D solar farm, with telemetry, command lifecycle, and network health surfaced in real time.

## Architecture overview

The frontend never contains simulation logic — it renders whatever state the backend broadcasts. That state flows one way, from simulation to screen:

```
operator input → frontend UI → socket → backend command handling
                                              │
                                   robot simulation + network simulation
                                              │
                                     telemetry generation → socket
                                              │
                                    frontend state → 3D scene / UI
```

**Backend** owns all authoritative state and is split by concern:
- `sockets/` — Socket.IO wiring (transport only)
- `commands/` — command lifecycle state machine (SENT → ACKNOWLEDGED → EXECUTING → COMPLETED, with FAILED/CANCELLED) and command history
- `simulation/` — the rover itself: position, heading, battery, continuous movement
- `network/` — simulated latency, delayed ACKs, packet loss, disconnects, reconnection
- `telemetry/` — periodic telemetry snapshots broadcast to clients

**Frontend** only renders and reacts:
- `sockets/` — Socket.IO client connection
- `state/` — client-side mirror of backend state (Zustand)
- `components/scene/` — the live 3D viewport (React Three Fiber), driven entirely by state, never simulating on its own
- `components/layout`, `components/controls`, `components/telemetry` — top bar, floating controls, telemetry strip, and (later) drawer panels
- `hooks/`, `api/` — reusable hooks and any REST calls

No database and no authentication — the rover is simulated in-process, and there is no persisted or multi-user state to justify either yet.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite | fast dev loop, minimal config |
| 3D scene | React Three Fiber + Three.js + drei | declarative Three.js that fits React's component model |
| Frontend state | Zustand | minimal boilerplate, selective subscriptions (important for a scene re-rendering on every telemetry tick) |
| Backend | Node.js + Express | health/status HTTP endpoints alongside the socket server |
| Real-time transport | Socket.IO | built-in reconnection semantics, room support if needed later |
| Linting/formatting | ESLint (flat config) + Prettier | consistent style across both workspaces |

## Project structure

```
solarops/
├── frontend/   React + Vite app
├── backend/    Node + Express + Socket.IO server
└── package.json   npm workspaces root
```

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

## Planned development phases

1. **Foundation** (this phase) — monorepo, tooling, folder structure, empty architectural boundaries.
2. **Simulation core** — backend robot simulation loop, command lifecycle state machine, telemetry generation, socket event contracts.
3. **Network simulation** — latency, packet loss, disconnects, stale telemetry, reconnection.
4. **Dashboard UI** — top bar, floating controls, telemetry strip, drawer panels, golden-hour visual design.
5. **3D scene** — solar farm environment, rover model, camera modes (Follow, Orbit, Overhead), driven by live state.
6. **Polish** — command history/activity log, refined failure-state visibility, end-to-end real-time verification.
