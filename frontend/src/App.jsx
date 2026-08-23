import { useEffect, useState } from 'react';
import { TopBar } from './components/layout/TopBar.jsx';
import { ControlPanel } from './components/controls/ControlPanel.jsx';
import { BottomPanel } from './components/telemetry/BottomPanel.jsx';
import { Scene } from './components/scene/Scene.jsx';
import { SystemStatusPanel } from './components/panels/SystemStatusPanel.jsx';
import { robotSocketClient } from './sockets/index.js';

// Temporary: TopBar + Scene + ControlPanel + TelemetryStrip + SystemStatusPanel
// composed while the rest of the real dashboard UI is unbuilt.
function App() {
  // Lifted here (rather than owned inside BottomPanel) so ControlPanel can
  // also react to it and reposition itself above the taller expanded panel.
  const [isBottomPanelExpanded, setIsBottomPanelExpanded] = useState(false);

  useEffect(() => {
    robotSocketClient.connect();
    return () => robotSocketClient.disconnect();
  }, []);

  return (
    <>
      <TopBar />
      <Scene />
      <ControlPanel isBottomPanelExpanded={isBottomPanelExpanded} />
      <BottomPanel isExpanded={isBottomPanelExpanded} onExpandedChange={setIsBottomPanelExpanded} />
      <SystemStatusPanel />
    </>
  );
}

export default App;
