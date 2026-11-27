import { normalizeImageUrl } from "./utils";

export type { Demo, Step } from "./types";
import type { Demo, Step } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export { API_URL };

function normalizeStepMedia(step: Step): Step {
  return {
    ...step,
    click_x: step.click_x ?? step.coord_x,
    click_y: step.click_y ?? step.coord_y,
    image_url: normalizeImageUrl(step.image_url ?? null, API_URL),
    video_url: normalizeImageUrl(step.video_url ?? null, API_URL),
  };
}

export { normalizeStepMedia };

// ── Demos ────────────────────────────────────────────────────────────────────

export async function fetchDemos(): Promise<Demo[]> {
  const res = await fetch(`${API_URL}/api/demos?limit=50`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch demos");
  const demos = await res.json();

  const demosWithSteps = await Promise.all(
    demos.map(async (demo: Demo) => {
      const stepsRes = await fetch(`${API_URL}/api/demos/${demo.id}/steps`, { cache: "no-store" });
      let steps = stepsRes.ok ? await stepsRes.json() : [];
      steps = steps.map((step: Step) => normalizeStepMedia(step));
      return { ...demo, steps };
    })
  );

  return demosWithSteps;
}

export async function fetchDemo(id: string): Promise<Demo> {
  const res = await fetch(`${API_URL}/api/demos/${id}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch demo");
  const demo = await res.json();

  const stepsRes = await fetch(`${API_URL}/api/demos/${id}/steps`, { cache: "no-store" });
  let steps = stepsRes.ok ? await stepsRes.json() : [];
  steps = steps.map((step: Step) => normalizeStepMedia(step));

  return { ...demo, steps };
}

export async function createDemo(title: string): Promise<Demo> {
  const res = await fetch(`${API_URL}/api/demos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, language: "en" }),
  });
  if (!res.ok) throw new Error("Failed to create demo");
  return res.json();
}

export async function updateDemo(
  id: string,
  data: { title?: string; status?: string }
): Promise<Demo> {
  const res = await fetch(`${API_URL}/api/demos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update demo");
  return res.json();
}

export async function deleteDemo(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/demos/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete demo");
}

// ── Steps ────────────────────────────────────────────────────────────────────

export async function updateStep(
  demoId: string,
  stepId: string,
  data: {
    ai_description_en?: string;
    ai_description_ar?: string;
    coord_x?: number;
    coord_y?: number;
  }
): Promise<Step> {
  const formData = new FormData();

  if (data.ai_description_en !== undefined) {
    formData.append("ai_description_en", data.ai_description_en);
  }
  if (data.ai_description_ar !== undefined) {
    formData.append("ai_description_ar", data.ai_description_ar);
  }
  if (data.coord_x !== undefined) {
    formData.append("coord_x", data.coord_x.toString());
  }
  if (data.coord_y !== undefined) {
    formData.append("coord_y", data.coord_y.toString());
  }

  const res = await fetch(`${API_URL}/api/demos/${demoId}/steps/${stepId}`, {
    method: "PATCH",
    body: formData,
  });
  if (!res.ok) throw new Error("Failed to update step");
  const step: Step = await res.json();
  return normalizeStepMedia(step);
}

export async function deleteStep(demoId: string, stepId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/demos/${demoId}/steps/${stepId}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to delete step");
}
