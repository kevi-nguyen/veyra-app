/** Optional Sentry error reporting. Native releases also use the config plugin. */
import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

/** Call once at app start, before anything renders. */
export function initSentry(): void {
  if (!dsn) {
    if (__DEV__) {
      console.log('[sentry] EXPO_PUBLIC_SENTRY_DSN not set — error tracking off');
    }
    return;
  }
  Sentry.init({
    dsn,
    // Error reporting only: no tracing, replay, request headers, or IP capture.
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
}

/** Wrap the root component for touch-event breadcrumbs; identity without a DSN. */
export function withSentry<P extends Record<string, unknown>>(root: ComponentType<P>): ComponentType<P> {
  return dsn ? Sentry.wrap(root) : root;
}

/** Exercise the global error pipeline from a development settings screen. */
export function forceSentryTestError(): never {
  throw new Error('Veyra forced test error — verifying Sentry capture, safe to ignore');
}
