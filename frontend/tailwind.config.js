/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      // Theme colours are CSS variables (src/index.css), so light and dark need no extra classes.
      colors: {
        bg: "var(--bg)", panel: "var(--bg-2)", raised: "var(--bg-3)", hover: "var(--bg-hover)",
        line: "var(--line)", edge: "var(--line-2)",
        ink: "var(--text)", muted: "var(--text-2)", faint: "var(--text-3)",
        accent: "var(--accent)", soft: "var(--accent-soft)", danger: "var(--del)", ok: "var(--add)",
      },
      fontFamily: {
        sans: ["Geist", "Inter", "system-ui", "sans-serif"],
        mono: ["Geist Mono", "ui-monospace", "monospace"],
      },
      backgroundImage: { brand: "linear-gradient(135deg, #1d4ed8 0%, #2f80ff 50%, #22c3ff 100%)" },
    },
  },
  plugins: [],
};
