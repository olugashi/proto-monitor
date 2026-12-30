import { createTheme, type Theme } from '@mui/material/styles';
import type { PaletteMode } from '@mui/material';

const mono = '"Cascadia Code", "Consolas", "SFMono-Regular", "Menlo", monospace';

/** Syntax colors for the JSON / ICD views, per palette mode. */
interface SyntaxColors {
  key: string;
  string: string;
  number: string;
  bool: string;
  null: string;
  punct: string;
}

/** Colors for the hand-drawn canvas IO graph, per palette mode. */
interface ChartColors {
  grid: string;
  axis: string;
  label: string;
}

// Extend the MUI palette with our custom color groups so components can read them from the theme.
declare module '@mui/material/styles' {
  interface Palette {
    syntax: SyntaxColors;
    chart: ChartColors;
    activityBar: string;
  }
  interface PaletteOptions {
    syntax?: SyntaxColors;
    chart?: ChartColors;
    activityBar?: string;
  }
}

const dark = {
  primary: '#90caf9',
  background: { default: '#121212', paper: '#1e1e1e' },
  syntax: { key: '#9cdcfe', string: '#ce9178', number: '#b5cea8', bool: '#569cd6', null: '#808080', punct: '#8a8a8a' },
  chart: { grid: '#2b2b2b', axis: '#454545', label: '#8a8a8a' },
  activityBar: '#333333',
  scrollThumb: '#424242',
  scrollThumbHover: '#4f4f4f',
};

const light = {
  primary: '#1976d2',
  background: { default: '#f5f5f5', paper: '#ffffff' },
  syntax: { key: '#0451a5', string: '#a31515', number: '#098658', bool: '#0000ff', null: '#808080', punct: '#6a6a6a' },
  chart: { grid: '#e4e4e4', axis: '#bdbdbd', label: '#757575' },
  activityBar: '#e0e0e0',
  scrollThumb: '#c1c1c1',
  scrollThumbHover: '#a8a8a8',
};

/**
 * Build the Material theme for a given mode. A dark palette suits a live telemetry dashboard,
 * but the app also offers a light ("day") mode; everything else is stock MUI. Density is dialled
 * down (small controls, compact spacing) because the UI packs a lot of rows into little space.
 */
export function makeTheme(mode: PaletteMode): Theme {
  const c = mode === 'dark' ? dark : light;
  return createTheme({
    palette: {
      mode,
      primary: { main: c.primary },
      secondary: { main: '#ce93d8' },
      success: { main: '#66bb6a' },
      warning: { main: '#ffa726' },
      error: { main: '#f44336' },
      background: c.background,
      syntax: c.syntax,
      chart: c.chart,
      activityBar: c.activityBar,
    },
    typography: {
      fontFamily: '"Roboto", "Segoe UI", system-ui, -apple-system, sans-serif',
      fontSize: 13,
    },
    shape: { borderRadius: 4 },
    components: {
      MuiTextField: { defaultProps: { size: 'small', variant: 'outlined' } },
      MuiSelect: { defaultProps: { size: 'small' } },
      MuiButton: { defaultProps: { size: 'small' } },
      MuiIconButton: { defaultProps: { size: 'small' } },
      MuiToggleButtonGroup: { defaultProps: { size: 'small' } },
      MuiTooltip: { defaultProps: { arrow: true } },
      // Scrollbars follow the palette mode (previously fixed dark values in global.css).
      MuiCssBaseline: {
        styleOverrides: {
          '::-webkit-scrollbar': { width: 10, height: 10 },
          '::-webkit-scrollbar-thumb': { background: c.scrollThumb, borderRadius: 5 },
          '::-webkit-scrollbar-thumb:hover': { background: c.scrollThumbHover },
          '::-webkit-scrollbar-track': { background: 'transparent' },
        },
      },
    },
  });
}

/** Shared monospace font stack for JSON / ICD / flow views. */
export const monoFont = mono;
