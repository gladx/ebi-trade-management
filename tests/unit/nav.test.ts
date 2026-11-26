import { describe, expect, test } from 'bun:test';

import { NAV, visibleNav } from '../../src/client/app/Shell';
import { FULL_ACCESS, NO_ACCESS, STARTER_ROLES } from '../../src/shared/permissions';

const paths = (list: { to: string }[]) => list.map((n) => n.to);

describe('the menu follows the role', () => {
  test('a manager sees every page', () => {
    expect(visibleNav(FULL_ACCESS)).toEqual(NAV);
  });

  test('a role without any access keeps the dashboard, the notes and its own settings', () => {
    expect(paths(visibleNav(NO_ACCESS))).toEqual(['/', '/notes', '/settings']);
  });

  test('the owner sees everything; the accountant and the viewer see the money pages and reports', () => {
    expect(visibleNav(STARTER_ROLES[0]!.permissions)).toEqual(NAV);
    for (const role of STARTER_ROLES.slice(1)) {
      const shown = paths(visibleNav(role.permissions));
      expect(shown).toEqual([
        '/',
        '/customers',
        '/deposits',
        '/havalehs',
        '/payouts',
        '/invoices',
        '/suppliers',
        '/exchangers',
        '/notes',
        '/reports',
        '/settings',
      ]);
    }
  });

  test('one section opens one page', () => {
    expect(paths(visibleNav({ ...NO_ACCESS, activity: 'view' }))).toEqual([
      '/',
      '/notes',
      '/activity',
      '/settings',
    ]);
  });
});
