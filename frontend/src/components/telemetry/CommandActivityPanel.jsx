// Expanded bottom panel: command lifecycle activity. Replaces the collapsed
// TelemetryStrip entirely while open (see BottomPanel.jsx).
//
// Renders real rows from the store's commandHistory (synced from the
// backend's command:history + kept current via command:update — see
// state/robotStore.js and sockets/socketClient.js). No fabricated data.
import { useRobotStore } from '../../state/robotStore.js';
import { robotSocketClient } from '../../sockets/index.js';
import styles from './CommandActivityPanel.module.css';
import { ChevronUpIcon } from './icons.jsx';

// Each row's own most-recent real lifecycle timestamp — a multi-row table
// can't rely on a single global "last update" time the way the old
// single-command view did.
function formatRowTime(command) {
  const timestamp = command.completedAt ?? command.startedAt ?? command.acknowledgedAt ?? command.createdAt;
  if (!timestamp) {
    return '—';
  }
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Latency derived from the command's own real timestamps (SENT -> ACK), not
// invented data.
function formatLatency(command) {
  if (!command?.createdAt || !command?.acknowledgedAt) {
    return '—';
  }
  return `${command.acknowledgedAt - command.createdAt} ms`;
}

function buildLifecycleChain(command) {
  const stages = ['SENT'];
  if (command.acknowledgedAt) {
    stages.push('ACK');
  }
  if (command.startedAt) {
    stages.push('EXECUTING');
  }
  if (command.completedAt) {
    stages.push(command.status ?? 'DONE');
  }
  return stages.join(' → ');
}

function statusClassName(status) {
  if (status === 'EXECUTING') {
    return styles.statusExecuting;
  }
  if (status === 'COMPLETED') {
    return styles.statusCompleted;
  }
  if (status === 'FAILED') {
    return styles.statusFailed;
  }
  if (status === 'CANCELLED') {
    return styles.statusCancelled;
  }
  return styles.statusPending;
}

export function CommandActivityPanel({ onCollapse }) {
  const commandHistory = useRobotStore((state) => state.commandHistory);
  // Store keeps chronological (oldest-first, matching creation/append
  // order); newest-first is purely a display choice for this table.
  const rows = [...commandHistory].reverse();
  const hasHistory = rows.length > 0;

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>COMMAND ACTIVITY</span>
        <button
          type="button"
          className={styles.collapseButton}
          aria-label="Collapse command activity"
          onClick={onCollapse}
        >
          <ChevronUpIcon className={styles.collapseIcon} />
        </button>
        <button
          type="button"
          className={styles.clearButton}
          onClick={() => robotSocketClient.clearCommandHistory()}
        >
          Clear
        </button>
      </div>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <colgroup>
            <col className={styles.colTime} />
            <col className={styles.colCommand} />
            <col className={styles.colLifecycle} />
            <col className={styles.colStatus} />
            <col className={styles.colLatency} />
          </colgroup>
          <thead>
            <tr>
              <th>Time</th>
              <th>Command</th>
              <th>Lifecycle</th>
              <th>Status</th>
              <th>Latency</th>
            </tr>
          </thead>
          <tbody>
            {hasHistory ? (
              rows.map((command) => (
                <tr key={command.id}>
                  <td>{formatRowTime(command)}</td>
                  <td>{command.type}</td>
                  <td className={styles.lifecycleCell}>{buildLifecycleChain(command)}</td>
                  <td>
                    <span className={`${styles.statusBadge} ${statusClassName(command.status)}`}>
                      {command.status}
                    </span>
                  </td>
                  <td>{formatLatency(command)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className={styles.emptyState}>
                  No command activity yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
