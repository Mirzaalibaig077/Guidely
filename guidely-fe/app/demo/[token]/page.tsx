"use client";

/**
 * Guidely Demo Player — Supademo-style interactive playback.
 *
 * The extension records the live tab and cuts a "lead-up" video clip per step
 * (real cursor movement, scrolling, typing, click ripple), stored as each
 * step's `video_url`. This player plays them back, then zooms into the action.
 *
 * Presentation mirrors Supademo's shared-demo player:
 *   • Light page with the demo framed inside a browser-window chrome.
 *   • A pulsing dot hotspot marks the click target.
 *   • A compact tooltip bubble (accent background, "X of Y" + ← → nav) anchors
 *     beside the hotspot.
 *   • A bottom play-bar with progress, play/pause, step counter and an
 *     optional call-to-action button.
 *   • Title / author / "Copy link" row beneath the frame.
 *
 * Per-step state machine:
 *   "playing"     → autoplay the step's lead-up clip (motion). No zoom, no tooltip.
 *   "zooming-in"  → clip ended: CSS-zoom into the hotspot (scale 1→1.4), 500ms.
 *   "active"      → held at 1.4× on the hotspot; tooltip + pulsing dot visible.
 *   "zooming-out" → on advance: zoom back out (1.4→1), 300ms, then next step.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Demo, Step, fetchDemo } from "@/lib/api";
import StepMedia, { stepHasVideo } from "@/components/StepMedia";

type StepPhase = "playing" | "zooming-in" | "active" | "zooming-out";

const DEFAULT_ACCENT = "#7F77DD";

/**
 * Clamp a hotspot percentage to a safe on-screen range. Recordings can report
 * click coords that exceed the captured viewport (e.g. resized window, retina
 * scaling), which yields percentages well outside 0–100. Feeding those into the
 * CSS zoom `transform-origin` pushes the media entirely off-screen → blank step.
 */
function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(98, Math.max(2, value));
}

function stepHasHotspot(step: Step | null | undefined): boolean {
  return !!(step && step.coord_x !== null && step.coord_y !== null && step.viewport_width && step.viewport_height);
}

function stepTooltipText(step: Step | null | undefined): string {
  if (!step) return "";
  // ✅ Priority: AI description first, fallback to hotspot text
  return step.ai_description_en || step.hotspot_text || "";
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
  } catch {
    return "";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Pulsing dot hotspot (Supademo "Ping")
// ─────────────────────────────────────────────────────────────────────────────

function HotspotDot({ accent, onClick }: { accent: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Click to advance"
      style={{
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: "22px",
        height: "22px",
        background: "none",
        border: "none",
        cursor: "pointer",
        padding: 0,
        lineHeight: 0,
        zIndex: 20,
      }}
    >
      {/* expanding rings */}
      <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: accent, opacity: 0.35, animation: "ripple 1500ms cubic-bezier(0.4,0,0.2,1) infinite" }} />
      <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: accent, opacity: 0.45, animation: "ripple 1500ms cubic-bezier(0.4,0,0.2,1) 400ms infinite" }} />
      {/* solid core */}
      <span style={{ position: "absolute", top: "50%", left: "50%", width: "14px", height: "14px", marginLeft: "-7px", marginTop: "-7px", borderRadius: "50%", background: accent, boxShadow: `0 0 0 3px rgba(255,255,255,0.85), 0 2px 6px rgba(0,0,0,0.35)` }} />
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Compact tooltip — anchored beside the hotspot
// ─────────────────────────────────────────────────────────────────────────────

