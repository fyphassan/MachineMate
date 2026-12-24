import { createContext, useContext, useEffect, useState } from 'react'

// Dark is the default. The choice is saved in the browser and applied as <html data-theme="...">.
const KEY = 'mm_theme'
export const initialTheme = () => {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

// Colours the charts need (SVG attributes can't read CSS variables).
const PALETTES = {
  light: {
    ink: '#1b1b1b',
    axis: '#62625e',
    grid: '#e6e6e3',
    tooltipBg: '#1b1b1b',
    tooltipInk: '#ffffff',
    accent: '#d98200',
    band: 'rgba(217, 130, 0, 0.16)',
    warn: '#c99700',
    crit: '#d23a2b',
    now: '#b5b5b0',
    cursor: '#f0f0ee',
  },
  dark: {
    ink: '#e8e8e8',
    axis: '#8a8a8a',
    grid: '#262626',
    tooltipBg: '#0c0c0c',
    tooltipInk: '#ececec',
    accent: '#ff9f1c',
    band: 'rgba(255, 159, 28, 0.16)',
    warn: '#ffd23f',
    crit: '#ff4d3d',
    now: '#444444',
    cursor: '#242424',
  },
}

const ThemeContext = createContext({ theme: 'dark', palette: PALETTES.dark, toggle: () => {} })

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b1b1b' : '#ffffff')
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      /* storage unavailable */
    }
  }, [theme])
  const toggle = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'))
  return <ThemeContext.Provider value={{ theme, palette: PALETTES[theme], toggle }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
