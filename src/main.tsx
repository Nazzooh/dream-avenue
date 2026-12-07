import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Import global styles
import './styles/globals.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void Promise.all([import('virtual:pwa-register'), import('sonner')]).then(([{ registerSW }, { toast }]) => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        toast('A website update is ready.', {
          duration: Infinity,
          action: { label: 'Reload', onClick: () => void update(true) },
        });
      },
      onRegisteredSW(_swScriptUrl, registration) {
        if (navigator.onLine && registration) {
          void registration.update().catch((error: unknown) => {
            console.error('Failed to check for a service worker update.', error);
          });
        }
      },
      onRegisterError(error) {
        console.error('Service worker registration failed.', error);
      },
    });
  });
}

// Do not let an installed production service worker mask Vite changes locally.
if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => void registration.unregister());
  });
  if ('caches' in window) {
    void window.caches.keys().then((keys) => {
      keys.forEach((key) => void window.caches.delete(key));
    });
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
