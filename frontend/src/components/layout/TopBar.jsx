// Minimal top bar: branding, connection status, mission context.
import { useEffect, useState } from 'react';
import { useRobotStore } from '../../state/robotStore.js';
import styles from './TopBar.module.css';
import { SunIcon, SettingsIcon } from './icons.jsx';

function formatClockTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function useLiveClock() {
  const [time, setTime] = useState(() => formatClockTime(new Date()));

  useEffect(() => {
    const intervalId = setInterval(() => setTime(formatClockTime(new Date())), 1000);
    return () => clearInterval(intervalId);
  }, []);

  return time;
}

// No fallback number — until the first real ping:latency measurement lands
// (or after a disconnect resets it), there is nothing honest to show.
function formatLatency(connectionLatencyMs) {
  return connectionLatencyMs === null ? '—' : `${connectionLatencyMs} ms`;
}

export function TopBar({ robotName = 'SOLAR-BOT 01' }) {
  const connectionStatus = useRobotStore((state) => state.connectionStatus);
  const connectionLatencyMs = useRobotStore((state) => state.connectionLatencyMs);
  const time = useLiveClock();
  const isConnected = connectionStatus === 'CONNECTED';

  return (
    <header className={styles.topBar}>
      <div className={styles.section}>
        <SunIcon className={styles.sunIcon} />
        <div className={styles.brand}>
          <span className={styles.productName}>SOLAROPS</span>
          <span className={styles.subtitle}>ROBOT OPERATIONS CONSOLE</span>
        </div>
      </div>

      <div className={styles.section}>
        <span
          className={`${styles.statusDot} ${isConnected ? styles.statusDotConnected : styles.statusDotDisconnected}`}
        />
        <div className={styles.connection}>
          <span className={styles.statusText}>{connectionStatus}</span>
          <span className={styles.latency}>Latency: {formatLatency(connectionLatencyMs)}</span>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.robotInfo}>
          <span className={styles.robotLabel}>ROBOT</span>
          <span className={styles.robotName}>{robotName}</span>
        </div>
      </div>

      <div className={styles.section}>
        <span className={styles.time}>{time}</span>
        <button type="button" className={styles.settingsButton} aria-label="Settings">
          <SettingsIcon className={styles.settingsIcon} />
        </button>
      </div>
    </header>
  );
}
