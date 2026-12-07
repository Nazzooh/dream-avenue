/// <reference types="vite-plugin-pwa/client" />

interface Window {
  gtag?: (command: string, event: string, parameters?: Record<string, unknown>) => void;
}
