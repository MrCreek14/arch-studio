module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{ts,tsx}',
    './src/standalone-player/index.html',
    './src/standalone-player/**/*.{ts,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        workspace: 'var(--workspace)',
        panel: 'var(--panel)',
        line: 'var(--line)',
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        accent: 'var(--accent)',
        'accent-soft': 'var(--accent-soft)'
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace']
      }
    }
  }
}
