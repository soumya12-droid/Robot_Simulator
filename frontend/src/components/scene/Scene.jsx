// Live 3D viewport (solar farm + rover), driven by robotStore state.
// Solar farm environment still to come — this loads the rover model and
// drives its position/heading from the existing telemetry mirror.
import { Suspense, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useRobotStore } from '../../state/robotStore.js';

// encodeURI handles the spaces in the asset's original filename.
const ROVER_MODEL_URL = encodeURI('/models/Round Rover by Quaternius - ejdkcNgMpr.glb');
const ROVER_SCALE = 0.5;

function Rover() {
  const robot = useRobotStore((state) => state.robot);
  const { scene } = useGLTF(ROVER_MODEL_URL);
  const headingRad = (robot.heading * Math.PI) / 180;

  // The source model's own geometry isn't centered on its local origin, so
  // recenter it once here (horizontally, and vertically so it rests on the
  // ground) — the outer group below carries the robot's actual world
  // position/heading.
  const [pivotOffset, setPivotOffset] = useState([0, 0, 0]);

  useEffect(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    setPivotOffset([-center.x, -(center.y - size.y / 2), -center.z]);
  }, [scene]);

  // three.js rotates positive Y-axis angles counter-clockwise (viewed from
  // above), but the backend's heading increases clockwise (RIGHT increases
  // heading, matching compass-style bearings) — negate here so RIGHT visibly
  // turns the rover clockwise/rightward and LEFT turns it counter-clockwise/
  // leftward, without touching the heading value itself or the backend.
  //
  // Position must use the SAME convention as that rotation. Verified visually
  // (not just by formula): at heading 0 (rotation.y = 0, model in its
  // untouched default orientation), the model's visible front faces the
  // camera, which sits on the world +Z side — so this model's local forward
  // axis is +Z, not +X (an earlier attempt inferred +X from the wheelbase
  // being longer than it is wide, which was the wrong signal for this asset).
  // Working through rotation.y = -heading for a +Z-forward model gives a
  // facing vector of (-sin(heading), cos(heading)) in world (x, z). The
  // simulator's travel direction is (sin(heading), cos(heading)) in
  // (position.x, position.y). Negating x (not swapping x/y) is what makes
  // world (x, z) match that facing vector at every heading.
  return (
    <group position={[-robot.position.x, 0, robot.position.y]} rotation={[0, -headingRad, 0]}>
      <primitive object={scene} position={pivotOffset} scale={ROVER_SCALE} />
    </group>
  );
}

useGLTF.preload(ROVER_MODEL_URL);

export function Scene() {
  return (
    <div style={{ width: '100%', height: '70vh' }}>
      <Canvas camera={{ position: [0, 8, 13], fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[5, 10, 5]} intensity={1.2} />
        <Suspense fallback={null}>
          <Rover />
        </Suspense>
        <gridHelper args={[50, 50, '#3a332c', '#241f1b']} />
      </Canvas>
    </div>
  );
}
