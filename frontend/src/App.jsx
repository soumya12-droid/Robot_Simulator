import { useEffect } from 'react';
import { TopBar } from './components/layout/TopBar.jsx';
import { ControlPanel } from './components/controls/ControlPanel.jsx';
import { TelemetryStrip } from './components/telemetry/TelemetryStrip.jsx';
import { Scene } from './components/scene/Scene.jsx';
import { robotSocketClient } from './sockets/index.js';

// Temporary: TopBar + Scene + ControlPanel + TelemetryStrip composed while
// the rest of the real dashboard UI is unbuilt.
function App() {
  useEffect(() => {
    robotSocketClient.connect();
    return () => robotSocketClient.disconnect();
  }, []);

  return (
    <>
      <TopBar />
      <Scene />
      <ControlPanel />
      <TelemetryStrip />
    </>
  );
}

export default App;
