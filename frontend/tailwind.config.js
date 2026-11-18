/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        sinhala: ['"Noto Sans Sinhala"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eef1ff',
          100: '#dde4ff',
          200: '#c8d2ff',
          500: '#4f6bed',
          600: '#4f6bed',
          700: '#4058d4',
          800: '#3449b8',
        },
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        soft: '0 8px 24px -8px rgb(15 23 42 / 0.12)',
        pop: 'var(--shadow-popover)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
      },
    },
  },
  plugins: [],
};
