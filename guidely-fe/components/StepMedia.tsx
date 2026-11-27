"use client";

import { useEffect, useRef } from "react";
import type { Step } from "@/lib/api";

const FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'%3E%3Crect fill='%23374151' width='800' height='450'/%3E%3Ctext fill='%239CA3AF' font-family='sans-serif' font-size='18' x='50%25' y='50%25' text-anchor='middle' dy='.3em'%3EMedia unavailable%3C/text%3E%3C/svg%3E";

export interface StepMediaProps {
  step: Step;
  className?: string;
  style?: React.CSSProperties;
  objectFit?: "cover" | "contain";
  layout?: "responsive" | "fill";
  /** When true, play the step clip if available. When false, pause and reset. */
  playing?: boolean;
  /** Loop the clip (editor thumbnails). Lead-up clips in the player should not loop. */
  loop?: boolean;
  /** Prefer still image even when a clip exists. */
  preferImage?: boolean;
}

export function stepHasVideo(step: Step | null | undefined): boolean {
  return !!(step?.video_url);
}

export default function StepMedia({
  step,
  className = "",
  style,
  objectFit = "contain",
  layout = "responsive",
  playing = false,
  loop = false,
  preferImage = false,
}: StepMediaProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const showVideo = stepHasVideo(step) && !preferImage;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !showVideo) return;

    if (playing) {
      video.currentTime = 0;
      video.play().catch(() => {});
      return;
    }

    video.pause();
    video.currentTime = 0;
  }, [showVideo, playing, step.video_url, loop]);

  const mediaStyle: React.CSSProperties =
    layout === "fill"
      ? { width: "100%", height: "100%", objectFit, display: "block", ...style }
      : { maxWidth: "100%", maxHeight: "100%", width: "auto", height: "auto", objectFit, display: "block", ...style };

  if (showVideo) {
    return (
      <video
        ref={videoRef}
        key={step.video_url || step.id}
        src={step.video_url || undefined}
        poster={step.image_url || undefined}
        muted
        playsInline
        loop={loop}
        controls={!playing}
        preload="metadata"
        className={className}
        style={mediaStyle}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={step.image_url || FALLBACK_IMAGE}
      alt="Step screenshot"
      className={className}
      style={mediaStyle}
      onError={(e) => {
        (e.target as HTMLImageElement).src = FALLBACK_IMAGE;
      }}
    />
  );
}
