import {createRoot} from 'react-dom/client';
import {Theme} from '@astryxdesign/core/theme';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@fontsource-variable/besley';
import '@fontsource-variable/hanken-grotesk';
import {loomTheme} from './theme/loom.js';
import './theme/loom.css';
import './styles.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <InternationalizationProvider locale="en-GB">
    <Theme theme={loomTheme} mode="light"><App /></Theme>
  </InternationalizationProvider>,
);
