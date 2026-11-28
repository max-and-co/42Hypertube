import type { Config } from "tailwindcss";

// Tokens live in app/globals.css as custom properties (see DESIGN.md); this
// file only gives them utility names.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        muted: "var(--muted)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Helvetica Neue", "Arial", "sans-serif"],
      },
      fontSize: {
        small: ["0.8125rem", { lineHeight: "1.45" }],
      },
    },
  },
  plugins: [],
};
export default config;
