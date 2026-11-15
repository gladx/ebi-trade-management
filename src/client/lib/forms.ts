import type { ZodError } from 'zod';

import { ApiError } from './api';

/** First message per field path, e.g. { name: 'نام حساب الزامی است.', 'fields.0.label': '…' }. */
export function zodErrors(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
}

export function apiFieldErrors(err: unknown): Record<string, string> | null {
  return err instanceof ApiError && err.fields ? err.fields : null;
}

/** Move focus to the first invalid control after a failed submit. */
export function focusFirstInvalid(root: HTMLElement | null) {
  requestAnimationFrame(() => {
    const el = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus();
  });
}

export type PasswordStrength = { level: 0 | 1 | 2 | 3; label: string; width: string; tone: string };

/** Rough strength meter for the register form: «ضعیف» / «متوسط» / «قوی». */
export function passwordStrength(pw: string): PasswordStrength {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (!pw) return { level: 0, label: '', width: '0%', tone: 'var(--line)' };
  if (pw.length < 8 || score <= 1) return { level: 1, label: 'ضعیف', width: '25%', tone: 'var(--neg)' };
  if (score <= 2) return { level: 2, label: 'متوسط', width: '55%', tone: 'var(--warn)' };
  return { level: 3, label: 'قوی', width: '100%', tone: 'var(--pos)' };
}
