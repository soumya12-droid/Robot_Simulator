// Press-and-hold movement command dispatch, shared by every control surface
// that offers FORWARD/BACKWARD/LEFT/RIGHT buttons. This is the same
// behavior verified via the debug page: start on press, stop on release —
// including pointercancel/lost-pointer — via pointer capture so releasing
// outside the button still stops the robot.
import { robotSocketClient } from '../../sockets/index.js';

export function createMovementHoldHandlers(type) {
  const handlePress = (event) => {
    try {
      event.target.setPointerCapture(event.pointerId);
    } catch {
      // Capture isn't available for every pointer/environment; not fatal —
      // the command must still fire.
    }
    robotSocketClient.startCommand(type);
  };

  const handleRelease = (event) => {
    if (event.target.hasPointerCapture?.(event.pointerId)) {
      event.target.releasePointerCapture(event.pointerId);
    }
    robotSocketClient.stopCommand();
  };

  return {
    onPointerDown: handlePress,
    onPointerUp: handleRelease,
    onPointerCancel: handleRelease,
  };
}
