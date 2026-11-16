import { useState } from 'react';

import type { Role, UserItem } from '../../shared/api-types';
import { formatDateTime, formatNumber } from '../../shared/format';
import {
  type Level,
  LEVEL_LABELS,
  LEVELS,
  NO_ACCESS,
  type Permissions,
  SECTION_LABELS,
  SECTION_LEVELS,
  SECTIONS,
} from '../../shared/permissions';
import { roleInput, userInput, userPatch } from '../../shared/schemas';
import { Page } from '../app/Shell';
import { type Column, DataTable, Panel } from '../components/table';
import { errorMessage } from '../lib/api';
import { apiFieldErrors, zodErrors } from '../lib/forms';
import { useAuthedMe, useCan } from '../lib/me';
import { useDeleteRole, useRoles, useSaveRole, useSaveUser, useUsers } from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { Badge, Banner, ErrorState, Skeleton } from '../ui/display';
import { Field, Segmented, Select, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';
import { ConfirmDialog, Dialog } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';

/* ---------------------------------------------------------------- user form */

function UserForm({
  record,
  roles,
  onClose,
}: {
  record: UserItem | null;
  roles: Role[];
  onClose: () => void;
}) {
  const me = useAuthedMe();
  const save = useSaveUser();
  const [name, setName] = useState(record?.name ?? '');
  const [username, setUsername] = useState(record?.username ?? '');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState(record ? String(record.roleId) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const self = record?.id === me.id;

  function submit() {
    const base = { name, username, roleId: Number(roleId) || undefined };
    const input = record ? { ...base, ...(password ? { password } : {}) } : { ...base, password };
    const parsed = (record ? userPatch : userInput).safeParse(input);
    setGeneral(null);
    if (!parsed.success) return setErrors(zodErrors(parsed.error));
    setErrors({});
    save.mutate(
      { id: record?.id, input: input as Parameters<typeof save.mutate>[0]['input'] },
      {
        onSuccess: () => {
          toast({ message: record ? 'کاربر ویرایش شد' : 'کاربر ساخته شد' });
          onClose();
        },
        onError: (err) => {
          const fields = apiFieldErrors(err);
          setErrors(fields ?? {});
          setGeneral(fields ? null : errorMessage(err));
        },
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={record ? 'ویرایش کاربر' : 'کاربر جدید'}
      width={560}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {record ? 'ذخیره' : 'ساخت کاربر'}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
        </>
      }
    >
      {general && <Banner tone="neg">{general}</Banner>}
      <Field label="نام و نام خانوادگی" required error={errors.name}>
        <TextInput value={name} invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="نام کاربری"
        required
        error={errors.username}
        hint="حروف لاتین، عدد، نقطه یا خط تیره؛ با آن وارد می‌شود."
      >
        <TextInput
          value={username}
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          invalid={!!errors.username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </Field>
      <Field
        label={record ? 'رمز عبور جدید' : 'رمز عبور'}
        required={!record}
        optional={!!record}
        error={errors.password}
        hint={
          record
            ? 'خالی بماند، رمز تغییر نمی‌کند. با تغییر رمز، کاربر از همهٔ دستگاه‌ها خارج می‌شود.'
            : 'دست‌کم ۸ نویسه. آن را به کاربر بدهید؛ بعداً خودش می‌تواند عوضش کند.'
        }
      >
        <TextInput
          value={password}
          dir="ltr"
          type="text"
          autoComplete="new-password"
          invalid={!!errors.password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Field
        label="نقش"
        required
        error={errors.roleId}
        hint={self ? 'نقش خودتان را نمی‌توانید تغییر دهید.' : 'دسترسی کاربر به بخش‌ها از نقش او می‌آید.'}
      >
        <Select
          value={roleId || undefined}
          onValueChange={setRoleId}
          disabled={self}
          invalid={!!errors.roleId}
          placeholder="انتخاب نقش…"
          options={roles.map((r) => ({ value: String(r.id), label: r.name }))}
        />
      </Field>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- role form: the permission matrix */

function RoleForm({ record, onClose }: { record: Role | null; onClose: () => void }) {
  const save = useSaveRole();
  const [name, setName] = useState(record?.name ?? '');
  const [permissions, setPermissions] = useState<Permissions>(record?.permissions ?? NO_ACCESS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const locked = !!record?.system;

  function submit() {
    const input = { name, permissions };
    const parsed = roleInput.safeParse(input);
    setGeneral(null);
    if (!parsed.success) return setErrors(zodErrors(parsed.error));
    setErrors({});
    save.mutate(
      { id: record?.id, input },
      {
        onSuccess: () => {
          toast({ message: record ? 'نقش ویرایش شد' : 'نقش ساخته شد' });
          onClose();
        },
        onError: (err) => {
          const fields = apiFieldErrors(err);
          setErrors(fields ?? {});
          setGeneral(fields ? null : errorMessage(err));
        },
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={record ? `نقش «${record.name}»` : 'نقش جدید'}
      width={760}
      footer={
        <>
          {!locked && (
            <Button loading={save.isPending} onClick={submit}>
              {record ? 'ذخیره' : 'ساخت نقش'}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {locked ? 'بستن' : 'انصراف'}
          </Button>
        </>
      }
    >
      {general && <Banner tone="neg">{general}</Banner>}
      {locked && <Banner tone="pri">نقش «مدیر» به همهٔ بخش‌ها دسترسی کامل دارد و قابل تغییر نیست.</Banner>}
      <Field label="نام نقش" required error={errors.name}>
        <TextInput
          value={name}
          disabled={locked}
          invalid={!!errors.name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold">دسترسی به بخش‌ها</span>
        <p className="text-c text-muted">
          هر سطح، سطح‌های قبلی را هم دارد: «ثبت و ویرایش» شامل مشاهده است و «حذف» شامل هر دو.
        </p>
        <ul className="flex flex-col rounded-[14px] border border-line">
          {SECTIONS.map((section) => (
            <li
              key={section}
              className="flex flex-col gap-1.5 border-b border-line px-3 py-2.5 last:border-b-0 lg:flex-row lg:items-center lg:gap-3"
            >
              <span className="font-semibold lg:w-44 lg:flex-none">{SECTION_LABELS[section]}</span>
              <div
                role="radiogroup"
                aria-label={SECTION_LABELS[section]}
                className="grid flex-1 grid-cols-4 gap-1"
              >
                {LEVELS.map((level: Level) => {
                  // Every level has its own column, so the rows line up; a level a section lacks leaves a gap.
                  if (!SECTION_LEVELS[section].includes(level)) return <span key={level} />;
                  const on = permissions[section] === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={locked}
                      onClick={() => setPermissions((p) => ({ ...p, [section]: level }))}
                      className={cn(
                        'h-9 rounded-[9px] border border-line px-1 text-[12.5px] font-semibold whitespace-nowrap text-muted',
                        on &&
                          (level === 'none'
                            ? 'border-line-strong bg-surface-2 text-ink'
                            : 'border-primary bg-primary-soft text-primary-ink'),
                        locked && 'cursor-not-allowed',
                      )}
                    >
                      {LEVEL_LABELS[level]}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

/** «مشاهده: مشتریان، واریزی‌ها · ثبت و ویرایش: …»: a role's access in one line per level. */
function RoleSummary({ role }: { role: Role }) {
  if (role.system) return <span className="text-s text-muted">دسترسی کامل به همهٔ بخش‌ها</span>;
  const groups = (['delete', 'edit', 'view'] as const)
    .map((level) => ({ level, sections: SECTIONS.filter((sec) => role.permissions[sec] === level) }))
    .filter((g) => g.sections.length > 0);
  if (groups.length === 0) return <span className="text-s text-muted">بدون دسترسی به هیچ بخشی</span>;
  return (
    <ul className="flex flex-col gap-0.5 text-s">
      {groups.map((g) => (
        <li key={g.level}>
          <b>{LEVEL_LABELS[g.level]}:</b>{' '}
          <span className="text-muted">{g.sections.map((sec) => SECTION_LABELS[sec]).join('، ')}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- page */

export function UsersPage() {
  const me = useAuthedMe();
  const can = useCan();
  const s = useSettings();
  const users = useUsers();
  const roles = useRoles();
  const saveUser = useSaveUser();
  const deleteRole = useDeleteRole();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [userForm, setUserForm] = useState<{ record: UserItem | null } | null>(null);
  const [roleForm, setRoleForm] = useState<{ record: Role | null } | null>(null);
  const [toggling, setToggling] = useState<UserItem | null>(null);
  const [removing, setRemoving] = useState<Role | null>(null);
  const canEdit = can('users', 'edit');

  const columns: Column<UserItem>[] = [
    {
      key: 'name',
      header: 'نام',
      mobile: 'title',
      cell: (u) => (
        <span className="flex items-center gap-2">
          <span className="font-semibold">{u.name}</span>
          {u.id === me.id && (
            <Badge kind="info" icon={false}>
              شما
            </Badge>
          )}
          {u.disabledAt && <Badge kind="disabled" />}
        </span>
      ),
    },
    {
      key: 'username',
      header: 'نام کاربری',
      cell: (u) => (
        <span dir="ltr" className="[unicode-bidi:isolate]">
          {u.username}
        </span>
      ),
    },
    { key: 'role', header: 'نقش', mobile: 'side', cell: (u) => u.roleName },
    {
      key: 'last',
      header: 'آخرین ورود',
      cell: (u) => (
        <span className="text-muted">
          {u.lastLoginAt ? formatDateTime(u.lastLoginAt, s) : 'هنوز وارد نشده'}
        </span>
      ),
    },
  ];

  return (
    <Page
      title="کاربران و نقش‌ها"
      subtitle="هر کاربر یک نقش دارد و نقش تعیین می‌کند کدام بخش‌ها را ببیند یا تغییر دهد."
      actions={
        canEdit &&
        (tab === 'users' ? (
          <Button icon="userPlus" onClick={() => setUserForm({ record: null })}>
            کاربر جدید
          </Button>
        ) : (
          <Button icon="plus" onClick={() => setRoleForm({ record: null })}>
            نقش جدید
          </Button>
        ))
      }
    >
      <Segmented
        aria-label="کاربران یا نقش‌ها"
        value={tab}
        onValueChange={setTab}
        className="lg:w-80"
        options={[
          { value: 'users', label: 'کاربران', icon: 'users' },
          { value: 'roles', label: 'نقش‌ها', icon: 'lock' },
        ]}
      />

      {tab === 'users' ? (
        <DataTable
          columns={columns}
          rows={users.data}
          rowKey={(u) => u.id}
          loading={users.isPending}
          error={users.isError}
          onRetry={() => users.refetch()}
          onRowClick={canEdit ? (u) => setUserForm({ record: u }) : undefined}
          rowClassName={(u) => (u.disabledAt ? 'opacity-70' : undefined)}
          actions={
            canEdit
              ? (u) => [
                  { label: 'ویرایش و تغییر رمز', icon: 'edit', onSelect: () => setUserForm({ record: u }) },
                  ...(u.id === me.id
                    ? []
                    : [
                        u.disabledAt
                          ? {
                              label: 'فعال کردن',
                              icon: 'playCircle' as const,
                              onSelect: () => setToggling(u),
                            }
                          : {
                              label: 'غیرفعال کردن',
                              icon: 'pauseCircle' as const,
                              danger: true,
                              onSelect: () => setToggling(u),
                            },
                      ]),
                ]
              : undefined
          }
          empty={{ icon: 'users', title: 'کاربری نیست' }}
        />
      ) : roles.isError ? (
        <ErrorState onRetry={() => roles.refetch()} />
      ) : !roles.data ? (
        <Skeleton className="h-48 rounded-[16px]" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {roles.data.map((role) => (
            <Panel
              key={role.id}
              title={
                <span className="flex items-center gap-2">
                  {role.system && <Icon name="lock" size="s" className="text-muted" />}
                  {role.name}
                  <span className="text-c font-normal text-muted">
                    {formatNumber(role.userCount, s)} کاربر
                  </span>
                </span>
              }
              action={
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={canEdit && !role.system ? 'edit' : 'eye'}
                    onClick={() => setRoleForm({ record: role })}
                  >
                    {canEdit && !role.system ? 'ویرایش' : 'مشاهده'}
                  </Button>
                  {can('users', 'delete') && !role.system && (
                    <Button
                      variant="dangerGhost"
                      size="sm"
                      iconOnly
                      icon="trash"
                      aria-label={`حذف نقش ${role.name}`}
                      disabled={role.userCount > 0}
                      disabledReason="این نقش به کاربرانی داده شده است."
                      onClick={() => setRemoving(role)}
                    />
                  )}
                </span>
              }
            >
              <RoleSummary role={role} />
            </Panel>
          ))}
        </div>
      )}

      {userForm && roles.data && (
        <UserForm record={userForm.record} roles={roles.data} onClose={() => setUserForm(null)} />
      )}
      {roleForm && <RoleForm record={roleForm.record} onClose={() => setRoleForm(null)} />}

      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(o) => !o && setToggling(null)}
        icon={toggling?.disabledAt ? 'playCircle' : 'pauseCircle'}
        tone={toggling?.disabledAt ? 'pri' : 'warn'}
        title={toggling?.disabledAt ? `«${toggling.name}» فعال شود؟` : `«${toggling?.name}» غیرفعال شود؟`}
        description={
          toggling?.disabledAt
            ? 'کاربر دوباره می‌تواند وارد شود.'
            : 'کاربر همین حالا از همهٔ دستگاه‌ها خارج می‌شود و دیگر نمی‌تواند وارد شود. سابقهٔ فعالیتش می‌ماند.'
        }
        actions={
          <>
            <Button
              variant={toggling?.disabledAt ? 'primary' : 'danger'}
              loading={saveUser.isPending}
              onClick={() =>
                toggling &&
                saveUser.mutate(
                  { id: toggling.id, input: { disabled: !toggling.disabledAt } },
                  {
                    onSuccess: () => {
                      toast({ message: toggling.disabledAt ? 'کاربر فعال شد' : 'کاربر غیرفعال شد' });
                      setToggling(null);
                    },
                    onError: (err) => {
                      toastError(errorMessage(err));
                      setToggling(null);
                    },
                  },
                )
              }
            >
              {toggling?.disabledAt ? 'فعال کردن' : 'غیرفعال کردن'}
            </Button>
            <Button variant="ghost" onClick={() => setToggling(null)}>
              انصراف
            </Button>
          </>
        }
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        icon="trash"
        tone="neg"
        title={`نقش «${removing?.name}» حذف شود؟`}
        description="این نقش به هیچ کاربری داده نشده است و حذف آن قابل بازگشت نیست."
        actions={
          <>
            <Button
              variant="danger"
              loading={deleteRole.isPending}
              onClick={() =>
                removing &&
                deleteRole.mutate(removing.id, {
                  onSuccess: () => {
                    toast({ message: 'نقش حذف شد', icon: 'trash' });
                    setRemoving(null);
                  },
                  onError: (err) => {
                    toastError(errorMessage(err));
                    setRemoving(null);
                  },
                })
              }
            >
              حذف نقش
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              انصراف
            </Button>
          </>
        }
      />
    </Page>
  );
}
