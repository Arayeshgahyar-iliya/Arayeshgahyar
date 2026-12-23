import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Non-critical font weights load after first paint so the embedded font
// CSS does not block mobile rendering; font-display: swap covers the gap.
const loadSecondaryFonts = () => {
  void import('./styles/fonts/vazirmatn-medium.css');
  void import('./styles/fonts/vazirmatn-semibold.css');
  void import('./styles/fonts/vazirmatn-bold.css');
};
if ('requestIdleCallback' in window) {
  window.requestIdleCallback(loadSecondaryFonts, {timeout: 2000});
} else {
  globalThis.setTimeout(loadSecondaryFonts, 200);
}
