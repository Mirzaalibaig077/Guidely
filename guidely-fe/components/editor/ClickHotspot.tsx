"use client";

import { useState } from "react";

interface ClickHotspotProps {
  x: number;
  y: number;
  tag: string | null;
  text: string | null;
}

export default function ClickHotspot({ x, y, tag, text }: ClickHotspotProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="absolute" style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%,-50%)" }}>
      <button
        onClick={() => setShow((v) => !v)}
        title="Recorded click target"
        className="w-7 h-7 rounded-full border-2 border-purple-400 bg-purple-500/30 hover:bg-purple-500/50 transition-colors flex items-center justify-center"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-purple-500" />
      </button>
      {show && (tag || text) && (
        <div className="absolute z-20 bottom-full mb-2 left-1/2 -translate-x-1/2 bg-purple-900 text-white text-xs rounded-lg px-3 py-2 whitespace-nowrap shadow-xl">
          {tag  && <div className="font-mono text-purple-300">&lt;{tag}&gt;</div>}
          {text && <div className="mt-0.5 text-white/90">{text}</div>}
        </div>
      )}
    </div>
  );
}
