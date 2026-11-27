interface InfoRowProps {
  label: string;
  value: string;
  mono?: boolean;
}

export default function InfoRow({ label, value, mono }: InfoRowProps) {
  return (
    <div className="bg-surface rounded-lg px-3 py-2">
      <p className="text-xs text-gray-400 mb-0.5">{label}</p>
      <p className={`text-ink text-sm truncate ${mono ? "font-mono text-xs" : ""}`}>{value}</p>
    </div>
  );
}
