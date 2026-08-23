// Floating manual controls: FORWARD / BACKWARD / LEFT / RIGHT / STOP.
// Command dispatch reuses the verified press-and-hold behavior from
// movementHold.js — this file only adds the D-pad layout and visual
// pressed-state feedback on top of it.
import { useState } from 'react';
import styles from './ControlPanel.module.css';
import { createMovementHoldHandlers } from './movementHold.js';
import { robotSocketClient } from '../../sockets/index.js';
import { ArrowIcon } from './icons.jsx';

const DIRECTIONS = [
  { type: 'FORWARD', rotate: 0, className: 'forward' },
  { type: 'BACKWARD', rotate: 180, className: 'backward' },
  { type: 'LEFT', rotate: -90, className: 'left' },
  { type: 'RIGHT', rotate: 90, className: 'right' },
];

function DirectionButton({ type, rotate, className }) {
  const [isActive, setIsActive] = useState(false);
  const holdHandlers = createMovementHoldHandlers(type);

  const onPointerDown = (event) => {
    setIsActive(true);
    holdHandlers.onPointerDown(event);
  };
  const onPointerUp = (event) => {
    setIsActive(false);
    holdHandlers.onPointerUp(event);
  };
  const onPointerCancel = (event) => {
    setIsActive(false);
    holdHandlers.onPointerCancel(event);
  };

  return (
    <button
      type="button"
      aria-label={type}
      className={`${styles.button} ${styles[className]} ${isActive ? styles.buttonActive : ''}`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <ArrowIcon className={styles.arrowIcon} style={{ transform: `rotate(${rotate}deg)` }} />
    </button>
  );
}

function StopButton() {
  const handleStop = () => robotSocketClient.stopCommand();

  return (
    <button type="button" aria-label="STOP" className={styles.stopButton} onPointerDown={handleStop}>
      <span className={styles.stopIcon} />
    </button>
  );
}

export function ControlPanel({ isBottomPanelExpanded = false }) {
  return (
    <div
      className={`${styles.floatingWrapper} ${isBottomPanelExpanded ? styles.floatingWrapperExpanded : ''}`}
    >
      <div className={styles.pad}>
        {DIRECTIONS.map(({ type, rotate, className }) => (
          <DirectionButton key={type} type={type} rotate={rotate} className={className} />
        ))}
        <StopButton />
      </div>
    </div>
  );
}
