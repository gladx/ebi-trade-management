import { createContext, useContext } from 'react';

import type { Me } from '../../shared/api-types';
import { can, isPastEditWindow, type Level, type Section } from '../../shared/permissions';

/** The signed-in user; only provided inside <RequireAuth>, so it is never null there. */
export const MeContext = createContext<Me | null>(null);

export function useAuthedMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useAuthedMe() used outside <RequireAuth>');
  return me;
}

/**
 * Whether the signed-in user's role reaches `level` in `section`. Only decides what the screen offers:
 * the server checks every request again.
 */
export function useCan(): (section: Section, level?: Level) => boolean {
  const me = useAuthedMe();
  return (section, level = 'view') => can(me.permissions, section, level);
}

/**
 * Whether a money record recorded at `createdAt` is past the edit window of the signed-in user's role
 * (set per role by «مدیر سیستم»): it can then only be looked at.
 */
export function useEditLocked(): (createdAt: string) => boolean {
  const { role } = useAuthedMe();
  return (createdAt) => isPastEditWindow(createdAt, role.editWindowDays);
}
