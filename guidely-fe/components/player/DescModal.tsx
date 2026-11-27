"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import type { Step } from "@/lib/types";

interface DescModalProps {
  step: Step;
  index: number;
  total: number;
  visible: boolean;
  onPrev: () => void;
  onNext: () => void;
  isFirst: boolean;
  isLast: boolean;
}

export default function DescModal({ step, index, total, visible, onPrev, onNext, isFirst, isLast }: DescModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const hasHotspot = step.coord_x !== null && step.coord_y !== null && step.viewport_width && step.viewport_height;
  const xPercent = hasHotspot && step.viewport_width ? (Number(step.coord_x) / Number(step.viewport_width)) * 100 : 80;
  const yPercent = hasHotspot && step.viewport_height ? (Number(step.coord_y) / Number(step.viewport_height)) * 100 : 80;

  // Compute placement with boundary detection and a comfortable gap (10px)
  useLayoutEffect(() => {
    const gap = 10; // px
    const margin = 8; // viewport padding margin
    const maxWidth = 280; // consistent box width to prevent resizing

    function compute() {
      const modal = modalRef.current;
      if (!modal) return;
      // find the screenshot container element (closest positioned ancestor used previously)
      const parent = (modal.offsetParent as HTMLElement) || modal.parentElement || document.documentElement;
      const containerRect = parent.getBoundingClientRect();

      // measure modal natural size (allow it to size to maxWidth)
      modal.style.width = `${maxWidth}px`;
      const modalRect = modal.getBoundingClientRect();
      const boxW = Math.min(modalRect.width || maxWidth, maxWidth);
      const boxH = modalRect.height || 120;

      // bubble position relative to container (pixels)
      const bubbleX = (xPercent / 100) * containerRect.width;
      const bubbleY = (yPercent / 100) * containerRect.height;

      // convert to viewport coordinates (clientX/clientY)
      const bubbleClientX = containerRect.left + bubbleX;
      const bubbleClientY = containerRect.top + bubbleY;

      // viewport bounds
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // horizontal: prefer right when xPercent <= 60, else left
      let left: number;
      if (xPercent <= 60) {
        left = bubbleClientX + gap;
        if (left + boxW > vw - margin) {
          // flip to left
          left = bubbleClientX - gap - boxW;
        }
      } else {
        left = bubbleClientX - gap - boxW;
        if (left < margin) {
          // flip to right
          left = bubbleClientX + gap;
        }
      }

      // vertical: prefer below when yPercent <= 60 else above
      let top: number;
      if (yPercent > 60) {
        top = bubbleClientY - gap - boxH;
        if (top < margin) top = bubbleClientY + gap;
      } else {
        top = bubbleClientY + gap;
        if (top + boxH > vh - margin) top = bubbleClientY - gap - boxH;
      }

      // clamp to viewport bounds
      left = Math.min(Math.max(left, margin), vw - boxW - margin);
      top = Math.min(Math.max(top, margin), vh - boxH - margin);

      setPos({ left: Math.round(left), top: Math.round(top) });
    }

    // compute on next frame after layout
    const raf = requestAnimationFrame(compute);

    // also recompute on resize and scroll
    function onChange() { requestAnimationFrame(compute); }
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
    };
  }, [xPercent, yPercent, visible]);

  return (
    <div
      ref={modalRef}
      style={{
        position: "fixed",
        width: "280px",
        maxWidth: "280px",
        zIndex: 30,
        display: visible ? "block" : "none",
        pointerEvents: visible ? "auto" : "none",
        /* instant positioning: no transitions or animations */
        left: pos ? `${pos.left}px` : undefined,
        top: pos ? `${pos.top}px` : undefined,
      }}
    >
      <div style={{
        background: "white",
        borderRadius: "16px",
        boxShadow: "0 8px 32px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.12)",
        borderLeft: "4px solid #7F77DD",
        overflow: "hidden",
      }}>
        <div style={{ padding: "10px 14px 0", fontSize: "11px", fontWeight: 700, color: "#7F77DD", letterSpacing: "0.05em", textTransform: "uppercase" }}>
          Step {index + 1} of {total}
        </div>
        <div style={{ padding: "6px 14px 12px", fontSize: "13px", color: "#1a1a2e", lineHeight: 1.55, minHeight: "36px" }}>
          {step.ai_description_en ? (
            <>
              <div>{step.ai_description_en}</div>
              {step.ai_description_ar && (
                <div style={{ marginTop: "8px", textAlign: "right", direction: "rtl", color: "#4b5563" }}>
                  {step.ai_description_ar}
                </div>
              )}
            </>
          ) : (
            <span style={{ color: "#9ca3af", fontStyle: "italic" }}>No description</span>
          )}
        </div>
        <div style={{ display: "flex", gap: "8px", padding: "0 14px 12px" }}>
          <button
            onClick={onPrev}
            disabled={isFirst}
            style={{
              flex: 1, padding: "7px 0", borderRadius: "8px",
              border: "1px solid #e5e7eb", background: "white",
              color: isFirst ? "#d1d5db" : "#1a1a2e",
              fontSize: "12px", fontWeight: 600,
              cursor: isFirst ? "not-allowed" : "pointer",
            }}
          >← Prev</button>
          <button
            onClick={onNext}
            style={{
              flex: 1, padding: "7px 0", borderRadius: "8px",
              border: "none", background: "#7F77DD", color: "white",
              fontSize: "12px", fontWeight: 600, cursor: "pointer",
            }}
          >{isLast ? "Finish" : "Next →"}</button>
        </div>
      </div>
    </div>
  );
}
