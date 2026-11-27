"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "@hello-pangea/dnd";
import {
  Demo,
  Step,
  deleteStep,
  fetchDemo,
  updateDemo,
  updateStep,
} from "@/lib/api";
import StepMedia, { stepHasVideo } from "@/components/StepMedia";
import { IconGripDots, IconPencil } from "@/components/icons";

// ── Save status ───────────────────────────────────────────────────────────────

type SaveStatus = "idle" | "saving" | "saved" | "error";

/** Keep hotspot percentages on-screen even when recorded coords exceed the viewport. */
function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(100, Math.max(0, value));
}

// ── Click hotspot ─────────────────────────────────────────────────────────────

function ClickHotspot({ x, y, tag, text }: { x: number; y: number; tag: string | null; text: string | null }) {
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

// ── Save button ───────────────────────────────────────────────────────────────

function SaveButton({ status, onClick }: { status: SaveStatus; onClick: () => void }) {
  const cfg: Record<SaveStatus, { label: string; cls: string }> = {
    idle:   { label: "Save Changes",  cls: "bg-brand hover:bg-brand-dark" },
    saving: { label: "Saving…",       cls: "bg-brand/70 cursor-not-allowed" },
    saved:  { label: "✓ Saved",       cls: "bg-emerald-600 hover:bg-emerald-700" },
    error:  { label: "⚠ Error",       cls: "bg-red-500 hover:bg-red-600" },
  };
  const { label, cls } = cfg[status];
  return (
    <button
      onClick={onClick}
      disabled={status === "saving"}
      className={`px-4 py-1.5 text-white text-sm font-medium rounded-lg transition-colors min-w-[120px] ${cls}`}
    >
      {label}
    </button>
  );
}

// ── Info row (Step Info tab) ──────────────────────────────────────────────────

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="bg-surface rounded-lg px-3 py-2">
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p className={`text-ink text-sm truncate ${mono ? "font-mono text-xs" : ""}`}>{value}</p>
    </div>
  );
}

// ── Editor page ───────────────────────────────────────────────────────────────

