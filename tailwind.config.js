/** @type {import('tailwindcss').Config} */
const hsl = name => `hsl(var(--${name}))`
const pair = name => ({ DEFAULT: hsl(name), foreground: hsl(`${name}-foreground`) })

module.exports = {
  // The app is light only. Class mode with no .dark class anywhere keeps the
  // dark: variants inside components/ui from ever following the OS setting.
  darkMode: ['class'],
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './app/**/*.{js,jsx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-fraunces)', 'Georgia', 'serif'],
        serif: ['var(--font-fraunces)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif']
      },
      fontSize: {
        meta: ['13px', '18px'],
        action: ['15px', { lineHeight: '20px', fontWeight: '600' }],
        body: ['16px', '24px']
      },
      colors: {
        ink: '#16181D',
        paper: '#FBF8F3',
        crown: '#E8A317',
        mort: '#7A4A2B',
        unvisited: '#ECE7DF',
        coast: '#D6CFC4',
        danger: '#A8261C',

        // Tokens used by components/ui
        border: hsl('border'),
        input: hsl('input'),
        ring: hsl('ring'),
        background: hsl('background'),
        foreground: hsl('foreground'),
        primary: pair('primary'),
        secondary: pair('secondary'),
        destructive: pair('destructive'),
        muted: pair('muted'),
        accent: pair('accent'),
        popover: pair('popover'),
        card: pair('card')
      },
      borderRadius: {
        sheet: '20px',
        card: '12px',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' }
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out'
      }
    }
  },
  plugins: [require('tailwindcss-animate')]
}
