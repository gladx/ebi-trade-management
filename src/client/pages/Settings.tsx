import { useState } from 'react';

import { allCurrencies, BASE_CURRENCY, currencyInfo, currencyLabel } from '../../shared/currencies';
import type { Calendar, DigitStyle, ThemePref } from '../../shared/format';
import {
  DEFAULT_STATEMENT_SETTINGS,
  STATEMENT_NOTE_KEYS,
  STATEMENT_NOTE_LABELS,
  STATEMENT_NOTE_MAX,
  STATEMENT_STYLE_LABELS,
  STATEMENT_STYLES,
  type StatementStyle,
} from '../../shared/statement-settings';
import { normalizeSearch } from '../../shared/text';
import { Page } from '../app/Shell';
import { PhotoPicker, photoUrl } from '../components/PhotoPicker';
import { CurrencyFlag } from '../components/pickers';
import { Panel } from '../components/table';
import { errorMessage } from '../lib/api';
import { apiFieldErrors } from '../lib/forms';
import { useAuthedMe, useCan } from '../lib/me';
import {
  useChangePassword,
  useSetPhoto,
  useUpdateOrg,
  useUpdateProfile,
  useUpdateSettings,
  useUpdateStatementSettings,
} from '../lib/queries';
import { Button } from '../ui/Button';
import { Field, inputBoxClass, Segmented, Textarea, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';
import { Popover } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';

function Profile() {
  const me = useAuthedMe();
  const save = useUpdateProfile();
  const [name, setName] = useState(me.name);
  const setPhoto = useSetPhoto('user');
  return (
    <Panel title="حساب کاربری">
      {/* One's own picture is saved as soon as it is chosen. */}
      <PhotoPicker
        name={me.name}
        id={me.id}
        current={photoUrl('user', me.id, me.photo)}
        change={null}
        disabled={setPhoto.isPending}
        onChange={(change) =>
          change &&
          setPhoto.mutate(
            { id: me.id, file: change === 'remove' ? null : change },
            {
              onSuccess: () => toast({ message: change === 'remove' ? 'عکس حذف شد' : 'عکس ذخیره شد' }),
              onError: (err) => toastError(errorMessage(err)),
            },
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نام نمایشی">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="نام کاربری" hint="نام کاربری را مدیر سیستم تغییر می‌دهد.">
          <TextInput value={me.username} dir="ltr" disabled readOnly />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button
          disabled={!name.trim() || name.trim() === me.name}
          loading={save.isPending}
          onClick={() =>
            save.mutate(
              { name },
              {
                onSuccess: () => toast({ message: 'نام ذخیره شد' }),
                onError: (err) => toastError(errorMessage(err)),
              },
            )
          }
        >
          ذخیرهٔ نام
        </Button>
        <span className="text-s text-muted">نقش شما: {me.role.name}</span>
      </div>
    </Panel>
  );
}

function Display() {
  const me = useAuthedMe();
  const save = useUpdateSettings();
  const set = (patch: Parameters<typeof save.mutate>[0]) =>
    save.mutate(patch, { onError: (err) => toastError(errorMessage(err)) });
  return (
    <Panel title="نمایش">
      <div className="grid gap-4 lg:grid-cols-3">
        <Field label="تقویم">
          <Segmented<Calendar>
            aria-label="تقویم"
            value={me.settings.calendar}
            onValueChange={(calendar) => set({ calendar })}
            options={[
              { value: 'jalali', label: 'شمسی' },
              { value: 'gregorian', label: 'میلادی' },
            ]}
          />
        </Field>
        <Field label="ارقام">
          <Segmented<DigitStyle>
            aria-label="ارقام"
            value={me.settings.digits}
            onValueChange={(digits) => set({ digits })}
            options={[
              { value: 'latin', label: '123' },
              { value: 'persian', label: '۱۲۳' },
            ]}
          />
        </Field>
        <Field label="پوسته">
          <Segmented<ThemePref>
            aria-label="پوسته"
            value={me.settings.theme}
            onValueChange={(theme) => set({ theme })}
            options={[
              { value: 'light', label: 'روشن', icon: 'sun' },
              { value: 'dark', label: 'تیره', icon: 'moon' },
              { value: 'system', label: 'سیستم' },
            ]}
          />
        </Field>
      </div>
      <p className="text-c text-muted">
        این تنظیمات فقط برای شماست. صورتحساب PDF هم با تقویم و ارقام کسی که آن را دانلود می‌کند ساخته می‌شود.
      </p>
    </Panel>
  );
}

function Password() {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit() {
    const found: Record<string, string> = {};
    if (!current) found.current = 'رمز عبور فعلی را وارد کنید.';
    if (next.length < 8) found.next = 'رمز عبور دست‌کم ۸ نویسه باشد.';
    else if (next !== again) found.again = 'تکرار رمز با رمز جدید یکی نیست.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    change.mutate(
      { current, next },
      {
        onSuccess: () => {
          toast({ message: 'رمز عبور تغییر کرد' });
          setCurrent('');
          setNext('');
          setAgain('');
        },
        onError: (err) => {
          const fields = apiFieldErrors(err);
          if (fields) setErrors(fields);
          else toastError(errorMessage(err));
        },
      },
    );
  }

  return (
    <Panel title="تغییر رمز عبور">
      <div className="grid gap-4 lg:grid-cols-3">
        <Field label="رمز عبور فعلی" error={errors.current}>
          <TextInput
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={current}
            invalid={!!errors.current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="رمز عبور جدید" error={errors.next} hint="دست‌کم ۸ نویسه">
          <TextInput
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={next}
            invalid={!!errors.next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field label="تکرار رمز جدید" error={errors.again}>
          <TextInput
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={again}
            invalid={!!errors.again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" loading={change.isPending} onClick={submit}>
          تغییر رمز
        </Button>
        <span className="text-s text-muted">با تغییر رمز، از دستگاه‌های دیگر خارج می‌شوید.</span>
      </div>
    </Panel>
  );
}

/** Picks one more ISO currency to activate. */
function AddCurrency({ active, onAdd }: { active: string[]; onAdd: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nq = normalizeSearch(q);
  const choices = allCurrencies()
    .filter((c) => c.code !== BASE_CURRENCY && !active.includes(c.code))
    .filter((c) => !nq || c.code.toLowerCase().includes(nq) || normalizeSearch(c.nameFa).includes(nq));
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ('');
      }}
      className="w-72"
      trigger={
        <Button variant="outline" size="sm" icon="plus">
          افزودن ارز
        </Button>
      }
    >
      <span className={inputBoxClass('default', 'mb-1.5 h-10 flex-none')}>
        <Icon name="search" size="s" className="text-muted" />
        <input
          // biome-ignore lint/a11y/noAutofocus: focus the filter when the picker opens
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="کد یا نام ارز"
          aria-label="جستجوی ارز"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] outline-none focus-visible:shadow-none focus-visible:outline-none"
        />
      </span>
      <div role="listbox" aria-label="ارزها" className="max-h-72 min-h-0 overflow-y-auto overscroll-contain">
        {choices.slice(0, 60).map((c) => (
          <button
            key={c.code}
            type="button"
            role="option"
            aria-selected={false}
            className="flex h-[42px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start text-[14px] font-medium hover:bg-surface-2"
            onClick={() => {
              onAdd(c.code);
              setOpen(false);
            }}
          >
            <CurrencyFlag code={c.code} />
            <b className="w-12 flex-none text-start">{c.code}</b>
            <span className="truncate text-muted">{c.nameFa}</span>
          </button>
        ))}
        {choices.length === 0 && <p className="px-3 py-2 text-s text-muted">نتیجه‌ای پیدا نشد</p>}
      </div>
    </Popover>
  );
}

function Organisation() {
  const me = useAuthedMe();
  const can = useCan();
  const save = useUpdateOrg();
  const editable = can('settings', 'edit');
  const [orgName, setOrgName] = useState(me.org.orgName);
  const [currencies, setCurrencies] = useState(me.org.currencies);
  const dirty = orgName.trim() !== me.org.orgName || currencies.join() !== me.org.currencies.join();

  return (
    <Panel title="تنظیمات سازمان">
      <Field label="نام سازمان">
        <TextInput value={orgName} disabled={!editable} onChange={(e) => setOrgName(e.target.value)} />
      </Field>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold">ارزهای فعال حواله</span>
          {editable && (
            <AddCurrency active={currencies} onAdd={(code) => setCurrencies((list) => [...list, code])} />
          )}
        </div>
        <ul className="flex flex-wrap gap-2">
          {currencies.map((code) => (
            <li
              key={code}
              className="inline-flex h-10 items-center gap-2 rounded-[11px] border border-line bg-surface-2 ps-3 pe-1.5"
            >
              <CurrencyFlag code={code} />
              <b>{currencyLabel(code)}</b>
              <span className="text-s text-muted">{currencyInfo(code)?.nameFa}</span>
              {editable && currencies.length > 1 ? (
                <button
                  type="button"
                  aria-label={`برداشتن ${code}`}
                  className="grid size-7 place-items-center rounded-[8px] text-muted hover:text-neg"
                  onClick={() => setCurrencies((list) => list.filter((c) => c !== code))}
                >
                  <Icon name="x" size="s" />
                </button>
              ) : (
                <span className="w-1.5" />
              )}
            </li>
          ))}
        </ul>
        <p className="text-c text-muted">
          تومان همیشه هست. اولین ارز، پیش‌فرض فرم‌هاست. برداشتن یک ارز رکوردهای قبلی آن را تغییر نمی‌دهد.
        </p>
      </div>
      {editable && (
        <div>
          <Button
            disabled={!dirty || !orgName.trim()}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { orgName, currencies },
                {
                  onSuccess: () => toast({ message: 'تنظیمات سازمان ذخیره شد' }),
                  onError: (err) => toastError(errorMessage(err)),
                },
              )
            }
          >
            ذخیرهٔ تنظیمات سازمان
          </Button>
        </div>
      )}
    </Panel>
  );
}

