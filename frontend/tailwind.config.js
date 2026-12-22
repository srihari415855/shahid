/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        agri: {
          50: '#f2f9f4',
          100: '#dff1e4',
          200: '#c0e3ca',
          300: '#92cda5',
          400: '#5cb179',
          500: '#359457',
          600: '#247643',
          700: '#1d5e36',
          800: '#194b2d',
          900: '#153e26',
        },
      },
    },
  },
  plugins: [],
};
