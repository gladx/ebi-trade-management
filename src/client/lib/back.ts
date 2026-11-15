import { useEffect, useEffectEvent } from 'react';

/*
 * Back closes overlays (dialogs, sheets, the receipt viewer) instead of changing the page under them.
 *
 * An open overlay adds a history entry for the same URL, marked in its state (a «layer»). Back (the
 * browser's button, the phone's back gesture) leaves that entry, and the overlay closes. Closing it any
 * other way (×, a tap on the scrim, Escape, saving) steps back over its entry, so history is as before.
 *
 * The router keeps working untouched: a layer's entry copies the router's state (same key and index), and
 * a router `replace` while a layer is on top (live filters in a sheet) keeps the mark. When an overlay
 * closes, the entry under it takes the URL its entry had by then, so those filter changes stay. Entries
 * left behind (a page opened from inside an overlay, a reload with one open) are skipped when back or
 * forward lands on them.
 */

const KEY = 'tmLayer';
/** Marks from an earlier page load belong to overlays that are gone. */
const LOAD = Math.random().toString(36).slice(2, 10);

type Mark = { load: string; n: number };
type Layer = {
  n: number;
  close: () => void;
  /** Closed by the app, its entry not yet stepped over. */
  closed: boolean;
  /** The router's index of the entry under it (shared by stacked layers). */
  idx: unknown;
  /** Its entry's URL, kept current through `replaceState`. */
  href: string;
};

const layers: Layer[] = [];
let seq = 0;
let flushQueued = false;
/** After stepping back: the URL to give the entry we land on, if it is the one under the layers. */
let restore: { href: string; idx: unknown } | null = null;
/** The entry after this one is a closed overlay's: going forward would show nothing new. */
let staleAhead = false;

/** Whether forward leads somewhere: false when the next entry is only a closed overlay's. */
export const forwardIsStale = () => staleAhead;

function markOf(state: unknown): Mark | null {
  if (!state || typeof state !== 'object') return null;
  const m = (state as Record<string, unknown>)[KEY];
  return m && typeof m === 'object' ? (m as Mark) : null;
}

const layerOf = (m: Mark | null) => (m?.load === LOAD ? layers.find((l) => l.n === m.n) : undefined);

function openLayer(close: () => void): Layer {
  const top = layers.at(-1);
  // One overlay replaced by another in the same render (details → edit): it takes over the entry.
  if (top?.closed && layerOf(markOf(history.state)) === top) {
    top.closed = false;
    top.close = close;
    return top;
  }
  const layer: Layer = { n: ++seq, close, closed: false, idx: history.state?.idx, href: location.href };
  history.pushState({ ...history.state, [KEY]: { load: LOAD, n: layer.n } satisfies Mark }, '');
  layers.push(layer);
  return layer;
}

function closeLayer(layer: Layer) {
  if (layer.closed || !layers.includes(layer)) return;
  layer.closed = true;
  if (!flushQueued) {
    flushQueued = true;
    // After the render that closed it, so an overlay opened in the same render can take its entry.
    setTimeout(flush, 0);
  }
}

/** Step back over the entries of overlays the app closed (only those on top of the stack). */
function flush() {
  flushQueued = false;
  let k = 0;
  while (k < layers.length && layers[layers.length - 1 - k]!.closed) k++;
  if (!k) return;
  const gone = layers.splice(layers.length - k);
  // A page opened on top of them (from inside the overlay): leave the entries, they are skipped later.
  const top = markOf(history.state);
  if (top?.load !== LOAD || top.n !== gone.at(-1)!.n) return;
  restore = { href: location.href, idx: gone[0]!.idx };
  history.go(-k);
}

function onPopState() {
  const mark = markOf(history.state);
  const live = layerOf(mark);
  if (mark && !live) {
    // An entry whose overlay is gone shows the same page as the one under it: skip it.
    restore ??= { href: location.href, idx: history.state?.idx };
    history.back();
    return;
  }
  // Back left the entries of the overlays above this one: close them, top first.
  const keep = live ? layers.indexOf(live) + 1 : 0;
  if (keep < layers.length) {
    const gone = layers.splice(keep);
    restore ??= { href: gone.at(-1)!.href, idx: gone[0]!.idx };
    for (const l of gone.reverse()) if (!l.closed) l.close();
  }
  // Stepped back under overlay entries: they are still ahead, but closed.
  staleAhead = restore !== null;
  if (restore) {
    // Only on the entry right under the overlays; a jump further back keeps that page's own URL.
    if (history.state?.idx === restore.idx && location.href !== restore.href) {
      history.replaceState(history.state, '', restore.href);
    }
    restore = null;
  }
}

if (typeof window !== 'undefined') {
  // Development reloads this module: drop the previous copy's listener and patches.
  const g = globalThis as {
    __zkLayers?: { pop: () => void; replace: History['replaceState']; push: History['pushState'] };
  };
  const nativeReplace = g.__zkLayers?.replace ?? history.replaceState;
  const nativePush = g.__zkLayers?.push ?? history.pushState;
  if (g.__zkLayers) window.removeEventListener('popstate', g.__zkLayers.pop);
  g.__zkLayers = { pop: onPopState, replace: nativeReplace, push: nativePush };

  // A new entry drops everything ahead of it.
  history.pushState = function pushState(
    this: History,
    data: unknown,
    unused: string,
    url?: string | URL | null,
  ) {
    staleAhead = false;
    nativePush.call(this, data, unused, url);
  };

  // The router replaces the whole state; keep the mark (and the layer's URL) when it does.
  history.replaceState = function replaceState(
    this: History,
    data: unknown,
    unused: string,
    url?: string | URL | null,
  ) {
    const mark = markOf(this.state);
    const keep = mark && !markOf(data) && (data === null || typeof data === 'object');
    nativeReplace.call(this, keep ? { ...(data as object), [KEY]: mark } : data, unused, url);
    const layer = layerOf(mark);
    if (layer) layer.href = location.href;
  };
  // Registered before the router's own listener, so it sees the restored URL.
  window.addEventListener('popstate', onPopState);

  // Reloaded with an overlay open: step back to the page's own entry.
  if (markOf(history.state)) {
    restore = { href: location.href, idx: history.state?.idx };
    history.back();
  }
}

/** While `open`, back closes the overlay (`close` should set it closed). */
export function useBackToClose(open: boolean, close: () => void) {
  const onBack = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    const layer = openLayer(() => onBack());
    return () => closeLayer(layer);
  }, [open]);
}
