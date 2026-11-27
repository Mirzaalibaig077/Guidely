"use client";

import { useEffect, useState } from "react";
import type { Step, StepPhase } from "@/lib/types";
import BlinkingArrow from "./BlinkingArrow";

interface ScreenshotProps {
  step: Step;
  phase: StepPhase;
  onEnterEnd: () => void;
  onZoomInEnd: () => void;
  onZoomOutEnd: () => void;
  onExitEnd: () => void;
  onHotspotClick: () => void;
}

export default function Screenshot({ step, phase, onEnterEnd, onZoomInEnd, onZoomOutEnd, onExitEnd, onHotspotClick }: ScreenshotProps) {
  const coordX = step.coord_x;
  const coordY = step.coord_y;
  const viewportWidth = step.viewport_width;
  const viewportHeight = step.viewport_height;
  const hasHotspot = coordX !== null && coordY !== null && viewportWidth !== null && viewportHeight !== null;

  // Convert absolute pixels to percentages for positioning
  let xPercent = 50;
  let yPercent = 50;

  if (hasHotspot) {
    xPercent = (coordX / viewportWidth) * 100;
    yPercent = (coordY / viewportHeight) * 100;
  }

  const ox = `${xPercent}%`;
  const oy = `${yPercent}%`;

  const [focusZoom, setFocusZoom] = useState(false);

  useEffect(() => {
    setFocusZoom(phase === "active");
  }, [phase]);

  useEffect(() => {
    if (phase === "zooming-in") {
      const timeout = setTimeout(onZoomInEnd, 500);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [phase, onZoomInEnd]);

  useEffect(() => {
    if (phase === "zooming-out") {
      const timeout = setTimeout(onZoomOutEnd, 300);
      return () => clearTimeout(timeout);
    }
    return undefined;
  }, [phase, onZoomOutEnd]);

  function handleWrapperClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const hotspotElement = target.closest("button[aria-label='Click to advance']");
    if (hotspotElement) return;
    setFocusZoom(false);
  }

  // ── Outer wrapper: step-enter / step-exit Tailwind animations ─────────────
  const outerAnimClass =
    phase === "entering" ? "animate-step-enter" :
    phase === "exiting"  ? "animate-step-exit"  : "";

  function handleOuterAnimEnd(e: React.AnimationEvent) {
    if (e.target !== e.currentTarget) return;
    if (phase === "entering") onEnterEnd();
    if (phase === "exiting")  onExitEnd();
  }

  const zoomTransform = focusZoom ? "scale(1.16)" : "scale(1)";
  const zoomTransition = "transform 240ms ease";

  return (
    /* Outer: handles enter/exit opacity+scale animation */
    <div
      className={outerAnimClass}
      style={{ position: "relative", width: "100%", willChange: "transform, opacity" }}
      onAnimationEnd={handleOuterAnimEnd}
      onClick={handleWrapperClick}
    >
      {/* Inner: handles zoom-in/zoom-out CSS transition */}
      <div
        style={{
          position: "relative",
          transformOrigin: `${ox} ${oy}`,
          transform: zoomTransform,
          transition: zoomTransition,
          willChange: "transform",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={step.image_url || ""}
          alt="Step screenshot"
          style={{ width: "100%", borderRadius: "12px", display: "block", boxShadow: "0 20px 60px rgba(0,0,0,0.45)" }}
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'%3E%3Crect fill='%23374151' width='800' height='450'/%3E%3Ctext fill='%239CA3AF' font-family='sans-serif' font-size='18' x='50%25' y='50%25' text-anchor='middle' dy='.3em'%3EScreenshot unavailable%3C/text%3E%3C/svg%3E";
          }}
        />

        {/* Hotspot: ripple + blinking arrow — only when active */}
        {hasHotspot && phase === "active" && (
          <div style={{ position: "absolute", left: `${xPercent}%`, top: `${yPercent}%`, zIndex: 20 }}>
            {/* Ripple ring — appears after 400ms delay */}
            <span style={{
              position: "absolute",
              top: "50%", left: "50%",
              width: "44px", height: "44px",
              marginLeft: "-22px", marginTop: "-22px",
              borderRadius: "50%",
              background: "rgba(127,119,221,0.35)",
              animation: "ripple 900ms 400ms cubic-bezier(0.4,0,0.2,1) both infinite",
              zIndex: 19,
              pointerEvents: "none",
            }} />
            {/* Arrow — appears after 400ms delay */}
            <div>
              <BlinkingArrow onClick={onHotspotClick} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
