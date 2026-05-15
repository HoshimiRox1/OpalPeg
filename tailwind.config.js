/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        klein: {
          50: '#eef2ff',
          100: '#dce5ff',
          200: '#b9ccff',
          300: '#86a8ff',
          400: '#4a7aff',
          500: '#1a56ff',
          600: '#0037d9',
          700: '#002bb3',
          800: '#00248f',
          900: '#001a66',
          950: '#000d33',
        },
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
