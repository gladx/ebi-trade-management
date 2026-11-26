/**
 * Who may do what. A role gives every section one level; a level includes the ones under it
 * (delete ⊃ edit ⊃ view). The server checks it on every route, the client only hides what is not allowed.
 */

export const SECTIONS = [
  'customers',
  'deposits',
  'havalehs',
  'payouts',
  'invoices',
  'suppliers',
  'exchangers',
  'reports',
  'users',
  'activity',
  'settings',
] as const;
export type Section = (typeof SECTIONS)[number];

export const LEVELS = ['none', 'view', 'edit', 'delete'] as const;
export type Level = (typeof LEVELS)[number];

export type Permissions = Record<Section, Level>;

export const SECTION_LABELS: Record<Section, string> = {
  customers: 'مشتریان',
  deposits: 'واریزی‌ها',
  havalehs: 'حواله‌ها',
  payouts: 'پرداخت‌های ارزی',
  invoices: 'فاکتورها',
  suppliers: 'فروشندگان',
  exchangers: 'صرافان',
  reports: 'صورتحساب و گزارش‌ها',
  users: 'کاربران و نقش‌ها',
  activity: 'لاگ فعالیت',
  settings: 'تنظیمات سازمان',
};

export const LEVEL_LABELS: Record<Level, string> = {
  none: 'بدون دسترسی',
  view: 'مشاهده',
  edit: 'ثبت و ویرایش',
  delete: 'حذف',
};

/** The levels a section can be given: reports and the log are read-only, nothing in settings is deleted. */
export const SECTION_LEVELS: Record<Section, readonly Level[]> = {
  customers: ['none', 'view', 'edit'],
  deposits: LEVELS,
  havalehs: LEVELS,
  payouts: LEVELS,
  invoices: LEVELS,
  suppliers: ['none', 'view', 'edit'],
  exchangers: ['none', 'view', 'edit'],
  reports: ['none', 'view'],
  users: ['none', 'view', 'edit'],
  activity: ['none', 'view'],
  settings: ['none', 'view', 'edit'],
};

const fill = (pick: (s: Section) => Level) =>
  Object.fromEntries(SECTIONS.map((s) => [s, pick(s)])) as Permissions;

export const NO_ACCESS: Permissions = fill(() => 'none');
/** The system «مدیر سیستم» role: the highest level of every section. */
export const FULL_ACCESS: Permissions = fill((s) => SECTION_LEVELS[s].at(-1)!);

export function can(perms: Permissions, section: Section, level: Level): boolean {
  return LEVELS.indexOf(perms[section] ?? 'none') >= LEVELS.indexOf(level);
}

/** Any stored or posted value as valid permissions: unknown sections dropped, levels a section lacks lowered. */
export function normalizePermissions(input: unknown): Permissions {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return fill((s) => {
    const allowed = SECTION_LEVELS[s];
    const wanted = LEVELS.indexOf(raw[s] as Level);
    if (wanted < 0) return 'none';
    // The highest allowed level not above the wanted one.
    return [...allowed].reverse().find((l) => LEVELS.indexOf(l) <= wanted) ?? 'none';
  });
}

/** Whether `inner` asks for nothing `outer` does not have: every section at the same level or lower. */
export function withinPermissions(inner: Permissions, outer: Permissions): boolean {
  return SECTIONS.every((s) => LEVELS.indexOf(inner[s] ?? 'none') <= LEVELS.indexOf(outer[s] ?? 'none'));
}

/* ---------------------------------------------------------------- roles */

/**
 * The built-in technical manager: every permission, defines users and roles, and is hidden from everyone
 * who does not hold it. It is the only role that cannot be edited or removed.
 */
export const SYSTEM_ROLE_NAME = 'مدیر سیستم';
/** The business owner's role: an ordinary role the technical manager may narrow. */
export const OWNER_ROLE_NAME = 'مدیر';

export type StarterRole = {
  name: string;
  permissions: Permissions;
  /** Days after recording during which the role may still change a money record; null = always. */
  editWindowDays: number | null;
};

const money = (level: Level) => ({
  deposits: level,
  havalehs: level,
  payouts: level,
  invoices: level,
});

/** Roles a new organisation starts with, beside the system one; all can be edited or removed. */
export const STARTER_ROLES: StarterRole[] = [
  {
    name: OWNER_ROLE_NAME,
    // Everything in the business, and who the users are; defining users and roles stays with «مدیر سیستم».
    permissions: { ...FULL_ACCESS, users: 'view' },
    editWindowDays: null,
  },
  {
    name: 'حسابدار',
    permissions: {
      ...NO_ACCESS,
      ...money('edit'),
      customers: 'edit',
      suppliers: 'edit',
      exchangers: 'edit',
      reports: 'view',
    },
    editWindowDays: 10,
  },
  {
    name: 'مشاهده‌گر',
    permissions: {
      ...NO_ACCESS,
      ...money('view'),
      customers: 'view',
      suppliers: 'view',
      exchangers: 'view',
      reports: 'view',
    },
    editWindowDays: null,
  },
];

/* ---------------------------------------------------------------- edit window */

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_EDIT_WINDOW_DAYS = 3650;

/**
 * Whether a record recorded at `createdAt` is past a role's edit window: after `days` days it can no
 * longer be edited, deleted, restored or given receipts by that role. No window (null) never locks.
 */
export function isPastEditWindow(createdAt: string, days: number | null | undefined, now = Date.now()) {
  if (days == null) return false;
  return now - Date.parse(createdAt) > days * DAY_MS;
}
