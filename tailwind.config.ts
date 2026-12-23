import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        night: '#10152F',
        plum: '#352052',
        lavender: '#8562A8',
        lilac: '#D8B9E9',
        champagne: {
          DEFAULT: '#D6B77A',
          light: '#EDD8A8',
          deep: '#A8894D',
        },
        ivory: {
          DEFAULT: '#F4EAF5',
          soft: '#FBF6FC',
          deep: '#E4D2E8',
        },
        mauve: '#B98ACD',
        ink: {
          DEFAULT: '#241739',
          muted: '#513D6F',
        },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        ceremonial: ['"IM Fell English"', '"Cormorant Garamond"', 'Georgia', 'serif'],
        script: ['"Great Vibes"', 'cursive'],
        sans: ['Lato', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        envelope: '0 28px 60px -15px rgba(4, 5, 18, 0.78), 0 10px 26px -8px rgba(53, 32, 82, 0.55)',
        parchment: '0 24px 64px -18px rgba(4, 5, 18, 0.75), 0 0 0 1px rgba(214, 183, 122, 0.45)',
        seal: '0 10px 24px rgba(10, 6, 20, 0.65), inset 0 2px 5px rgba(244, 234, 245, 0.25)',
        gold: '0 0 28px rgba(214, 183, 122, 0.22)',
      },
      keyframes: {
        twinkle: {
          '0%, 100%': { opacity: '0.18', transform: 'scale(0.85)' },
          '50%': { opacity: '0.8', transform: 'scale(1.15)' },
        },
        floatGentle: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        shimmerGold: {
          '0%': { backgroundPosition: '0% 50%' },
          '100%': { backgroundPosition: '200% 50%' },
        },
      },
      animation: {
        twinkle: 'twinkle 5.5s ease-in-out infinite',
        'float-gentle': 'floatGentle 6.5s ease-in-out infinite',
        'shimmer-gold': 'shimmerGold 8s linear infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
