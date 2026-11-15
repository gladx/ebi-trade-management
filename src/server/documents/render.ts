// @ts-expect-error -- the package's .wasm.d.ts types the module's exports; as a file import it's a path.
import imageWasm from '@takumi-rs/wasm/takumi_wasm_bg.wasm' with { type: 'file' };
import { render as renderImage } from 'takumi-js';
import { render as renderPdf } from 'takumi-pdf';

import arabic400 from '../../client/fonts/vazirmatn-arabic-400-normal.woff2' with { type: 'file' };
import arabic500 from '../../client/fonts/vazirmatn-arabic-500-normal.woff2' with { type: 'file' };
import arabic600 from '../../client/fonts/vazirmatn-arabic-600-normal.woff2' with { type: 'file' };
import arabic700 from '../../client/fonts/vazirmatn-arabic-700-normal.woff2' with { type: 'file' };
import latin400 from '../../client/fonts/vazirmatn-latin-400-normal.woff2' with { type: 'file' };
import latin500 from '../../client/fonts/vazirmatn-latin-500-normal.woff2' with { type: 'file' };
import latin600 from '../../client/fonts/vazirmatn-latin-600-normal.woff2' with { type: 'file' };
import latin700 from '../../client/fonts/vazirmatn-latin-700-normal.woff2' with { type: 'file' };
import { documentCss } from './css.macro' with { type: 'macro' };

/** Compiled at build time from src/client/styles/document.css. */
const CSS = documentCss();

const FONT_FILES = [
  [400, arabic400],
  [400, latin400],
  [500, arabic500],
  [500, latin500],
  [600, arabic600],
  [600, latin600],
  [700, arabic700],
  [700, latin700],
] as const;

/** Embedded files resolve against this module (dev path, $bunfs in the executable, or next to the JS bundle). */
const bytes = async (path: string) =>
  new Uint8Array(await Bun.file(new URL(path, import.meta.url)).arrayBuffer());

type Font = { name: string; weight: number; data: Uint8Array };
let fonts: Promise<Font[]> | null = null;
const loadFonts = () => {
  fonts ??= Promise.all(
    FONT_FILES.map(async ([weight, path]) => ({ name: 'Vazirmatn', weight, data: await bytes(path) })),
  );
  return fonts;
};
let wasm: Promise<Uint8Array> | null = null;
const loadWasm = () => {
  wasm ??= bytes(imageWasm as string);
  return wasm;
};

export type PdfOptions = {
  landscape?: boolean;
  /** HTML of the band drawn at the bottom of every page (may hold takumi-pdf's PageNumber / TotalPages). */
  footer?: string;
  /** Footer of the last page instead of `footer`. */
  lastFooter?: string;
  /** Page margins in CSS px; the documents set their own left/right padding. */
  margin?: { top: number; bottom: number | 'auto' };
  title?: string;
};

export type DocumentRenderer = {
  pdf(html: string, options?: PdfOptions): Promise<Uint8Array>;
  /** PNG at 2× of a `width` CSS-px wide document; height follows the content. */
  png(html: string, options: { width: number }): Promise<Uint8Array>;
};

/**
 * Turns server-rendered HTML (the same React components the app previews) into PDF or PNG with Takumi,
 * in WebAssembly: no browser, nothing to install next to the server.
 */
export function createDocumentRenderer(): DocumentRenderer {
  return {
    async pdf(html, { landscape, footer, lastFooter, margin, title } = {}) {
      return renderPdf(html, {
        size: 'a4',
        landscape,
        margin: { top: margin?.top ?? 0, bottom: margin?.bottom ?? 0, left: 0, right: 0 },
        footer,
        pages: lastFooter ? { last: { footer: lastFooter } } : undefined,
        css: CSS,
        fonts: await loadFonts(),
        fontFamilies: ['Vazirmatn'],
        lang: 'fa',
        backgroundColor: '#ffffff',
        metadata: title ? { title, creator: 'trade-management' } : undefined,
      });
    },
    async png(html, { width }) {
      const scale = 2;
      const out = await renderImage(html, {
        width: width * scale,
        devicePixelRatio: scale,
        format: 'png',
        css: CSS,
        fonts: await loadFonts(),
        module: await loadWasm(),
      });
      return new Uint8Array(out);
    },
  };
}
