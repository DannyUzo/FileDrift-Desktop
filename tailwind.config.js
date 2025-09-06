/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{html,js,ts,jsx,tsx,css}",
    "./electron/**/*.{html,js,ts,jsx,tsx}",
  ],
  safelist: [
    'bg-blue-500',
    'text-white',
    'p-4',
    'hover:bg-red-500',
    'flex',
    'justify-center',
    'items-center'
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};