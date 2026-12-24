import { useSyncExternalStore } from 'react';

/** Where the app is: a page and its url params. */
export type Place = { page: string; params: URLSearchParams };

/** The smallest router there is, over the part of the url after the #. Use your own. */
export function navigate(url: string): void {
  window.location.hash = url.replace(/^#/, '');
}

/** The place the url names now. */
export function usePlace(): Place {
  const hash = useSyncExternalStore(
    (listener) => {
      window.addEventListener('hashchange', listener);
      return () => window.removeEventListener('hashchange', listener);
    },
    () => window.location.hash,
  );
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { page: path || 'orders', params: new URLSearchParams(query) };
}
