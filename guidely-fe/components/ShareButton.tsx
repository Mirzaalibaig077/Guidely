"use client";

import { useEffect, useState } from "react";
import { updateDemo } from "@/lib/api";

interface ShareButtonProps {
  demoId: string;
  shareToken: string;
}

export default function ShareButton({ demoId, shareToken }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  // Populate with full origin client-side to avoid server/client mismatch
  useEffect(() => {
    setShareUrl(`${window.location.origin}/demo/${shareToken}`);
  }, [shareToken]);

  async function handleCopy() {
    if (!shareUrl) return;
    setLoading(true);
    try {
      // Publish the demo first
      await updateDemo(demoId, { status: "published" });
      // Copy URL to clipboard
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy share link", err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        readOnly
        value={shareUrl ?? ""}
        placeholder="Loading link…"
        className="text-sm border border-gray-300 rounded px-3 py-1.5 bg-gray-50 text-gray-600 w-72"
      />
      <button
        onClick={handleCopy}
        disabled={loading}
        className="px-4 py-1.5 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 disabled:opacity-50 transition-colors min-w-[100px]"
      >
        {loading ? "Copying…" : copied ? "Copied!" : "Copy Link"}
      </button>
    </div>
  );
}
