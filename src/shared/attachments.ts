/** Receipts («رسید») attached to deposits, havalehs, invoices and payouts: what is accepted and how big. */

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENTS_PER_RECORD = 20;
/** For the file input; the server decides from the bytes. */
export const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

export type AttachmentMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** The file type from its first bytes (JPEG, PNG, WebP, PDF), or null for anything else. */
export function sniffMime(b: Uint8Array): AttachmentMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'image/png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export const ATTACHMENT_MSG = {
  type: 'فقط عکس (JPEG، PNG، WebP) یا PDF پذیرفته می‌شود.',
  size: 'حجم هر رسید حداکثر ۱۰ مگابایت است.',
  count: 'هر رکورد حداکثر ۲۰ رسید دارد.',
  empty: 'فایلی انتخاب نشده است.',
} as const;
