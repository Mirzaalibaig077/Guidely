// ── Shared domain types ───────────────────────────────────────────────────────

export interface Demo {
  id: string;
  title: string;
  status: string;
  video_url: string | null;
  duration: number | null;
  language: string;
  accent_color?: string | null;
  theme?: string | null;
  author_name?: string | null;
  cta_text?: string | null;
  cta_url?: string | null;
  cta_color?: string | null;
  created_at: string;
  steps?: Step[];
}

export interface Step {
  id: string;
  demo_id: string;
  step_number: number;
  action: string | null;
  element: string | null;
  coord_x: number | null;
  coord_y: number | null;
  click_x: number | null;
  click_y: number | null;
  viewport_width: number | null;
  viewport_height: number | null;
  image_url: string | null;
  video_url: string | null;
  ai_description_en: string | null;
  ai_description_ar: string | null;
  hotspot_text: string | null;
  created_at: string;
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export type StepPhase =
  | "entering"
  | "zooming-in"
  | "active"
  | "zooming-out"
  | "exiting";

export type TooltipPosition = "top" | "bottom" | "left" | "right";
