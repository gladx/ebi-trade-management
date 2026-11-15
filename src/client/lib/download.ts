import { useState } from 'react';

import { toastError } from '../ui/toast';

/** Fetch a file from the API and hand it to the browser as a download (keeps the session cookie). */
export async function download(url: string, fallbackName: string) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name ? decodeURIComponent(name) : fallbackName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/**
 * Downloads with a pending key per file, for button loading states. Failures show the export error
 * toast with «تلاش دوباره».
 */
export function useDownload() {
  const [pending, setPending] = useState<string | null>(null);
  async function start(key: string, url: string, fallbackName: string) {
    setPending(key);
    try {
      await download(url, fallbackName);
    } catch {
      toastError('ساخت فایل انجام نشد. دوباره تلاش کنید.', () => start(key, url, fallbackName));
    } finally {
      setPending(null);
    }
  }
  return { start, pending };
}
