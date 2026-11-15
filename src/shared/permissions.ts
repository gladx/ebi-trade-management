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
  reports: ['none', 'view'],
  users: LEVELS,
  activity: ['none', 'view'],
  settings: ['none', 'view', 'edit'],
};

const fill = (pick: (s: Section) => Level) =>
  Object.fromEntries(SECTIONS.map((s) => [s, pick(s)])) as Permissions;

export const NO_ACCESS: Permissions = fill(() => 'none');
/** The system «مدیر» role: the highest level of every section. */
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

/** Roles a new organisation starts with, beside the system «مدیر»; both can be edited or removed. */
export const STARTER_ROLES: { name: string; permissions: Permissions }[] = [
  {
    name: 'حسابدار',
    permissions: {
      ...NO_ACCESS,
      customers: 'edit',
      deposits: 'edit',
      havalehs: 'edit',
      payouts: 'edit',
      invoices: 'edit',
      suppliers: 'edit',
      reports: 'view',
    },
  },
  {
    name: 'مشاهده‌گر',
    permissions: {
      ...NO_ACCESS,
      customers: 'view',
      deposits: 'view',
      havalehs: 'view',
      payouts: 'view',
      invoices: 'view',
      suppliers: 'view',
      reports: 'view',
    },
  },
];
