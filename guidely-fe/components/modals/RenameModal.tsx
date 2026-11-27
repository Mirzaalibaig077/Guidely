"use client";

import { useState } from "react";
import { updateDemo } from "@/lib/api";
import type { Demo } from "@/lib/types";

interface RenameModalProps {
  demo: Demo;
  onClose: () => void;
  onSaved: (updated: Demo) => void;
}

export default function RenameModal({ demo, onClose, onSaved }: RenameModalProps) {
  const [value, setValue] = useState(demo.title);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!value.trim() || value.trim() === demo.title) { onClose(); return; }
    setSaving(true);
    try {
      const updated = await updateDemo(demo.id, { title: value.trim() });
      onSaved({ ...demo, ...updated });
    } finally {
      setSaving(false);
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
        <h2 className="text-lg font-semibold text-ink mb-4">Rename Demo</h2>
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") onClose(); }}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-4"
        />
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm rounded-lg bg-brand text-white hover:bg-brand-dark disabled:opacity-50 transition-colors">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
