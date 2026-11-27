import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        brand: {
          DEFAULT: "#7F77DD",
          dark:    "#6860cc",
          light:   "#a09ae8",
        },
        surface: "#F8F7FF",
        ink:     "#1a1a2e",
      },
      keyframes: {
        /* ── Page-level step transitions (Improvement 1) ── */
        "step-enter": {
          "0%":   { opacity: "0", transform: "scale(1.08)" },
          "100%": { opacity: "1", transform: "scale(1.0)" },
        },
        "step-exit": {
          "0%":   { opacity: "1", transform: "scale(1.0)" },
          "100%": { opacity: "0", transform: "scale(1.08)" },
        },
        /* ── Slide-up fade (modal, tooltip) ── */
        "slide-up-fade": {
          "0%":   { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        /* ── Ripple ring ── */
        ripple: {
          "0%":   { transform: "scale(0.8)", opacity: "0.8" },
          "100%": { transform: "scale(2.4)", opacity: "0" },
        },
        /* ── Blinking arrow (Supademo player) ── */
        "arrow-blink": {
          "0%,100%": { opacity: "1",    transform: "translate(-50%,-50%) translateY(0px)" },
          "50%":     { opacity: "0.25", transform: "translate(-50%,-50%) translateY(-5px)" },
        },
        /* ── Crossfade ── */
        "fade-out": {
          "0%":   { opacity: "1" },
          "100%": { opacity: "0" },
        },
        "fade-in": {
          "0%":   { opacity: "0" },
          "100%": { opacity: "1" },
        },
        /* ── Kept for editor complete screen ── */
        "zoom-in": {
          "0%":   { opacity: "0", transform: "scale(1.08)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "zoom-out": {
          "0%":   { opacity: "1", transform: "scale(1)" },
          "100%": { opacity: "0", transform: "scale(1.08)" },
        },
      },
      animation: {
        /* Step transitions — 400ms cubic-bezier(0.4,0,0.2,1) */
        "step-enter":    "step-enter 400ms cubic-bezier(0.4,0,0.2,1) forwards",
        "step-exit":     "step-exit 400ms cubic-bezier(0.4,0,0.2,1) forwards",
        /* Overlays */
        "slide-up-fade": "slide-up-fade 350ms cubic-bezier(0.4,0,0.2,1) forwards",
        ripple:          "ripple 900ms cubic-bezier(0.4,0,0.2,1) infinite",
        "arrow-blink":   "arrow-blink 700ms ease-in-out infinite",
        "fade-out":      "fade-out 200ms ease forwards",
        "fade-in":       "fade-in 200ms ease forwards",
        /* Legacy */
        "zoom-in":       "zoom-in 400ms cubic-bezier(0.4,0,0.2,1) forwards",
        "zoom-out":      "zoom-out 400ms cubic-bezier(0.4,0,0.2,1) forwards",
      },
    },
  },
  plugins: [],
};
export default config;
