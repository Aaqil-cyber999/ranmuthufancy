import { lazy, type ComponentType } from 'react';

/**
 * Wraps React.lazy so a transient dynamic-import failure (network hiccup,
 * chunk cache race, server momentarily unreachable) is retried before it is
 * allowed to throw. Without this, a single failed chunk request would bubble
 * up to an error boundary (or, if none, unmount the whole app -> blank page).
 */
export function lazyLoad<T extends ComponentType<unknown>>(
  importFn: () => Promise<{ default: T }>,
  retries = 2
) {
  let attempt = 0;
  return lazy(() =>
    importFn().catch((err) => {
      if (attempt < retries) {
        attempt += 1;
        return importFn();
      }
      throw err;
    })
  );
}
