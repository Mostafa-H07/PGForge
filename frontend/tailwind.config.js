/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forge: {
          950: '#10151d',
          900: '#171e28',
          800: '#202a37',
          700: '#334155',
          accent: '#e4864b',
          mint: '#86cbb4',
        },
      },
    },
  },
  plugins: [],
}
