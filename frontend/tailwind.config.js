/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#02040b", abyss: "#050a18", navy: "#0a1330", panel: "#0b1630",
        cyan: { DEFAULT: "#22e5ff", dim: "#0ea5c6" }, violet: { DEFAULT: "#8b5cf6", soft: "#a78bfa" },
        amber: { DEFAULT: "#ffb020" }, threat: "#ff3b5c", ok: "#34d399",
      },
      fontFamily: {
        display: ['"Space Grotesk Variable"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px -4px rgba(34,229,255,.45)", violet: "0 0 24px -4px rgba(139,92,246,.5)",
        threat: "0 0 24px -4px rgba(255,59,92,.55)",
      },
      keyframes: {
        scan: { "0%": { transform: "translateY(-100%)" }, "100%": { transform: "translateY(100%)" } },
        pulseRing: { "0%": { transform: "scale(.6)", opacity: ".9" }, "100%": { transform: "scale(2.2)", opacity: "0" } },
      },
      animation: { scan: "scan 6s linear infinite", pulseRing: "pulseRing 1.8s ease-out infinite" },
    },
  },
  plugins: [],
};
