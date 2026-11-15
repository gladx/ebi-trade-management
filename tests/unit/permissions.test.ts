import { describe, expect, test } from 'bun:test';

import {
  can,
  FULL_ACCESS,
  NO_ACCESS,
  normalizePermissions,
  SECTION_LEVELS,
  SECTIONS,
} from '../../src/shared/permissions';

describe('permissions', () => {
  test('a level includes the ones under it', () => {
    const p = { ...NO_ACCESS, deposits: 'edit' as const };
    expect(can(p, 'deposits', 'view')).toBe(true);
    expect(can(p, 'deposits', 'edit')).toBe(true);
    expect(can(p, 'deposits', 'delete')).toBe(false);
    expect(can(p, 'havalehs', 'view')).toBe(false);
  });

  test('full access is the top level of every section', () => {
    for (const s of SECTIONS) expect(can(FULL_ACCESS, s, SECTION_LEVELS[s].at(-1)!)).toBe(true);
  });

  test('stored permissions are normalised: unknown dropped, missing none, too-high lowered', () => {
    const p = normalizePermissions({ deposits: 'delete', reports: 'delete', bogus: 'edit', users: 'nope' });
    expect(p.deposits).toBe('delete');
    // «گزارش‌ها» only goes up to view.
    expect(p.reports).toBe('view');
    expect(p.users).toBe('none');
    expect(p.customers).toBe('none');
    expect(Object.keys(p).sort()).toEqual([...SECTIONS].sort());
    expect(normalizePermissions(null)).toEqual(NO_ACCESS);
  });
});
