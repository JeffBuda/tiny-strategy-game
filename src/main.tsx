/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />
import './app/startConsoleCapture';
import './app/startViewportRecovery';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { AppErrorBoundary } from './components/layout/AppErrorBoundary';
import { recordAppRun } from './hooks/useAppInstall';
import { APP_VERSION } from './lib/appVersion';
import { pwaUpdateStore } from './lib/pwaUpdateStore';
import { startServiceWorker } from './lib/registerServiceWorker';
import './index.css';

recordAppRun(APP_VERSION);

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Mount point #root not found');
}
ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  startServiceWorker({ register: registerSW, store: pwaUpdateStore });
}
