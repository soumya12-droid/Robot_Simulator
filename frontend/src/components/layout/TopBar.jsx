// Minimal top bar: branding, connection status, mission context. Values are
// accepted as props (with sensible defaults) so a parent can later wire
// connectionStatus straight from useRobotStore without changing this file.
import styles from './TopBar.module.css';
import { SunIcon, SettingsIcon } from './icons.jsx';

// Static for now (per phase scope) — swap for a ticking clock later by
// calling this on an interval instead of once at render.
function formatClockTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function TopBar({
  connectionStatus = 'CONNECTED',
  latencyMs = 42,
  robotName = 'SOLAR-BOT 01',
  time = formatClockTime(new Date()),
}) {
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
          <span className={styles.latency}>Latency: {latencyMs} ms</span>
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
