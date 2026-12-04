import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#0D0D0D",
        surface: "#1A1A1A",
        border: "#242424",
        line: "#242424",
        text: "#E5E5E5",
        muted: "#7A7A7A",
        sha: "#6E6E6E",
        added: "#22C55E",
        missing: "#EF4444",
        moved: "#F59E0B",
        present: "#E5E5E5",
        rec: "#FF3B30",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Inter", "system-ui", "sans-serif"],
        mono: [
          "var(--font-mono)",
          '"JetBrains Mono"',
          '"Fira Code"',
          '"Courier New"',
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
export default config;
