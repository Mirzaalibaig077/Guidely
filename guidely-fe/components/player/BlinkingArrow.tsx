"use client";

interface BlinkingArrowProps {
  onClick: () => void;
}

export default function BlinkingArrow({ onClick }: BlinkingArrowProps) {
  return (
    <button
      onClick={onClick}
      aria-label="Click to advance"
      style={{
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        background: "none",
        border: "none",
        cursor: "pointer",
        padding: 0,
        animation: "arrow-blink 700ms ease-in-out infinite",
        filter: "drop-shadow(0 0 8px rgba(127,119,221,0.9))",
        zIndex: 20,
        lineHeight: 0,
      }}
    >
      <svg width="28" height="28" viewBox="0 0 24 24" fill="#7F77DD">
        <path d="M13.5 3a1.5 1.5 0 0 0-1.5 1.5V10a1 1 0 0 1-2 0V6.5a1.5 1.5 0 0 0-3 0V13l-1.293-1.293a1.5 1.5 0 0 0-2.121 2.121l4.5 4.5A6 6 0 0 0 12 20.5h2a6 6 0 0 0 6-6v-5a1.5 1.5 0 0 0-3 0v-.5a1.5 1.5 0 0 0-3 0V4.5A1.5 1.5 0 0 0 13.5 3z" />
      </svg>
    </button>
  );
}
