import {defineTheme} from '@astryxdesign/core/theme';
import {themePalette} from '@astryxdesign/core/palette';

export const colorModes = ['light'];

/** A woven cloth on rose, set in a Clarendon like an old share certificate. */
export const loomTheme = defineTheme({
  name: 'loom',
  palette: themePalette({
    accent: '#7a1230', neutral: '#7b656b', danger: '#a3270f', warning: '#8a5a00', success: '#0f5c56',
    recipe: 'astryx-oklch-v2',
  }),
  typography: {
    scale: {base: 16, ratio: 1.2},
    body: {family: 'Hanken Grotesk Variable', fallbacks: 'system-ui, sans-serif'},
    heading: {family: 'Besley Variable', fallbacks: 'Georgia, serif', weight: '600'},
    code: {family: 'ui-monospace', fallbacks: 'monospace'},
  },
  radius: {base: 3, multiplier: 1},
  tokens: {
    '--color-background-body': ['#ffffff', '#ffffff'],
    '--color-background-surface': ['#ffffff', '#ffffff'],
    '--color-track': ['#d9b1b5', '#d9b1b5'],
    '--color-neutral': ['#7a12301f', '#7a12301f'],
    '--color-text-primary': ['#35101b', '#35101b'],
    '--color-text-secondary': ['#6a4a53', '#6a4a53'],
  },
});
