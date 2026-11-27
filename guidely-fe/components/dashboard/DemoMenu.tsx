"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconDots } from "@/components/icons";

export interface DemoMenuProps {
  onRename: () => void;
  onDelete: () => void;
}

export default function DemoMenu({ onRename, onDelete }: DemoMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number; openUp: boolean }>({ top: 0, right: 0, openUp: false });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current && !menuRef.current.contains(target) &&
        btnRef.current && !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Close on scroll (dropdown would drift otherwise)
  useEffect(() => {
    if (!open) return;
    function handler() { setOpen(false); }
    window.addEventListener("scroll", handler, true);
    return () => window.removeEventListener("scroll", handler, true);
  }, [open]);

  function handleOpen(e: React.MouseEvent) {
    e.stopPropagation();
    if (open) { setOpen(false); return; }
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuHeight = 80; // approx height of 2 items
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuHeight + 16;
    setCoords({
      top: openUp ? rect.top - menuHeight - 4 : rect.bottom + 4,
      right: window.innerWidth - rect.right,
      openUp,
    });
    setOpen(true);
  }

  return (
    <div>
      <button
        ref={btnRef}
        onClick={handleOpen}
        className="p-1.5 rounded-lg text-gray-400 hover:text-ink hover:bg-gray-100 transition-colors"
        title="More options"
      >
        <IconDots />
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          style={{
            position: "fixed",
            top: coords.top,
            right: coords.right,
            zIndex: 9999,
          }}
          className="w-36 bg-white rounded-xl shadow-xl border border-gray-100 py-1 text-sm"
        >
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(false); onRename(); }}
            className="w-full text-left px-4 py-2 hover:bg-surface text-ink transition-colors"
          >
            ✏️ Rename
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setOpen(false); onDelete(); }}
            className="w-full text-left px-4 py-2 hover:bg-red-50 text-red-500 transition-colors"
          >
            🗑️ Delete
          </button>
        </div>,
        document.body
      )}
    </div>
  );
}
