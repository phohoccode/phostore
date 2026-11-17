import type { Config } from "tailwindcss";
import typography from "@tailwindcss/typography";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#F0F9F6",
          100: "#DDF2EB",
          200: "#BEE4D7",
          300: "#91D0BC",
          400: "#5FB69D",
          500: "#35977D", // Primary brand color
          600: "#2B7D67",
          700: "#246453",
          800: "#205144",
          900: "#1D4339",
          950: "#0D2620",
        },
        surface: {
          bg: "#F9FAF9",
          card: "#FFFFFF",
          border: "#E5E7EB",
          hover: "#F3F4F6",
          subtle: "#F8FAFC",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-be-vietnam-pro)",
          "Be Vietnam Pro",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "Liberation Mono",
          "Courier New",
          "monospace",
        ],
      },
      borderRadius: {
        xl: "12px",
        "2xl": "16px",
      },
      boxShadow: {
        subtle: "0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.02)",
        card: "0 1px 3px 0 rgba(0, 0, 0, 0.06), 0 1px 2px 0 rgba(0, 0, 0, 0.04)",
        elevated: "0 8px 24px -4px rgba(0, 0, 0, 0.06), 0 4px 8px -2px rgba(0, 0, 0, 0.03)",
      },
    },
  },
  plugins: [typography],
};

export default config;

