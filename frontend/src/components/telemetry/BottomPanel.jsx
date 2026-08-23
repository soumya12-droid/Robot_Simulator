// Owns the collapsed/expanded rendering for the bottom region: either the
// existing TelemetryStrip (collapsed, default) or CommandActivityPanel
// (expanded) — never both, so there's no duplicate telemetry on screen.
// The expanded/collapsed flag itself is owned by App.jsx (lifted up so
// ControlPanel can also react to it), passed down here as a controlled prop.
import { TelemetryStrip } from './TelemetryStrip.jsx';
import { CommandActivityPanel } from './CommandActivityPanel.jsx';

export function BottomPanel({ isExpanded, onExpandedChange }) {
  if (isExpanded) {
    return <CommandActivityPanel onCollapse={() => onExpandedChange(false)} />;
  }

  return <TelemetryStrip onExpand={() => onExpandedChange(true)} />;
}