function getCaptionAnchorStyle(xPercent: number, yPercent: number, hasHotspot: boolean): React.CSSProperties {
  const CARD_W = 248;
  const GAP = 18;

  if (!hasHotspot) {
    return { position: "absolute", bottom: "16px", left: "50%", transform: "translateX(-50%)", width: `${CARD_W}px` };
  }

  const nearRight = xPercent > 60;
  const nearLeft = xPercent < 40;
  const nearBottom = yPercent > 60;
  const preferAbove = nearBottom || yPercent > 50;

  let translateX = "-50%";
  if (nearRight) translateX = "-100%";
  else if (nearLeft) translateX = "0";

  const translateY = preferAbove ? `calc(-100% - ${GAP}px)` : `${GAP}px`;

  return {
    position: "absolute",
    left: `${xPercent}%`,
    top: `${yPercent}%`,
    transform: `translate(${translateX}, ${translateY})`,
    width: `${CARD_W}px`,
    maxWidth: "min(248px, 60vw)",
  };
}

interface TooltipProps {
  step: Step;
  index: number;
  total: number;
  visible: boolean;
  xPercent: number;
  yPercent: number;
  hasHotspot: boolean;
  accent: string;
  onPrev: () => void;
  onNext: () => void;
  isFirst: boolean;
  isLast: boolean;
}

