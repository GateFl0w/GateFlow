/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: 'var(--ink)',
        paper: 'var(--paper)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        muted: 'var(--muted)',
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        'accent-press': 'var(--accent-press)',
        'accent-tint': 'var(--accent-tint)',
        medium: 'var(--medium)',
        ok: 'var(--ok)',
        focus: 'var(--focus)',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Arabic', 'system-ui', '-apple-system', 'sans-serif'],
        arabic: ['Noto Sans Arabic', 'Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        btn: '8px',
        card: '12px',
        chip: '999px',
      },
    },
  },
  plugins: [],
};
