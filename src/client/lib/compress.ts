/*
 * Receipt photos straight from a phone camera run to several megabytes. Before upload, an image over
 * 1 MB is redrawn as a JPEG (white behind any transparency), at most 2560 px on its long side, at the
 * best quality that brings it under 1 MB, shrinking it further if quality alone does not. PDFs and small
 * images go up untouched, and so does an image the browser cannot decode or would only make bigger.
 */

/** Images over this are re-encoded as JPEG before upload. */
export const COMPRESS_ABOVE_BYTES = 1024 * 1024;
const MAX_SIDE = 2560;
const QUALITIES = [0.85, 0.75, 0.65];
/** Each further pass draws the image this much smaller. */
const SHRINK = 0.7;
const PASSES = 3;

const jpegName = (name: string) => `${name.replace(/\.[^./]+$/, '') || 'receipt'}.jpg`;

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= COMPRESS_ABOVE_BYTES) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file;
  }
  try {
    let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    let best: Blob | null = null;
    search: for (let pass = 0; pass < PASSES; pass++, scale *= SHRINK) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const blob = await toJpeg(canvas, quality);
        if (blob && (!best || blob.size < best.size)) best = blob;
        if (blob && blob.size <= COMPRESS_ABOVE_BYTES) break search;
      }
    }
    if (!best || best.size >= file.size) return file;
    return new File([best], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}

export const shrinkImages = (files: File[]) => Promise.all(files.map(shrinkImage));
