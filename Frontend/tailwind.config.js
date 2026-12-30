/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#111111',
        surface: '#252525',
        lime: {
          DEFAULT: '#C6F432',
          bright: '#D4FF4D',
          dim: '#9FC81F',
        },
        violet: {
          DEFAULT: '#8B5CF6',
          bright: '#A78BFA',
          dim: '#6D28D9',
        },
        ink: '#E5E7EB',
      },
      fontFamily: {
        sans: ['"Space Grotesk"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        lime: '0 0 0 1px rgba(198, 244, 50, 0.35), 0 8px 30px rgba(198, 244, 50, 0.14)',
        violet: '0 0 0 1px rgba(139, 92, 246, 0.35), 0 8px 30px rgba(139, 92, 246, 0.18)',
        card: '0 12px 40px rgba(0, 0, 0, 0.45)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.92)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'pulse-ring': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(198, 244, 50, 0.45)' },
          '50%': { boxShadow: '0 0 0 8px rgba(198, 244, 50, 0)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.28s ease-out forwards',
        'pop-in': 'pop-in 0.22s ease-out forwards',
        'pulse-ring': 'pulse-ring 1.6s ease-in-out infinite',
        float: 'float 3.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
