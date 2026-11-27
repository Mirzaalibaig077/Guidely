"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Demo } from "@/lib/types";
import RenameModal from "@/components/modals/RenameModal";
import ShareModal from "@/components/modals/ShareModal";
import DemoMenu from "./DemoMenu";
import { IconDemo, IconEdit, IconShare } from "@/components/icons";

export interface DemoCardProps {
  demo: Demo;
  onDelete: (id: string, title: string) => void;
  onRenamed: (updated: Demo) => void;
}

export default function DemoCard({ demo, onDelete, onRenamed }: DemoCardProps) {
  const [renaming, setRenaming] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const firstStep = demo.steps?.[0];

  useEffect(() => {
    setShareUrl(`${window.location.origin}/demo/${demo.id}`);
  }, [demo.id]);

  function handleShareClick(e: React.MouseEvent) {
    e.preventDefault();
    setSharing(true);
  }

  return (
    <>
      {renaming && (
        <RenameModal
          demo={demo}
          onClose={() => setRenaming(false)}
          onSaved={(updated) => { onRenamed(updated); setRenaming(false); }}
        />
      )}

      {sharing && shareUrl && (
        <ShareModal
          demo={demo}
          shareUrl={shareUrl}
          onClose={() => setSharing(false)}
        />
      )}

      <div className="group bg-white rounded-2xl border border-gray-100 hover:border-brand/20 hover:shadow-lg hover:scale-[1.01] transition-all duration-200 overflow-hidden flex flex-col">
        {/* Thumbnail — click to open preview */}
        <Link
          href={`/demo/${demo.id}`}
          className="block aspect-video bg-[#F4F4F6] flex items-center justify-center overflow-hidden relative cursor-pointer group/thumb"
          tabIndex={0}
          aria-label={`Preview ${demo.title}`}
        >
          {firstStep?.image_url && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={firstStep.image_url}
              alt={demo.title}
              className="w-full h-full object-cover absolute inset-0 group-hover/thumb:scale-[1.02] transition-transform duration-300"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-gray-300">
              <IconDemo />
              <span className="text-xs">{(demo.steps?.length || 0) === 0 ? "No steps yet" : "Preview unavailable"}</span>
            </div>
          )}
          {/* Hover overlay */}
          <div className="absolute inset-0 bg-black/0 group-hover/thumb:bg-black/20 transition-colors duration-200 flex items-center justify-center">
            <span className="opacity-0 group-hover/thumb:opacity-100 transition-opacity duration-200 bg-white/90 text-ink text-xs font-semibold px-3 py-1.5 rounded-full shadow">
              View Preview
            </span>
          </div>
        </Link>

        {/* Body */}
        <div className="px-4 pt-3.5 pb-4 flex flex-col gap-3 flex-1">
          {/* Title row */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-ink text-[13px] leading-snug truncate">{demo.title}</h2>
              <p className="text-[11px] text-gray-400 mt-0.5">
                {new Date(demo.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                {" · "}
                {demo.steps?.length || 0} step{(demo.steps?.length || 0) !== 1 ? "s" : ""}
              </p>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold tracking-wide ${
                demo.status === "published"
                  ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                  : "bg-gray-100 text-gray-400 border border-gray-200"
              }`}>
                {demo.status === "published" ? "Live" : "Draft"}
              </span>
              <DemoMenu
                onRename={() => setRenaming(true)}
                onDelete={() => onDelete(demo.id, demo.title)}
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 mt-auto pt-2 border-t border-gray-100">
            <Link
              href={`/edit/${demo.id}`}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 text-gray-500 hover:text-brand hover:border-brand/40 hover:bg-brand/5 transition-all duration-150"
            >
              <IconEdit /> Edit
            </Link>
            <button
              onClick={handleShareClick}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-brand/30 bg-brand/8 text-brand hover:bg-brand hover:text-white hover:border-brand transition-all duration-150"
            >
              <IconShare /> Share
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
