"use client";

import { useState } from "react";
import { updateDemo } from "@/lib/api";
import type { Demo } from "@/lib/types";
import { IconX, IconCheck } from "@/components/icons";

interface ShareModalProps {
  demo: Demo;
  shareUrl: string;
  onClose: () => void;
}

export default function ShareModal({ demo, shareUrl, onClose }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isPublished, setIsPublished] = useState(demo.status === "published");

  async function handleCopy() {
    setPublishing(true);
    try {
      // Publish the demo first
      if (!isPublished) {
        await updateDemo(demo.id, { status: "published" });
        setIsPublished(true);
      }
      // Copy URL to clipboard
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.error("Failed to copy share link", err);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-lg mx-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">Share Demo</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-ink transition-colors">
            <IconX />
          </button>
        </div>

        {isPublished ? (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
            <svg className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div className="text-sm">
              <p className="font-medium text-emerald-900">Demo is published and accessible via this link</p>
            </div>
          </div>
        ) : (
          <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-start gap-2">
            <svg className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
            </svg>
            <div className="text-sm">
              <p className="font-medium text-blue-900">Click &ldquo;Copy Link&rdquo; to publish and share this demo</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 mb-4">
          <input
            type="text"
            readOnly
            value={shareUrl}
            className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 bg-gray-50 text-gray-600"
          />
          <button
            onClick={handleCopy}
            disabled={publishing}
            className={`px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 transition-all duration-150 min-w-[110px] flex items-center justify-center gap-1.5 ${
              copied
                ? "bg-green-500 text-white"
                : "bg-brand text-white hover:bg-brand-dark"
            }`}
          >
            {publishing ? "Publishing…" : copied ? (
              <>
                <IconCheck />
                Copied!
              </>
            ) : "Copy Link"}
          </button>
        </div>

        {shareUrl && (
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-brand hover:underline inline-flex items-center gap-1"
          >
            Open preview →
          </a>
        )}
      </div>
    </div>
  );
}
