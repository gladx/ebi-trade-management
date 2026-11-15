import { useSyncExternalStore } from 'react';

/** Desktop layout (sidebar, modals, docked drawer) from 1024px; below that the mobile shell. */
export const DESKTOP_QUERY = '(min-width: 1024px)';

const subscribers = new Map<string, (cb: () => void) => () => void>();

function subscribe(query: string) {
  let fn = subscribers.get(query);
  if (!fn) {
    fn = (cb) => {
      const mq = matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    };
    subscribers.set(query, fn);
  }
  return fn;
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(subscribe(query), () => matchMedia(query).matches);
}

export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY);
}
