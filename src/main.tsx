import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Reveal icons only once the icon font is actually available, so a font
// failure can never show raw English icon names in the UI.
if (document.fonts?.load) {
  void document.fonts
    .load('24px "Material Symbols Outlined"')
    .then(() => document.documentElement.classList.add('icons-loaded'))
    .catch(() => undefined);
} else {
  document.documentElement.classList.add('icons-loaded');
}

// Non-critical font weights load after first paint so the embedded font
// CSS does not block mobile rendering; font-display: swap covers the gap.
const loadSecondaryFonts = () => {
  void import('./styles/fonts/vazirmatn-medium.css');
  void import('./styles/fonts/vazirmatn-semibold.css');
  void import('./styles/fonts/vazirmatn-bold.css');
};
// Load in idle time (with a timeout so weights still arrive on busy
// phones): first paint and interaction never compete with these fonts.
const idleWindow = window as Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};
if (idleWindow.requestIdleCallback) {
  idleWindow.requestIdleCallback(loadSecondaryFonts, { timeout: 2500 });
} else {
  window.setTimeout(loadSecondaryFonts, 1200);
}
