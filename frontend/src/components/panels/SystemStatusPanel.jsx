// Left System Status panel: connection health + live robot/command status.
// Owns its own open/closed state and renders the toggle button that opens
// it, since no such button existed anywhere in the app yet.
import { useState } from 'react';
import { useRobotStore } from '../../state/robotStore.js';
import styles from './SystemStatusPanel.module.css';
import { HamburgerIcon, CloseIcon } from './icons.jsx';

const LATENCY_MS_PLACEHOLDER = 42;
const PACKET_LOSS_PLACEHOLDER = '0%';

function formatSpeed(speed) {
  return `${(speed ?? 0).toFixed(2)} m/s`;
}

function formatHeading(heading) {
  return `${Math.round(heading ?? 0)}°`;
}

function formatBattery(battery) {
  return `${Math.round(battery ?? 0)}%`;
}

function formatLastUpdate(timestamp) {
  if (!timestamp) {
    return '—';
  }
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function SystemStatusPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const connectionStatus = useRobotStore((state) => state.connectionStatus);
  const robot = useRobotStore((state) => state.robot);
  const command = useRobotStore((state) => state.command);
  // Latest command:update receipt — distinct from robot.lastUpdated, which
  // changes on every telemetry tick even with no command activity.
  const lastCommandUpdateAt = useRobotStore((state) => state.lastCommandUpdateAt);
  const battery = robot?.battery ?? 0;
  const isConnected = connectionStatus === 'CONNECTED';

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className={styles.toggleButton}
          aria-label="Open system status panel"
          onClick={() => setIsOpen(true)}
        >
          <HamburgerIcon />
        </button>
      )}

      {isOpen && (
        <div className={styles.panel}>
          <div className={styles.header}>
            <span className={styles.title}>SYSTEM STATUS</span>
            <button
              type="button"
              className={styles.closeButton}
              aria-label="Close system status panel"
              onClick={() => setIsOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>

          <div className={styles.content}>
            <div className={styles.row}>
              <span className={styles.rowLabel}>
                <span
                  className={`${styles.statusDot} ${isConnected ? styles.statusDotConnected : styles.statusDotDisconnected}`}
                />
                <span className={styles.connectionText}>{connectionStatus}</span>
              </span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Latency</span>
              <span className={styles.rowValue}>{LATENCY_MS_PLACEHOLDER} ms</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Packet Loss</span>
              <span className={styles.rowValue}>{PACKET_LOSS_PLACEHOLDER}</span>
            </div>

            <span className={styles.sectionTitle}>ROBOT STATUS</span>

            <div className={styles.row}>
              <span className={styles.rowLabel}>State</span>
              <span className={styles.badge}>{command?.status ?? 'IDLE'}</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Active Command</span>
              <span className={styles.rowValue}>{robot?.activeCommand ?? '—'}</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Speed</span>
              <span className={styles.rowValue}>{formatSpeed(robot?.speed)}</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Heading</span>
              <span className={styles.rowValue}>{formatHeading(robot?.heading)}</span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Battery</span>
              <span className={styles.batteryValue}>
                <span className={styles.batteryBarTrack}>
                  <span
                    className={styles.batteryBarFill}
                    style={{ width: `${Math.max(0, Math.min(100, battery))}%` }}
                  />
                </span>
                <span className={styles.rowValue}>{formatBattery(battery)}</span>
              </span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowLabel}>Last Update</span>
              <span className={styles.rowValue}>{formatLastUpdate(lastCommandUpdateAt)}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
