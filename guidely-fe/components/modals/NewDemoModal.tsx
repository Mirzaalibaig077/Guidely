"use client";

import { useState } from "react";
import { createDemo } from "@/lib/api";
import { IconPlus } from "@/components/icons";

interface NewDemoModalProps {
  onClose: () => void;
  onCreated: (id: string) => void;
}

export default function NewDemoModal({ onClose, onCreated }: NewDemoModalProps) {
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");

  async function handleCreate() {
    if (!title.trim()) { setErr("Title is required"); return; }
    setCreating(true);
    setErr("");
    try {
      const demo = await createDemo(title.trim());
      onCreated(demo.id);
    } catch {
      setErr("Failed to create demo");
      setCreating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
        <h2 className="text-lg font-semibold text-ink mb-4">New Demo</h2>
        <input
          autoFocus
          placeholder="Demo title…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") onClose(); }}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-1"
        />
        {err && <p className="text-red-500 text-xs mb-3">{err}</p>}
        <div className="flex gap-2 justify-end mt-4">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">Cancel</button>
          <button onClick={handleCreate} disabled={creating} className="px-4 py-2 text-sm rounded-lg bg-brand text-white hover:bg-brand-dark disabled:opacity-50 transition-colors flex items-center gap-1.5">
            <IconPlus />{creating ? "Creating…" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}
