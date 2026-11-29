import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof document !== 'undefined') {
  const blockZoom = (event: Event) => {
    event.preventDefault();
  };
  document.addEventListener('gesturestart', blockZoom, { passive: false });
  document.addEventListener('gesturechange', blockZoom, { passive: false });
  document.addEventListener('gestureend', blockZoom, { passive: false });
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    },
    { passive: false }
  );
  document.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey) {
        event.preventDefault();
      }
    },
    { passive: false }
  );
}

if (import.meta.env.PROD) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Non-fatal: app still runs if service worker registration is blocked
      },
    });
  } catch {
    // Ignore SW registration failure in restricted frames
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const reg of registrations) {
        if (reg.active?.scriptURL.includes('dev-sw')) {
          void reg.unregister();
        }
      }
    })
    .catch(() => {
      // Ignore cleanup errors
    });
}

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends Component<
  { children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled via dark fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#06060B] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#0D0F19] border border-white/15 p-5 space-y-3 text-center">
            <h1 className="font-display text-lg font-bold text-white">
              LUMORA Recovery
            </h1>
            <p className="text-xs text-slate-400 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-cyan-400 text-slate-950 text-sm font-bold"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
