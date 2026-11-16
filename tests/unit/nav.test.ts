import { describe, expect, test } from 'bun:test';

import { NAV, visibleNav } from '../../src/client/app/Shell';
import { FULL_ACCESS, NO_ACCESS, STARTER_ROLES } from '../../src/shared/permissions';

const paths = (list: { to: string }[]) => list.map((n) => n.to);

describe('the menu follows the role', () => {
  test('a manager sees every page', () => {
    expect(visibleNav(FULL_ACCESS)).toEqual(NAV);
  });

  test('a role without any access keeps the dashboard and its own settings', () => {
    expect(paths(visibleNav(NO_ACCESS))).toEqual(['/', '/settings']);
  });

  test('the starter roles see the money pages and reports, not users or the log', () => {
    for (const role of STARTER_ROLES) {
      const shown = paths(visibleNav(role.permissions));
      expect(shown).toEqual([
        '/',
        '/customers',
        '/deposits',
        '/havalehs',
        '/payouts',
        '/invoices',
        '/suppliers',
        '/reports',
        '/settings',
      ]);
    }
  });

  test('one section opens one page', () => {
    expect(paths(visibleNav({ ...NO_ACCESS, activity: 'view' }))).toEqual(['/', '/activity', '/settings']);
  });
});