function Tooltip({ step, index, total, visible, xPercent, yPercent, hasHotspot, accent, onPrev, onNext, isFirst, isLast }: TooltipProps) {
  const text = stepTooltipText(step);
  return (
    <div
      style={{
        ...getCaptionAnchorStyle(xPercent, yPercent, hasHotspot),
        zIndex: 30,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
        transition: "opacity 220ms ease",
        animation: visible ? "slide-up-fade 320ms cubic-bezier(0.4,0,0.2,1) both" : "none",
      }}
    >
      <div style={{ background: accent, borderRadius: "12px", boxShadow: "0 10px 30px rgba(0,0,0,0.25)", padding: "12px 14px", color: "#fff" }}>
        <div style={{ fontSize: "13.5px", lineHeight: 1.5, fontWeight: 500 }}>
          {text || <span style={{ opacity: 0.75, fontStyle: "italic" }}>No description</span>}
        </div>
        {step.ai_description_ar && (
          <div style={{ marginTop: "6px", fontSize: "12.5px", textAlign: "right", direction: "rtl", color: "rgba(255,255,255,0.85)" }}>
            {step.ai_description_ar}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "10px" }}>
          <span style={{ fontSize: "11.5px", fontWeight: 600, color: "rgba(255,255,255,0.85)" }}>
            {index + 1} of {total}
          </span>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={onPrev}
              disabled={isFirst}
              aria-label="Previous step"
              style={{
                width: "26px", height: "26px", borderRadius: "7px", border: "none",
                background: "rgba(255,255,255,0.18)", color: "#fff",
                cursor: isFirst ? "not-allowed" : "pointer", opacity: isFirst ? 0.4 : 1,
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: "14px",
              }}
            >←</button>
            <button
              onClick={onNext}
              aria-label={isLast ? "Finish" : "Next step"}
              style={{
                minWidth: "26px", height: "26px", borderRadius: "7px", border: "none",
                background: "rgba(255,255,255,0.95)", color: accent, fontWeight: 700,
                cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "14px", padding: isLast ? "0 10px" : 0,
              }}
            >{isLast ? "Finish" : "→"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Stage — plays the clip, then zooms into the hotspot + reveals the tooltip
// ─────────────────────────────────────────────────────────────────────────────

interface StageProps {
  step: Step;
  index: number;
  total: number;
  phase: StepPhase;
  isFirst: boolean;
  isLast: boolean;
  accent: string;
  paused: boolean;
  onClipEnd: () => void;
  onZoomInEnd: () => void;
  onZoomOutEnd: () => void;
  onAdvance: () => void;
  onPrev: () => void;
  onReplay: () => void;
  onTogglePlay: () => void;
}

function Stage({
  step, index, total, phase, isFirst, isLast, accent, paused,
  onClipEnd, onZoomInEnd, onZoomOutEnd, onAdvance, onPrev, onReplay, onTogglePlay,
}: StageProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const hasVideo = stepHasVideo(step) && !videoFailed;
  const hasHotspot = stepHasHotspot(step);

  useEffect(() => {
    setVideoFailed(false);
  }, [step.id]);

  const xPercent = hasHotspot && step.viewport_width && step.coord_x != null
    ? clampPercent((step.coord_x / step.viewport_width) * 100)
    : 50;
  const yPercent = hasHotspot && step.viewport_height && step.coord_y != null
    ? clampPercent((step.coord_y / step.viewport_height) * 100)
    : 50;

  const ox = hasHotspot ? `${xPercent}%` : "50%";
  const oy = hasHotspot ? `${yPercent}%` : "50%";

  useEffect(() => {
    if (!hasVideo) {
      if (phase === "playing") onClipEnd();
      return;
    }
    const video = videoRef.current;
    if (!video) return;

    if (phase === "playing" && !paused) {
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => onClipEnd());
    } else {
      video.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasVideo, phase, step.id, paused]);

  let mediaScale = "scale(1)";
  let mediaTransition = "none";
  if (hasHotspot) {
    if (phase === "zooming-in") { mediaScale = "scale(1.4)"; mediaTransition = "transform 500ms ease"; }
    else if (phase === "active") { mediaScale = "scale(1.4)"; }
    else if (phase === "zooming-out") { mediaScale = "scale(1)"; mediaTransition = "transform 300ms ease"; }
  }

  function handleMediaTransEnd(e: React.TransitionEvent) {
    if (e.target !== e.currentTarget) return;
    if (e.propertyName !== "transform") return;
    if (phase === "zooming-in") onZoomInEnd();
    if (phase === "zooming-out") onZoomOutEnd();
  }

  function handleReplay() {
    const video = videoRef.current;
    if (hasVideo && video) { video.currentTime = 0; video.play().catch(() => {}); }
    onReplay();
  }

  // Clicking the stage during playback skips the clip to its end.
  function handleStageClick() {
    if (phase === "playing") {
      const video = videoRef.current;
      if (hasVideo && video) { try { video.pause(); } catch { /* ignore */ } }
      onClipEnd();
    }
  }

  const showPlayOverlay = hasVideo && phase === "playing" && paused;

  return (
    <div
      className="animate-step-enter"
      style={{ position: "relative", width: "100%", height: "100%", willChange: "transform, opacity" }}
      onClick={handleStageClick}
    >
      {/* Zoom layer — only the media scales, origin = hotspot */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          transformOrigin: `${ox} ${oy}`,
          transform: mediaScale,
          transition: mediaTransition,
          willChange: "transform",
        }}
        onTransitionEnd={handleMediaTransEnd}
      >
        {hasVideo ? (
          <video
            ref={videoRef}
            key={step.video_url || step.id}
            src={step.video_url || undefined}
            poster={step.image_url || undefined}
            muted
            playsInline
            preload="auto"
            onEnded={() => onClipEnd()}
            onError={() => {
              setVideoFailed(true);
              onClipEnd();
            }}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <StepMedia
            step={step}
            playing={false}
            loop={false}
            preferImage
            layout="fill"
            objectFit="cover"
            style={{ width: "100%", height: "100%" }}
          />
        )}
      </div>

      {/* Overlay layer — NOT scaled; stays crisp + aligned to the hotspot */}
      <Tooltip
        step={step}
        index={index}
        total={total}
        visible={phase === "active"}
        xPercent={xPercent}
        yPercent={yPercent}
        hasHotspot={!!hasHotspot}
        accent={accent}
        onPrev={onPrev}
        onNext={onAdvance}
        isFirst={isFirst}
        isLast={isLast}
      />

      {hasHotspot && phase === "active" && (
        <div style={{ position: "absolute", left: `${xPercent}%`, top: `${yPercent}%`, zIndex: 20 }}>
          <HotspotDot accent={accent} onClick={onAdvance} />
        </div>
      )}

      {/* Center play button — shown while a video step is paused */}
      {showPlayOverlay && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15,23,42,0.28)", zIndex: 25 }}>
          <button
            onClick={(e) => { e.stopPropagation(); onTogglePlay(); }}
            aria-label="Play"
            style={{
              width: "76px", height: "76px", borderRadius: "50%", border: "none",
              background: "rgba(255,255,255,0.95)", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill={accent} style={{ marginLeft: "3px" }}>
              <path d="M8 5v14l11-7z" />
            </svg>
          </button>
        </div>
      )}

      {/* Replay clip — small control shown once the clip has finished */}
      {hasVideo && phase === "active" && (
        <button
          onClick={(e) => { e.stopPropagation(); handleReplay(); }}
          aria-label="Replay clip"
          style={{
            position: "absolute", left: "12px", bottom: "12px", zIndex: 30,
            display: "inline-flex", alignItems: "center", gap: "6px",
            background: "rgba(15,23,42,0.72)", color: "white", border: "none",
            borderRadius: "999px", padding: "6px 12px", fontSize: "12px", fontWeight: 600,
            cursor: "pointer", backdropFilter: "blur(6px)",
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          Replay
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main player
// ─────────────────────────────────────────────────────────────────────────────

export default function DemoPlayerPage() {
  const { token } = useParams<{ token: string }>();

  const [demo, setDemo]         = useState<Demo | null>(null);
  const [loading, setLoading]   = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [index, setIndex]       = useState(0);
  const [phase, setPhase]       = useState<StepPhase>("playing");
  const [complete, setComplete] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [paused, setPaused]     = useState(false);
  const [copied, setCopied]     = useState(false);

  const pendingIndex = useRef<number | null>(null);

  useEffect(() => {
    fetchDemo(token)
      .then((d) => { setDemo(d); setIndex(0); setPhase("playing"); })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [token]);

  const accent = demo?.accent_color || DEFAULT_ACCENT;
  const ctaColor = demo?.cta_color || accent;
  const total = demo?.steps?.length ?? 0;
  const step = demo?.steps?.[index];

  const goToDirect = useCallback(
    (nextIndex: number) => {
      if (!demo || !demo.steps) return;
      if (nextIndex < 0) return;
      if (nextIndex >= demo.steps.length) { setComplete(true); return; }
      pendingIndex.current = null;
      setIndex(nextIndex);
      setPhase("playing");
    },
    [demo],
  );

  const onClipEnd = useCallback(() => {
    setPhase(stepHasHotspot(step) ? "zooming-in" : "active");
  }, [step]);

  const onZoomInEnd = useCallback(() => setPhase("active"), []);

  const commitPending = useCallback(() => {
    const next = pendingIndex.current;
    pendingIndex.current = null;
    if (next === null || !demo) return;
    if (next >= (demo.steps?.length || 0)) { setComplete(true); return; }
    setIndex(next);
    setPhase("playing");
  }, [demo]);

  const advanceForward = useCallback(() => {
    if (phase !== "active") return;
    pendingIndex.current = index + 1;
    if (stepHasHotspot(step)) setPhase("zooming-out");
    else commitPending();
  }, [phase, index, step, commitPending]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!demo || showIntro || complete) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") {
        e.preventDefault();
        if (phase === "playing") onClipEnd();
        else if (phase === "active") advanceForward();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        goToDirect(index - 1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [demo, index, phase, showIntro, complete, onClipEnd, advanceForward, goToDirect]);

  function copyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  }

  // ── Guards ──────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F3F4F6" }}>
        <p style={{ color: "#6b7280", fontSize: "16px" }}>Loading demo…</p>
      </div>
    );
  }

  if (notFound || !demo) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F3F4F6" }}>
        <div style={{ textAlign: "center", color: "#111827" }}>
          <h1 style={{ fontSize: "28px", fontWeight: 700, marginBottom: "8px" }}>Demo not found</h1>
          <p style={{ color: "#6b7280" }}>This link may be invalid or the demo has been deleted.</p>
        </div>
      </div>
    );
  }

  if (demo.steps?.length === 0 || !demo.steps) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F3F4F6" }}>
        <div style={{ textAlign: "center", color: "#111827" }}>
          <h1 style={{ fontSize: "24px", fontWeight: 700, marginBottom: "8px" }}>{demo.title}</h1>
          <p style={{ color: "#6b7280" }}>This demo has no steps yet.</p>
        </div>
      </div>
    );
  }

  // ── Intro / cover screen ──────────────────────────────────────────────────────

  if (showIntro) {
    const first = demo.steps![0];
    const ctaText = demo.cta_text;
    return (
      <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F3F4F6", color: "#0f172a", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <style jsx>{`
          @keyframes shimmer {
            0% { transform: translateX(-120%) skewX(-20deg); opacity: 0; }
            15% { opacity: 1; }
            85% { opacity: 1; }
            100% { transform: translateX(220%) skewX(-20deg); opacity: 0; }
          }
          .shimmer-btn { position: relative; overflow: hidden; }
          .shimmer-btn::after {
            content: '';
            position: absolute; top: 0; left: 0; width: 70px; height: 100%;
            background: linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.18) 30%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0.18) 70%, transparent 100%);
            transform: translateX(-120%) skewX(-20deg);
            animation: shimmer 1.1s ease-in-out infinite; pointer-events: none;
          }
          .shimmer-btn:hover {
            transform: scale(1.05);
            filter: brightness(1.1);
            box-shadow: 0 0 32px rgba(249, 115, 22, 0.5), 0 12px 30px rgba(249, 115, 22, 0.32) !important;
            animation: glow-pulse 1s ease-in-out infinite alternate;
          }
          .shimmer-btn:hover::before {
            animation: shimmer 1.8s linear infinite;
          }
          .shimmer-btn:active {
            transform: scale(0.95);
          }
          .try-guidely-btn {
            transition: all 0.2s ease;
          }
          .try-guidely-btn:hover {
            background-color: #F97316 !important;
            color: white !important;
          }
        `}</style>

        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 36px", maxWidth: "1280px", width: "100%", margin: "0 auto" }}>
          <div style={{ fontWeight: 800, fontSize: "20px", color: "#111827" }}>Guidely</div>
          <div style={{ flex: 1, textAlign: "center", color: "#6b7280", fontWeight: 600, fontSize: "16px" }}>{demo.title}</div>
          {ctaText && demo.cta_url ? (
            <a href={demo.cta_url} target="_blank" rel="noreferrer" style={{ background: ctaColor, color: "white", padding: "10px 16px", borderRadius: "999px", border: "none", fontWeight: 700, cursor: "pointer", textDecoration: "none" }}>{ctaText}</a>
          ) : (
            <span style={{ width: "1px" }} />
          )}
        </header>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 20px" }}>
          <div style={{ width: "100%", maxWidth: "1280px", position: "relative", overflow: "hidden", background: "linear-gradient(135deg, #2D2B55, #1E1B4B)", borderRadius: "16px", minHeight: "520px" }}>
            <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${first?.image_url || ""})`, backgroundSize: "cover", backgroundPosition: "center", filter: "blur(28px)", transform: "scale(1.05)", opacity: 0.45 }} />
            <div style={{ position: "absolute", inset: 0, background: "rgba(15, 23, 42, 0.65)" }} />
            <div style={{ display: "flex", width: "100%", minHeight: "520px", position: "relative", zIndex: 1 }}>
              <div style={{ width: "55%", padding: "48px", color: "white" }}>
                <h1 style={{ margin: 0, fontSize: "32px", fontWeight: 800, lineHeight: 1.1 }}>{demo.title}</h1>
                <p style={{ marginTop: "22px", color: "rgba(255,255,255,0.75)", fontSize: "16px", lineHeight: 1.7, maxWidth: "460px" }}>{stepTooltipText(first)}</p>
                <div style={{ marginTop: "34px" }}>
                  <button className="shimmer-btn" onClick={() => { setShowIntro(false); setIndex(0); setPhase("playing"); }} style={{ background: accent, color: "white", padding: "12px 28px", borderRadius: "8px", border: "none", fontSize: "16px", fontWeight: 800, cursor: "pointer", boxShadow: "0 12px 30px rgba(0,0,0,0.18)" }}>
                    Get Started
                  </button>
                </div>
              </div>
            </div>

            <div style={{ position: "absolute", right: "-20px", bottom: "-20px", width: "50%", minHeight: "300px", borderRadius: "8px 0 0 0", overflow: "hidden", boxShadow: "-8px -8px 24px rgba(0,0,0,0.4)", zIndex: 2 }}>
              <div style={{ position: "relative", width: "100%", height: "100%", minHeight: "300px" }}>
                <StepMedia step={first} layout="fill" objectFit="cover" playing={false} preferImage loop={false} style={{ minHeight: "300px" }} />
                <div style={{ position: "absolute", left: "16px", bottom: "16px", display: "inline-flex", alignItems: "center", gap: "8px", background: "white", color: "#111827", borderRadius: "999px", padding: "8px 12px", fontSize: "13px", fontWeight: 600, boxShadow: "0 8px 24px rgba(0,0,0,0.14)" }}>
                  <span style={{ width: "10px", height: "10px", borderRadius: "999px", background: accent, display: "inline-block" }} />
                  Created on Guidely
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Complete ────────────────────────────────────────────────────────────────

  if (complete) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: "#F3F4F6", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
        <div className="animate-step-enter" style={{ textAlign: "center", color: "#111827" }}>
          <div style={{ fontSize: "60px", marginBottom: "12px" }}>🎉</div>
          <h1 style={{ fontSize: "30px", fontWeight: 800, marginBottom: "8px" }}>Demo Complete!</h1>
          <p style={{ color: "#6b7280", marginBottom: "24px" }}>{demo.title}</p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
            <button
              onClick={() => { setComplete(false); setIndex(0); setPhase("playing"); }}
              style={{ padding: "11px 26px", background: "white", color: "#111827", border: "1px solid #e5e7eb", borderRadius: "10px", fontSize: "15px", fontWeight: 600, cursor: "pointer" }}
            >Restart</button>
            {demo.cta_text && demo.cta_url && (
              <a href={demo.cta_url} target="_blank" rel="noreferrer" style={{ padding: "11px 26px", background: ctaColor, color: "white", borderRadius: "10px", fontSize: "15px", fontWeight: 700, cursor: "pointer", textDecoration: "none" }}>{demo.cta_text}</a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Player ──────────────────────────────────────────────────────────────────

  const current  = demo.steps![index];
  const isFirst  = index === 0;
  const isLast   = index === total - 1;
  const nextStep = demo.steps![index + 1];

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F3F4F6", color: "#0f172a", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "28px 20px", width: "100%" }}>
        <div style={{ width: "100%", maxWidth: "1280px" }}>

          {/* Browser-window frame */}
          <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e5e7eb", boxShadow: "0 24px 60px rgba(15,23,42,0.16)", overflow: "hidden" }}>

            {/* Title bar */}
            <div style={{ display: "flex", alignItems: "center", height: "40px", padding: "0 14px", background: "#f3f4f6", borderBottom: "1px solid #e5e7eb", position: "relative" }}>
              <div style={{ display: "flex", gap: "7px" }}>
                <span style={{ width: "11px", height: "11px", borderRadius: "50%", background: "#ff5f57" }} />
                <span style={{ width: "11px", height: "11px", borderRadius: "50%", background: "#febc2e" }} />
                <span style={{ width: "11px", height: "11px", borderRadius: "50%", background: "#28c840" }} />
              </div>
              <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", maxWidth: "60%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "12.5px", color: "#6b7280", fontWeight: 500 }}>
                {demo.title}
              </div>
            </div>

            {/* Media area */}
            <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", overflow: "hidden", background: "#0b1220" }}>
              <Stage
                key={index}
                step={current}
                index={index}
                total={total}
                phase={phase}
                isFirst={isFirst}
                isLast={isLast}
                accent={accent}
                paused={paused}
                onClipEnd={onClipEnd}
                onZoomInEnd={onZoomInEnd}
                onZoomOutEnd={commitPending}
                onAdvance={advanceForward}
                onPrev={() => goToDirect(index - 1)}
                onReplay={() => setPhase("playing")}
                onTogglePlay={() => setPaused((p) => !p)}
              />

              {/* Created on Guidely badge */}
              <div style={{ position: "absolute", right: "12px", bottom: "12px", zIndex: 15, display: "inline-flex", alignItems: "center", gap: "7px", background: "rgba(255,255,255,0.92)", color: "#111827", borderRadius: "999px", padding: "6px 11px", fontSize: "12px", fontWeight: 600, boxShadow: "0 4px 14px rgba(0,0,0,0.14)" }}>
                <span style={{ width: "9px", height: "9px", borderRadius: "999px", background: accent, display: "inline-block" }} />
                Created on Guidely
              </div>
            </div>

            {/* Play bar */}
            <div>
              <div style={{ height: "3px", background: "#e5e7eb" }}>
                <div style={{ height: "100%", background: accent, width: `${((index + 1) / total) * 100}%`, transition: "width 300ms ease" }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 14px" }}>
                <button
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? "Play" : "Pause"}
                  style={{ width: "32px", height: "32px", borderRadius: "50%", border: "none", background: accent, color: "white", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                >
                  {paused ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: "2px" }}><path d="M8 5v14l11-7z" /></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
                  )}
                </button>

                <span style={{ fontSize: "12.5px", color: "#6b7280", fontWeight: 600, flexShrink: 0 }}>
                  {index + 1} / {total}
                </span>

                {/* Step dots */}
                <div style={{ display: "flex", gap: "5px", flex: 1, justifyContent: "center", flexWrap: "wrap" }}>
                  {demo.steps!.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => goToDirect(i)}
                      aria-label={`Go to step ${i + 1}`}
                      style={{ height: "7px", width: i === index ? "18px" : "7px", borderRadius: "4px", border: "none", background: i === index ? accent : "#d1d5db", cursor: "pointer", transition: "all 200ms ease", padding: 0 }}
                    />
                  ))}
                </div>

                {demo.cta_text && demo.cta_url ? (
                  <a href={demo.cta_url} target="_blank" rel="noreferrer" style={{ background: ctaColor, color: "white", padding: "7px 14px", borderRadius: "8px", fontSize: "13px", fontWeight: 700, textDecoration: "none", flexShrink: 0 }}>{demo.cta_text}</a>
                ) : (
                  <span style={{ fontSize: "12px", color: "#9ca3af", flexShrink: 0 }}>Made with Guidely</span>
                )}
              </div>
            </div>
          </div>

          {/* Title / author / copy-link row beneath the frame */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "20px", gap: "16px" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: "18px", fontWeight: 800, color: "#111827" }}>{demo.title}</h1>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "8px" }}>
                {demo.author_name && (
                  <span style={{ width: "30px", height: "30px", borderRadius: "50%", background: accent, color: "white", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "13px" }}>
                    {demo.author_name.trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <div style={{ lineHeight: 1.3 }}>
                  {demo.author_name && <div style={{ fontSize: "13px", fontWeight: 700, color: "#374151" }}>{demo.author_name}</div>}
                  <div style={{ fontSize: "12px", color: "#9ca3af" }}>Updated: {formatDate(demo.created_at)}</div>
                </div>
              </div>
            </div>

            <button
              onClick={copyLink}
              style={{ display: "inline-flex", alignItems: "center", gap: "7px", background: "white", color: "#374151", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "9px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer", flexShrink: 0 }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
              {copied ? "Copied!" : "Copy Link"}
            </button>
          </div>
        </div>
      </div>

      {/* Preload next step's clip for a seamless transition */}
      {nextStep && stepHasVideo(nextStep) && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video key={`preload-${nextStep.id}`} src={nextStep.video_url || undefined} preload="auto" muted playsInline style={{ display: "none" }} />
      )}
    </div>
  );
}
