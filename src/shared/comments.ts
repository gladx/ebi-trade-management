/**
 * Comments («یادداشت‌ها»): on a deposit, havaleh, invoice or payout, on a customer, or general (no subject,
 * `entity_id` 0). Each is a note, a point the customer made, or a task; a task moves through its statuses.
 */

export const COMMENT_TARGETS = ['deposit', 'havaleh', 'invoice', 'payout', 'customer', 'general'] as const;
export type CommentTarget = (typeof COMMENT_TARGETS)[number];

export const COMMENT_TARGET_LABELS: Record<CommentTarget, string> = {
  deposit: 'واریزی',
  havaleh: 'حواله',
  invoice: 'فاکتور',
  payout: 'پرداخت ارزی',
  customer: 'مشتری',
  general: 'یادداشت کلی',
};

export const COMMENT_KINDS = ['note', 'customer', 'task'] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];

export const COMMENT_KIND_LABELS: Record<CommentKind, string> = {
  note: 'یادداشت',
  customer: 'نکتهٔ مشتری',
  task: 'کار',
};

export const TASK_STATUSES = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'انجام نشده',
  doing: 'در حال انجام',
  done: 'انجام شد',
};
