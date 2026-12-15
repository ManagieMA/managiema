const tokens = require('./tokens.json')

/** @type {Partial<import('tailwindcss').Config>} */
module.exports = {
  content: [],
  theme: {
    extend: {
      colors: tokens.colors,
      borderRadius: tokens.radius,
      boxShadow: tokens.shadow,
      fontFamily: {
        heading: ['Outfit', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        arabic: ['Cairo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      transitionTimingFunction: tokens.ease,
      transitionDuration: tokens.duration,
      spacing: tokens.spacing,
    },
  },
  plugins: [],
}
