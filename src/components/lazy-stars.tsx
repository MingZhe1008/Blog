"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

// Keep navigation interactive while the WebGL renderer downloads. This layer
// lives above the changing route so one canvas stays alive across sections.
const Sky = dynamic(() => import("./star-background").then(module => module.StarsCanvas), {
  ssr: false,
  loading: () => <div className="star-background" aria-hidden="true" />,
});

export function StarsCanvas() {
  // Give the header's small menu requests the first available connections.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return mounted ? <Sky /> : <div className="star-background" aria-hidden="true" />;
}