export default function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const demoId = id;

  const [demo, setDemo]               = useState<Demo | null>(null);
  const [selectedStep, setSelectedStep] = useState<Step | null>(null);
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState("");
  const [activeTab, setActiveTab]     = useState<"tooltip" | "info">("tooltip");

  // Tooltip fields
  const [tooltipText, setTooltipText]         = useState("");
  const [tooltipTextAr, setTooltipTextAr]     = useState("");
  const [tooltipX, setTooltipX]               = useState(50);
  const [tooltipY, setTooltipY]               = useState(50);
  const [tooltipPosition, setTooltipPosition] = useState("bottom");

  // Save state
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [isDirty, setIsDirty]       = useState(false);

  // Title editing
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue]     = useState("");

  // Share URL — computed client-side to avoid hydration mismatch
  const [shareUrl, setShareUrl] = useState("");
  useEffect(() => {
    if (demo) setShareUrl(`${window.location.origin}/demo/${demo.id}`);
  }, [demo]);

  // Share modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleShare() {
    await updateDemo(demoId, { status: "published" });
    setDemo((prev) => prev ? { ...prev, status: "published" } : prev);
    setShowShareModal(true);
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // ── Load ────────────────────────────────────────────────────────────────────

  useEffect(() => {
    fetchDemo(demoId)
      .then((d) => {
        setDemo(d);
        setTitleValue(d.title);
        if (d.steps && d.steps.length > 0) selectStep(d.steps[0]);
      })
      .catch(() => setError("Failed to load demo"))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoId]);

  // ── beforeunload ────────────────────────────────────────────────────────────

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  // Ctrl+S / Cmd+S + Escape to close share modal ──────────────────────────

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveTooltip();
      }
      if (e.key === "Escape") {
        setShowShareModal(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStep, tooltipText, tooltipTextAr, tooltipX, tooltipY, tooltipPosition]);

  // ── Step selection ──────────────────────────────────────────────────────────

  function selectStep(step: Step) {
    setSelectedStep(step);
    setTooltipText(step.ai_description_en || "");
    setTooltipTextAr(step.ai_description_ar || "");

    // Convert absolute pixel coordinates to percentages
    const xPercent = step.viewport_width && step.coord_x 
      ? clampPercent((step.coord_x / step.viewport_width) * 100)
      : 50;
    const yPercent = step.viewport_height && step.coord_y 
      ? clampPercent((step.coord_y / step.viewport_height) * 100)
      : 50;

    setTooltipX(xPercent);
    setTooltipY(yPercent);
    setTooltipPosition("bottom");
    setIsDirty(false);
    setSaveStatus("idle");
    setActiveTab("tooltip");
  }

  // ── Save ────────────────────────────────────────────────────────────────────

  const saveTooltip = useCallback(async () => {
    if (!selectedStep) return;
    setSaveStatus("saving");
    try {
      // Convert percentage back to absolute pixels
      const coordX = selectedStep.viewport_width
        ? Math.round((tooltipX / 100) * selectedStep.viewport_width)
        : null;
      const coordY = selectedStep.viewport_height
        ? Math.round((tooltipY / 100) * selectedStep.viewport_height)
        : null;

      const updated = await updateStep(demoId, selectedStep.id, {
        ai_description_en: tooltipText,
        ai_description_ar: tooltipTextAr,
        coord_x: coordX || undefined,
        coord_y: coordY || undefined,
      });
      setSelectedStep(updated);
      setDemo((prev) =>
        prev ? { ...prev, steps: prev.steps?.map((s) => (s.id === updated.id ? updated : s)) } : prev
      );
      setSaveStatus("saved");
      setIsDirty(false);
      setTimeout(() => setSaveStatus("idle"), 2000);
    } catch {
      setSaveStatus("error");
      setTimeout(() => setSaveStatus("idle"), 3000);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStep, tooltipText, tooltipTextAr, tooltipX, tooltipY, tooltipPosition]);

  // Plain setters — no auto-save, no debounce. Save only happens via Save button / Ctrl+S.
  function handleTooltipTextChange(val: string) {
    setTooltipText(val);
    setIsDirty(true);
  }

  function handleTooltipTextArChange(val: string) {
    setTooltipTextAr(val);
    setIsDirty(true);
  }

  function handleSliderChange(axis: "x" | "y", val: number) {
    if (axis === "x") setTooltipX(val);
    else setTooltipY(val);
    setIsDirty(true);
  }

  // ── Delete step ─────────────────────────────────────────────────────────────

  async function handleDeleteStep(stepId: string) {
    if (!confirm("Delete this step?")) return;
    try {
      await deleteStep(demoId, stepId);
      const refreshed = await fetchDemo(demoId);
      setDemo(refreshed);
      if (refreshed.steps && refreshed.steps.length > 0) selectStep(refreshed.steps[0]);
      else setSelectedStep(null);
    } catch {
      alert("Failed to delete step");
    }
  }

  // ── Title save ──────────────────────────────────────────────────────────────

  async function handleTitleSave() {
    if (!titleValue.trim()) return;
    try {
      const updated = await updateDemo(demoId, { title: titleValue.trim() });
      setDemo((prev) => (prev ? { ...prev, title: updated.title } : prev));
    } catch {
      alert("Failed to update title");
    } finally {
      setEditingTitle(false);
    }
  }

  // ── Drag and drop ───────────────────────────────────────────────────────────

  async function onDragEnd(result: DropResult) {
    if (!result.destination || !demo || !demo.steps) return;
    const src = result.source.index;
    const dst = result.destination.index;
    if (src === dst) return;

    const reordered = [...demo.steps];
    const [moved] = reordered.splice(src, 1);
    reordered.splice(dst, 0, moved);

    setDemo({ ...demo, steps: reordered }); // optimistic
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  if (loading) return <div className="flex items-center justify-center h-screen text-gray-400">Loading…</div>;

  if (error || !demo) {
    return (
      <div className="flex flex-col items-center justify-center h-screen gap-4">
        <p className="text-red-500">{error || "Demo not found"}</p>
        <Link href="/" className="text-brand underline text-sm">← Back to dashboard</Link>
      </div>
    );
  }

  const tooltipBoxClass: Record<string, string> = {
    top:    "bottom-full mb-1 left-1/2 -translate-x-1/2",
    bottom: "top-full mt-1 left-1/2 -translate-x-1/2",
    left:   "right-full mr-1 top-1/2 -translate-y-1/2",
    right:  "left-full ml-1 top-1/2 -translate-y-1/2",
  };

  function previewTooltipPlacement(x: number, y: number): string {
    if (y > 55) return "top";
    if (y < 40) return "bottom";
    if (x > 65) return "left";
    if (x < 35) return "right";
    return tooltipPosition;
  }

  return (
    <div className="flex flex-col h-screen bg-gray-100">

      {/* ── Top bar ── */}
      <header className="bg-white border-b border-gray-200 px-4 py-2.5 flex items-center justify-between gap-3 flex-shrink-0">
        {/* Left */}
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="text-gray-400 hover:text-gray-600 text-sm flex-shrink-0">← Back</Link>

          {editingTitle ? (
            <input
              autoFocus
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleTitleSave();
                if (e.key === "Escape") setEditingTitle(false);
              }}
              className="text-base font-semibold border-b-2 border-brand bg-transparent min-w-0 max-w-xs"
            />
          ) : (
            <button
              onClick={() => setEditingTitle(true)}
              className="flex items-center gap-1.5 group min-w-0"
              title="Click to rename"
            >
              <h1 className="text-base font-semibold text-ink truncate max-w-xs group-hover:text-brand transition-colors">
                {demo.title}
              </h1>
              <IconPencil />
            </button>
          )}

          <span className="flex-shrink-0 text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
            {demo.steps?.length || 0} step{(demo.steps?.length || 0) !== 1 ? "s" : ""}
          </span>
        </div>

        {/* Right */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <SaveButton status={saveStatus} onClick={saveTooltip} />
          <a
            href={shareUrl}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 text-sm font-medium rounded-lg border border-gray-200 text-ink hover:bg-surface transition-colors"
          >
            Preview ↗
          </a>
          <button
            onClick={handleShare}
            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-brand text-white hover:bg-brand-dark transition-colors"
          >
            Share
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden min-h-0">

        {/* ── Left panel — DnD thumbnails ── */}
        <aside className="w-48 bg-white border-r border-gray-200 overflow-y-auto flex-shrink-0 h-full">
          {!demo.steps || demo.steps.length === 0 ? (
            <p className="text-xs text-gray-400 p-4 text-center">No steps yet. Use the Chrome Extension to capture steps.</p>
          ) : (
            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId="steps">
                {(provided) => (
                  <ul ref={provided.innerRef} {...provided.droppableProps} className="p-2 space-y-2">
                    {(demo.steps ?? []).map((step, index) => (
                      <Draggable key={step.id} draggableId={String(step.id)} index={index}>
                        {(drag, snapshot) => (
                          <li
                            ref={drag.innerRef}
                            {...drag.draggableProps}
                            onClick={() => selectStep(step)}
                            className={`cursor-pointer rounded-lg overflow-hidden border-2 transition-all ${
                              snapshot.isDragging
                                ? "shadow-xl border-brand/60 rotate-1"
                                : selectedStep?.id === step.id
                                ? "border-brand shadow-md"
                                : "border-transparent hover:border-gray-300"
                            }`}
                          >
                            <div className="relative w-full aspect-video bg-gray-100">
                              {/* Drag handle */}
                              <div
                                {...drag.dragHandleProps}
                                className="absolute top-1 left-1 z-10 p-0.5 rounded bg-black/40 text-white cursor-grab active:cursor-grabbing"
                                title="Drag to reorder"
                              >
                                <IconGripDots />
                              </div>
                              <StepMedia
                                step={step}
                                layout="fill"
                                objectFit="cover"
                                playing={false}
                                preferImage
                              />
                              {stepHasVideo(step) && (
                                <span className="absolute top-1 right-1 z-10 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">
                                  Video
                                </span>
                              )}
                              <span className="absolute bottom-1 right-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
                                {index + 1}
                              </span>
                            </div>
                          </li>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </ul>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </aside>

        {/* ── Right panel ── */}
        <main className="flex-1 flex flex-col overflow-hidden min-h-0">
          {selectedStep ? (
            <>
              {/* Screenshot */}
              <div className="flex-1 overflow-hidden p-4 flex items-start justify-center min-h-0">
                <div className="relative w-full max-w-4xl h-full flex items-center justify-center">
                  <StepMedia
                    step={selectedStep}
                    className="max-h-full w-auto rounded-lg shadow-lg"
                    objectFit="contain"
                    playing={false}
                    loop={false}
                  />

                  {/* Click hotspot */}
                  {selectedStep.coord_x !== null && selectedStep.coord_y !== null && selectedStep.viewport_width && selectedStep.viewport_height && (
                    <ClickHotspot
                      x={clampPercent((selectedStep.coord_x / selectedStep.viewport_width) * 100)}
                      y={clampPercent((selectedStep.coord_y / selectedStep.viewport_height) * 100)}
                      tag={selectedStep.element}
                      text={selectedStep.action}
                    />
                  )}

                  {/* Tooltip dot */}
                  <div
                    className="absolute"
                    style={{ left: `${tooltipX}%`, top: `${tooltipY}%`, transform: "translate(-50%,-50%)" }}
                  >
                    <div className="w-4 h-4 bg-brand rounded-full border-2 border-white shadow-lg" />
                    {tooltipText && (
                      <div className={`absolute z-10 bg-gray-900 text-white text-xs rounded-lg px-3 py-2 max-w-xs whitespace-pre-wrap shadow-xl ${tooltipBoxClass[previewTooltipPlacement(tooltipX, tooltipY)] ?? tooltipBoxClass.bottom}`}>
                        {tooltipText}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ── Bottom panel with tabs ── */}
              <div className="bg-white border-t border-gray-200 flex-shrink-0 max-h-[320px] overflow-auto">
                {/* Tab bar */}
                <div className="flex border-b border-gray-100 px-4 pt-2 gap-3">
                  {(["tooltip", "info"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`pb-2 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab
                          ? "border-brand text-brand"
                          : "border-transparent text-gray-400 hover:text-ink"
                      }`}
                    >
                      {tab === "tooltip" ? "Tooltip" : "Step Info"}
                    </button>
                  ))}
                  <div className="ml-auto pb-2">
                    <button
                      onClick={() => handleDeleteStep(selectedStep.id)}
                      className="px-3 py-1 border border-red-200 text-red-500 text-xs rounded-lg hover:bg-red-50 transition-colors"
                    >
                      Delete Step
                    </button>
                  </div>
                </div>

                {/* Tab content */}
                <div className="p-4">
                  {activeTab === "tooltip" ? (
                    <div className="grid grid-cols-2 gap-3">
                      {/* Left col */}
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Tooltip Text (English)</label>
                          <textarea
                            value={tooltipText}
                            onChange={(e) => handleTooltipTextChange(e.target.value)}
                            rows={2}
                            className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand"
                            placeholder="Add a tooltip message…"
                          />
                          <p className="text-xs text-gray-400 mt-1">Press &quot;Save Changes&quot; to save · Ctrl+S to save now</p>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Arabic Description (عربي)</label>
                          <textarea
                            value={tooltipTextAr}
                            onChange={(e) => handleTooltipTextArChange(e.target.value)}
                            rows={2}
                            dir="rtl"
                            className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand"
                            placeholder="أضف وصفاً بالعربية..."
                          />
                          <p className="text-xs text-gray-400 mt-1">Press &quot;Save Changes&quot; to save</p>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Position</label>
                          <select
                            value={tooltipPosition}
                            onChange={(e) => { setTooltipPosition(e.target.value); setIsDirty(true); }}
                            className="border border-gray-200 rounded-lg px-2 py-1 text-sm"
                          >
                            {["top", "bottom", "left", "right"].map((p) => (
                              <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {/* Right col */}
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Horizontal (X): {tooltipX}%</label>
                          <input
                            type="range" min={0} max={100} value={tooltipX}
                            onChange={(e) => handleSliderChange("x", Number(e.target.value))}
                            className="w-full accent-brand h-2"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-500 mb-1">Vertical (Y): {tooltipY}%</label>
                          <input
                            type="range" min={0} max={100} value={tooltipY}
                            onChange={(e) => handleSliderChange("y", Number(e.target.value))}
                            className="w-full accent-brand h-2"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Step Info tab */
                    <div className="space-y-3">
                      {selectedStep.coord_x === null ? (
                        <p className="text-sm text-gray-400">This step was captured manually — no click data available.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <InfoRow label="Click X (px)" value={`${selectedStep.coord_x}`} />
                          <InfoRow label="Click Y (px)" value={`${selectedStep.coord_y}`} />
                          <InfoRow label="Element" value={selectedStep.element ?? "—"} mono />
                          <InfoRow label="Action" value={selectedStep.action ?? "—"} />
                          <InfoRow label="Viewport Width" value={`${selectedStep.viewport_width}px`} />
                          <InfoRow label="Viewport Height" value={`${selectedStep.viewport_height}px`} />
                          <InfoRow label="Video" value={stepHasVideo(selectedStep) ? "Uploaded" : "—"} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-gray-400">
              <div className="text-center">
                <p className="text-lg">No steps yet</p>
                <p className="text-sm mt-1">Use the Chrome Extension to capture steps</p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ── Share modal ── */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md mx-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-ink">Share Demo</h2>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-gray-400 hover:text-ink transition-colors p-1 rounded-lg hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Published badge */}
            <p className="text-xs text-emerald-600 bg-emerald-50 rounded-lg px-3 py-2 mb-4">
              ✓ Demo is published and accessible via this link
            </p>

            {/* URL row */}
            <div className="flex gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 bg-gray-50 truncate"
                onFocus={(e) => e.target.select()}
              />
              <button
                onClick={handleCopy}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors flex-shrink-0 ${
                  copied
                    ? "bg-emerald-600 text-white"
                    : "bg-brand text-white hover:bg-brand-dark"
                }`}
              >
                {copied ? "✓ Copied" : "Copy"}
              </button>
            </div>

            {/* Preview link */}
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex items-center gap-1.5 text-xs text-brand hover:underline"
            >
              Open preview ↗
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
