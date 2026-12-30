import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './web/App';
import './web/styles.css';
import './web/interface-v053.css';
import './web/interface-paradigms.css';
import './web/es-theme/index.css';
import {bindInterfaceParadigmDocument} from './web/interface-paradigm-preferences';
import {bindInterfaceSurfaceDocument} from './web/interface-surface-preferences';
import {bindInterfaceThemeDocument} from './web/interface-theme-preferences';
import {bindOpusVisualEdition} from './web/opus-review-edition';
import OpusMotionEffectsLayer from './web/OpusMotionEffectsLayer';
import OpusLivingTextLayer from './web/OpusLivingTextLayer';

// All native main/model windows share this entry, before their first render.
import './web/macos-themes.css';
import './web/macos-v2.css';
import './web/macos-chrome.css';
import './web/ui-polish.css';
bindInterfaceThemeDocument(document);
bindInterfaceSurfaceDocument(document);
bindInterfaceParadigmDocument(document);
bindOpusVisualEdition(document);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <OpusMotionEffectsLayer />
    <OpusLivingTextLayer />
    <App />
  </React.StrictMode>
);
