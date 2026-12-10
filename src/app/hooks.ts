import { useEffect, useState, useSyncExternalStore } from 'react';
import { bus } from './storage';

function subscribe(cb: () => void) {
  const onStorage = () => cb();
  bus.addEventListener('change', onStorage);
  window.addEventListener('storage', onStorage);
  return () => {
    bus.removeEventListener('change', onStorage);
    window.removeEventListener('storage', onStorage);
  };
}

let tick = 0;
bus.addEventListener('change', () => tick++);
if (typeof window !== 'undefined') window.addEventListener('storage', () => tick++);

/** Re-renders whenever local storage changes in this or another window. */
export function useStorageTick(): number {
  return useSyncExternalStore(subscribe, () => tick);
}

export function useHashRoute(): string[] {
  const get = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => setRoute(get());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path: string) => {
  window.location.hash = `#/${path}`;
};
