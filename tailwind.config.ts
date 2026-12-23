import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        paper: {
          canvas: "#FAF8F5",
          card: "#FFFFFF",
          subtle: "#F3EFE9",
          sunken: "#EBE5DC",
        },
        ink: {
          DEFAULT: "#1C1917",
          secondary: "#57534E",
          tertiary: "#78716C",
        },
        chili: {
          DEFAULT: "#EA580C",
          hover: "#C2410C",
          saffron: "#D97706",
        },
      },
    },
  },
  plugins: [],
};

export default config;
