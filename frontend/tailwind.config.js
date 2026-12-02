/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-family-sans)'],
        sinhala: ['var(--font-family-sinhala)'],
        mono: ['var(--font-family-mono)'],
      },
      colors: {
        brand: {
          50: 'var(--color-brand-primary-soft)',
          100: 'var(--color-brand-100)',
          200: 'var(--color-brand-primary-border)',
          500: 'var(--color-brand-primary)',
          600: 'var(--color-brand-primary)',
          700: 'var(--color-brand-primary-hover)',
          800: 'var(--color-brand-primary-active)',
        },
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        soft: 'var(--shadow-standard)',
        pop: 'var(--shadow-popover)',
      },
      borderRadius: {
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
        dialog: 'var(--radius-dialog)',
      },
    },
  },
  plugins: [],
};