/**
 * «صورتحساب»: the look of issued statements («مدیر سیستم» only) and the note under each of their tables
 * (anyone who may edit the organisation's settings). An empty note is left out of the statement.
 */
function StatementSettingsPanel() {
  const me = useAuthedMe();
  const can = useCan();
  const save = useUpdateStatementSettings();
  const current = me.org.statement;
  const [style, setStyle] = useState<StatementStyle>(current.style);
  const [notes, setNotes] = useState(current.notes);
  const editable = can('settings', 'edit');
  const styleEditable = editable && me.role.system;
  const dirty = style !== current.style || STATEMENT_NOTE_KEYS.some((k) => notes[k] !== current.notes[k]);

  return (
    <Panel title="صورتحساب">
      <Field label="سبک PDF">
        <Segmented<StatementStyle>
          aria-label="سبک صورتحساب"
          value={style}
          onValueChange={(v) => styleEditable && setStyle(v)}
          options={STATEMENT_STYLES.map((v) => ({ value: v, label: STATEMENT_STYLE_LABELS[v] }))}
          className={styleEditable ? undefined : 'pointer-events-none opacity-60'}
        />
      </Field>
      <div className="flex flex-col gap-3">
        <span className="text-[13px] font-semibold">توضیح زیر جدول‌ها</span>
        {STATEMENT_NOTE_KEYS.map((k) => (
          <Field key={k} label={STATEMENT_NOTE_LABELS[k]} optional>
            <Textarea
              value={notes[k]}
              disabled={!editable}
              maxLength={STATEMENT_NOTE_MAX}
              rows={2}
              onChange={(e) => setNotes((n) => ({ ...n, [k]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={!dirty}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { ...(style === current.style ? {} : { style }), notes },
                {
                  onSuccess: () => toast({ message: 'تنظیمات صورتحساب ذخیره شد' }),
                  onError: (err) => toastError(errorMessage(err)),
                },
              )
            }
          >
            ذخیرهٔ تنظیمات صورتحساب
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setNotes(DEFAULT_STATEMENT_SETTINGS.notes);
              if (styleEditable) setStyle(DEFAULT_STATEMENT_SETTINGS.style);
            }}
          >
            بازگشت به پیش‌فرض
          </Button>
        </div>
      )}
    </Panel>
  );
}

export function SettingsPage() {
  const can = useCan();
  return (
    <Page title="تنظیمات" narrow>
      <Profile />
      <Display />
      <Password />
      {can('settings') && <Organisation />}
      {can('settings') && <StatementSettingsPanel />}
    </Page>
  );
}
