"use client";

import {
  PointMaterial,
  Points,
  type PointsInstancesProps,
} from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import * as random from "maath/random";
import { Suspense, useRef, useState } from "react";
import { useReducedMotion } from "./use-reduced-motion";
import type { Points as ThreePoints } from "three";

function StarField(props: PointsInstancesProps) {
  const ref = useRef<ThreePoints | null>(null);
  const [sphere] = useState(() =>
    new Float32Array(random.inSphere(new Float32Array(5000), { radius: 1.2 })),
  );

  useFrame((_state, delta) => {
    if (ref.current && _state.frameloop === "always") {
      ref.current.rotation.x -= delta / 10;
      ref.current.rotation.y -= delta / 15;
    }
  });

  return (
    <group rotation={[0, 0, Math.PI / 4]}>
      <Points
        ref={ref}
        stride={3}
        positions={sphere}
        frustumCulled
        {...props}
      >
        <PointMaterial
          transparent
          color="#fff"
          size={0.002}
          sizeAttenuation
          depthWrite={false}
        />
      </Points>
    </group>
  );
}

export function StarsCanvas() {
  const reduced = useReducedMotion();
  return (
    <div className="star-background" aria-hidden="true">
      <Canvas
        className="star-background__canvas"
        camera={{ position: [0, 0, 1] }}
        frameloop={reduced ? "demand" : "always"}
        dpr={[1, 1.5]}
        gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
      >
        <Suspense fallback={null}>
          <StarField />
        </Suspense>
      </Canvas>
    </div>
  );
}
