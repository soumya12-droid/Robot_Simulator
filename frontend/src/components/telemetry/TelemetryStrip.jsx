// Minimal telemetry strip: position, heading, speed, battery. Detailed
// panels (network status, command history) built in a later phase.
import { useRobotStore } from '../../state/robotStore.js';
import styles from './TelemetryStrip.module.css';
import { PositionIcon, CompassIcon, SpeedIcon, BatteryIcon, ChevronUpIcon } from './icons.jsx';

function formatPosition(position) {
  const x = position?.x ?? 0;
  const y = position?.y ?? 0;
  return `${x.toFixed(2)} m, ${y.toFixed(2)} m`;
}

function formatHeading(heading) {
  return `${Math.round(heading ?? 0)}°`;
}

function formatSpeed(speed) {
  return `${(speed ?? 0).toFixed(2)} m/s`;
}

function formatBattery(battery) {
  return `${Math.round(battery ?? 0)}%`;
}

function TelemetrySection({ icon, label, value }) {
  return (
    <div className={styles.section}>
      {icon}
      <div className={styles.textGroup}>
        <span className={styles.label}>{label}</span>
        <span className={styles.value}>{value}</span>
      </div>
    </div>
  );
}

export function TelemetryStrip({ onExpand }) {
  const robot = useRobotStore((state) => state.robot);
  const battery = robot?.battery ?? 0;

  return (
    <footer className={styles.strip}>
      <div className={styles.sections}>
        <TelemetrySection
          icon={<PositionIcon className={styles.icon} />}
          label="Position (X, Y)"
          value={formatPosition(robot?.position)}
        />
        <div className={styles.separator} />
        <TelemetrySection
          icon={<CompassIcon className={styles.icon} />}
          label="Heading"
          value={formatHeading(robot?.heading)}
        />
        <div className={styles.separator} />
        <TelemetrySection
          icon={<SpeedIcon className={styles.icon} />}
          label="Speed"
          value={formatSpeed(robot?.speed)}
        />
        <div className={styles.separator} />
        <TelemetrySection
          icon={<BatteryIcon level={battery} className={styles.icon} />}
          label="Battery"
          value={formatBattery(battery)}
        />
      </div>

      <button type="button" className={styles.expandButton} aria-label="Expand telemetry details" onClick={onExpand}>
        <ChevronUpIcon className={styles.expandIcon} />
      </button>
    </footer>
  );
}
