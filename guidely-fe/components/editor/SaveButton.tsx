import type { SaveStatus } from "@/lib/types";

interface SaveButtonProps {
  status: SaveStatus;
  onClick: () => void;
}

export default function SaveButton({ status, onClick }: SaveButtonProps) {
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
