import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react';
import type { ZodType } from 'zod';

import type {
  AttachmentEntity,
  Customer,
  Deposit,
  Exchanger,
  Havaleh,
  Invoice,
  Payout,
  Supplier,
} from '../../shared/api-types';
import { type FixedSide, havalehCounterpart, type HavalehStatus } from '../../shared/balance';
import { BASE_CURRENCY, currencyLabel, currencyName } from '../../shared/currencies';
import { applyDigits, formatMoney, todayISO } from '../../shared/format';
import { isPastEditWindow, type Section } from '../../shared/permissions';
import {
  customerInput,
  depositInput,
  exchangerInput,
  havalehInput,
  invoiceInput,
  payoutInput,
  supplierInput,
} from '../../shared/schemas';
import { errorMessage } from '../lib/api';
import { apiFieldErrors, zodErrors } from '../lib/forms';
import { useAuthedMe, useCan } from '../lib/me';
import {
  type RecordKind,
  useInvoiceOptions,
  useLookup,
  useNextInvoiceNumber,
  useSaveCustomer,
  useSaveExchanger,
  useSaveRecord,
  useSaveSupplier,
  useUploadAttachments,
} from '../lib/queries';
import { useSettings } from '../lib/settings';
import { Button } from '../ui/Button';
import { Banner } from '../ui/display';
import { Field, Segmented, Textarea, TextInput } from '../ui/form';
import { Icon } from '../ui/Icon';
import { Dialog } from '../ui/overlay';
import { toast, toastError } from '../ui/toast';
import { Attachments, type PendingFile, PendingFiles } from './Attachments';
import { Comments } from './Comments';
import { type PhotoChange, PhotoPicker, photoUrl, useApplyPhoto } from './PhotoPicker';
import { AmountInput, CurrencyPicker, DatePicker, type Option, OptionPicker, useAmountText } from './pickers';

type Errors = Record<string, string>;

/** Field errors of a form: from the shared Zod schema before sending, from the server after. */
function useErrors() {
  const [errors, setErrors] = useState<Errors>({});
  const [general, setGeneral] = useState<string | null>(null);
  return {
    errors,
    general,
    clear: () => {
      setErrors({});
      setGeneral(null);
    },
    /** Validates `input`; false (and the errors shown) when it does not pass. */
    check: (schema: ZodType, input: unknown) => {
      const parsed = schema.safeParse(input);
      setGeneral(null);
      setErrors(parsed.success ? {} : zodErrors(parsed.error));
      return parsed.success;
    },
    fail: (err: unknown) => {
      const fields = apiFieldErrors(err);
      setErrors(fields ?? {});
      setGeneral(fields ? null : errorMessage(err));
    },
  };
}

function FormDialog({
  title,
  onClose,
  onSubmit,
  saving,
  submitLabel,
  extraAction,
  general,
  locked,
  receipts,
  receiptsFirst,
  comments,
  children,
  width,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
  submitLabel: string;
  extraAction?: ReactNode;
  general: string | null;
  /** Why the record can only be looked at; the fields are then disabled and nothing is saved. */
  locked?: string | null;
  /** The record's receipts: under the fields, and still openable when the form is locked. */
  receipts?: ReactNode;
  /** The record has receipts: show them first, as a gallery above the fields. */
  receiptsFirst?: boolean;
  /** The record's comments, last; open to everyone who sees the record, even when it is locked. */
  comments?: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  const formId = useId();
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={locked ? title.replace(/^ویرایش /, 'مشاهدهٔ ') : title}
      width={width}
      footer={
        <>
          {!locked && (
            <Button type="submit" form={formId} loading={saving}>
              {submitLabel}
            </Button>
          )}
          {!locked && extraAction}
          <Button variant="ghost" onClick={onClose}>
            {locked ? 'بستن' : 'انصراف'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!locked) onSubmit();
        }}
      >
        {general && <Banner tone="neg">{general}</Banner>}
        {locked && (
          <Banner tone="warn" icon="lock" center>
            {locked}
          </Banner>
        )}
        {receiptsFirst && receipts}
        <fieldset disabled={!!locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          {children}
        </fieldset>
        {!receiptsFirst && receipts}
        {comments}
      </form>
    </Dialog>
  );
}

/** Why a money record's form is read-only for the signed-in user, or null when they may save it. */
function useLock(section: Section, record: { createdAt: string } | null | undefined): string | null {
  const can = useCan();
  const { role } = useAuthedMe();
  if (!can(section, 'edit')) return 'نقش شما فقط اجازهٔ مشاهدهٔ این بخش را دارد.';
  if (record && isPastEditWindow(record.createdAt, role.editWindowDays)) {
    return `مهلت ${role.editWindowDays} روزهٔ نقش «${role.name}» برای تغییر این رکورد گذشته است.`;
  }
  return null;
}

/** The customer of a record being edited, or fixed by the page it was opened from: shown, not picked. */
function CustomerLine({ id }: { id: number | null }) {
  const lookup = useLookup();
  const s = useSettings();
  const c = lookup.data?.customers.find((x) => x.id === id);
  return (
    <div className="flex items-center gap-2 rounded-[12px] bg-surface-2 px-3.5 py-2.5 text-[14px]">
      <Icon name="user" size="s" className="text-muted" />
      <span className="text-muted">مشتری:</span>
      <b className="min-w-0 truncate">{c?.name ?? '…'}</b>
      {c && <span className="ms-auto flex-none text-c text-muted">کد {applyDigits(c.code, s)}</span>}
    </div>
  );
}

const twoCols = 'grid grid-cols-1 gap-4 sm:grid-cols-2';

/** Customers for a picker: disabled ones only stay when they are the record's own. */
function useCustomerOptions(): Option[] {
  const lookup = useLookup();
  return (lookup.data?.customers ?? []).map((c) => ({
    id: c.id,
    label: c.name,
    hint: `کد ${c.code}`,
    keywords: c.code,
    disabled: c.disabled,
  }));
}

function useSupplierOptions(): Option[] {
  const lookup = useLookup();
  return (lookup.data?.suppliers ?? []).map((s) => ({ id: s.id, label: s.name, disabled: s.disabled }));
}

function useExchangerOptions(): Option[] {
  const lookup = useLookup();
  return (lookup.data?.exchangers ?? []).map((e) => ({ id: e.id, label: e.name, disabled: e.disabled }));
}

/** The optional «صراف» of a deposit or havaleh. */
function ExchangerField({
  value,
  onChange,
  error,
}: {
  value: number | null;
  onChange: (id: number | null) => void;
  error?: string;
}) {
  const exchangers = useExchangerOptions();
  return (
    <Field label="صراف" optional error={error}>
      <OptionPicker
        options={exchangers}
        value={value}
        onChange={onChange}
        invalid={!!error}
        placeholder="بدون صراف"
        clearable="بدون صراف"
        searchPlaceholder="نام صراف"
        icon="wallet"
      />
    </Field>
  );
}

/**
 * An optional seller or receiver: picked from the list, or typed on the spot, or left empty. Picking clears
 * the typed text and typing clears the pick, so a record holds one of them.
 */
function PartyField({
  label,
  options,
  supplierId,
  text,
  onChange,
  disabled,
  error,
}: {
  label: string;
  options: Option[];
  supplierId: number | null;
  text: string;
  onChange: (next: { supplierId: number | null; text: string }) => void;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <Field label={label} optional error={error}>
      <div className="flex flex-col gap-2">
        <OptionPicker
          options={options}
          value={supplierId}
          onChange={(id) => onChange({ supplierId: id, text: '' })}
          disabled={disabled}
          invalid={!!error}
          placeholder="انتخاب از فهرست…"
          clearable="بدون انتخاب"
          searchPlaceholder="نام فروشنده"
          icon="bank"
        />
        {!supplierId && (
          <TextInput
            value={text}
            disabled={disabled}
            placeholder="یا نام را همین‌جا بنویسید"
            aria-label={`${label} (متن آزاد)`}
            autoComplete="off"
            onChange={(e) => onChange({ supplierId: null, text: e.target.value })}
          />
        )}
      </div>
    </Field>
  );
}

/** Receipts of the record being edited, or the files chosen for a new one. */
function Receipts({
  entity,
  recordId,
  canEdit,
  files,
  onFiles,
}: {
  entity: AttachmentEntity;
  recordId: number | undefined;
  canEdit: boolean;
  files: PendingFile[];
  onFiles: (files: PendingFile[]) => void;
}) {
  return recordId ? (
    <Attachments entity={entity} entityId={recordId} canEdit={canEdit} />
  ) : (
    <PendingFiles files={files} onChange={onFiles} />
  );
}

/** Saves a money record, then uploads the receipts chosen for a new one. */
function useSaveWithReceipts<K extends RecordKind>(kind: K, entity: AttachmentEntity) {
  const save = useSaveRecord(kind);
  const upload = useUploadAttachments(entity);
  return {
    saving: save.isPending || upload.isPending,
    run: async (
      {
        id,
        input,
        files,
      }: { id?: number; input: Parameters<typeof save.mutateAsync>[0]['input']; files: PendingFile[] },
      done: () => void,
      fail: (err: unknown) => void,
    ) => {
      let saved: { id: number };
      try {
        saved = await save.mutateAsync({ id, input });
      } catch (err) {
        fail(err);
        return;
      }
      if (files.length > 0) {
        try {
          await upload.mutateAsync({ entityId: saved.id, files });
        } catch (err) {
          // The record is saved; only its receipts are missing.
          toastError(`ثبت شد، اما پیوست رسید انجام نشد: ${errorMessage(err)}`);
          done();
          return;
        }
      }
      toast({ message: id ? 'تغییرات ذخیره شد' : 'ثبت شد' });
      done();
    },
  };
}

/* ---------------------------------------------------------------- customer, supplier */

export function CustomerForm({ record, onClose }: { record?: Customer | null; onClose: () => void }) {
  const save = useSaveCustomer();
  const f = useErrors();
  const [code, setCode] = useState(record?.code ?? '');
  const [name, setName] = useState(record?.name ?? '');
  const [phone, setPhone] = useState(record?.phone ?? '');
  const [note, setNote] = useState(record?.note ?? '');
  const [photo, setPhoto] = useState<PhotoChange>(null);
  const pic = useApplyPhoto('customer');

  function submit() {
    const input = { code, name, phone, note };
    if (!f.check(customerInput, input)) return;
    save.mutate(
      { id: record?.id, input },
      {
        onSuccess: async (res) => {
          await pic.apply(res.customer.id, photo);
          toast({ message: record ? 'مشتری ویرایش شد' : 'مشتری ثبت شد' });
          onClose();
        },
        onError: f.fail,
      },
    );
  }

  return (
    <FormDialog
      title={record ? 'ویرایش مشتری' : 'مشتری جدید'}
      onClose={onClose}
      onSubmit={submit}
      saving={save.isPending || pic.pending}
      submitLabel={record ? 'ذخیره' : 'ثبت مشتری'}
      general={f.general}
      width={560}
    >
      <PhotoPicker
        name={name}
        id={record?.id}
        current={record ? photoUrl('customer', record.id, record.photo) : undefined}
        change={photo}
        onChange={setPhoto}
      />
      <div className={twoCols}>
        <Field label="نام مشتری" required error={f.errors.name}>
          <TextInput
            value={name}
            invalid={!!f.errors.name}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
          />
        </Field>
        <Field label="کد مشتری" required error={f.errors.code}>
          <TextInput
            value={code}
            dir="ltr"
            invalid={!!f.errors.code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
      </div>
      <Field label="تلفن" optional error={f.errors.phone}>
        <TextInput
          value={phone}
          dir="ltr"
          inputMode="tel"
          invalid={!!f.errors.phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>
      <Field label="توضیحات" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

export function SupplierForm({ record, onClose }: { record?: Supplier | null; onClose: () => void }) {
  const save = useSaveSupplier();
  const f = useErrors();
  const [name, setName] = useState(record?.name ?? '');
  const [note, setNote] = useState(record?.note ?? '');
  const [photo, setPhoto] = useState<PhotoChange>(null);
  const pic = useApplyPhoto('supplier');

  function submit() {
    const input = { name, note };
    if (!f.check(supplierInput, input)) return;
    save.mutate(
      { id: record?.id, input },
      {
        onSuccess: async (res) => {
          await pic.apply(res.supplier.id, photo);
          toast({ message: record ? 'فروشنده ویرایش شد' : 'فروشنده ثبت شد' });
          onClose();
        },
        onError: f.fail,
      },
    );
  }

  return (
    <FormDialog
      title={record ? 'ویرایش فروشنده' : 'فروشندهٔ جدید'}
      onClose={onClose}
      onSubmit={submit}
      saving={save.isPending || pic.pending}
      submitLabel={record ? 'ذخیره' : 'ثبت فروشنده'}
      general={f.general}
      width={520}
    >
      <PhotoPicker
        name={name}
        id={record?.id}
        current={record ? photoUrl('supplier', record.id, record.photo) : undefined}
        change={photo}
        onChange={setPhoto}
      />
      <Field label="نام فروشنده یا دریافت‌کننده" required error={f.errors.name}>
        <TextInput value={name} invalid={!!f.errors.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="توضیحات" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

export function ExchangerForm({ record, onClose }: { record?: Exchanger | null; onClose: () => void }) {
  const save = useSaveExchanger();
  const f = useErrors();
  const [name, setName] = useState(record?.name ?? '');
  const [note, setNote] = useState(record?.note ?? '');

  function submit() {
    const input = { name, note };
    if (!f.check(exchangerInput, input)) return;
    save.mutate(
      { id: record?.id, input },
      {
        onSuccess: () => {
          toast({ message: record ? 'صراف ویرایش شد' : 'صراف ثبت شد' });
          onClose();
        },
        onError: f.fail,
      },
    );
  }

  return (
    <FormDialog
      title={record ? 'ویرایش صراف' : 'صراف جدید'}
      onClose={onClose}
      onSubmit={submit}
      saving={save.isPending}
      submitLabel={record ? 'ذخیره' : 'ثبت صراف'}
      general={f.general}
      width={520}
    >
      <Field label="نام صراف" required error={f.errors.name}>
        <TextInput value={name} invalid={!!f.errors.name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="توضیحات" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- deposit */

export function DepositForm({
  record,
  customerId,
  onClose,
}: {
  record?: Deposit | null;
  /** Opened from a customer's page: the customer is set and fixed. */
  customerId?: number;
  onClose: () => void;
}) {
  const locked = useLock('deposits', record);
  const f = useErrors();
  const amounts = useAmountText();
  const customers = useCustomerOptions();
  const saver = useSaveWithReceipts('deposits', 'deposit');
  const [customer, setCustomer] = useState<number | null>(record?.customerId ?? customerId ?? null);
  const [occurredOn, setOccurredOn] = useState(record?.occurredOn ?? todayISO());
  const [currency, setCurrency] = useState(record?.currency ?? BASE_CURRENCY);
  const [amount, setAmount] = useState(
    amounts.toText(record?.amountMinor, record?.currency ?? BASE_CURRENCY),
  );
  const [trackingCode, setTrackingCode] = useState(record?.trackingCode ?? '');
  const [exchanger, setExchanger] = useState<number | null>(record?.exchangerId ?? null);
  const [note, setNote] = useState(record?.note ?? '');
  const [files, setFiles] = useState<PendingFile[]>([]);

  function submit(next: boolean) {
    const input = {
      customerId: customer as number,
      occurredOn,
      currency,
      amountMinor: amounts.toMinor(amount, currency) as number,
      trackingCode,
      exchangerId: exchanger,
      note,
    };
    if (!f.check(depositInput, input)) return;
    saver.run(
      { id: record?.id, input, files },
      () => {
        if (!next) return onClose();
        // «ثبت و بعدی»: the same customer and day, ready for the next slip.
        setAmount('');
        setTrackingCode('');
        setNote('');
        setFiles([]);
        f.clear();
      },
      f.fail,
    );
  }

  return (
    <FormDialog
      title={record ? 'ویرایش واریزی' : 'ثبت واریزی'}
      onClose={onClose}
      onSubmit={() => submit(false)}
      saving={saver.saving}
      submitLabel={record ? 'ذخیره' : 'ثبت واریزی'}
      extraAction={
        !record && (
          <Button variant="tonal" loading={saver.saving} onClick={() => submit(true)}>
            ثبت و بعدی
          </Button>
        )
      }
      general={f.general}
      locked={locked}
      receiptsFirst={!!record?.attachmentCount}
      comments={record ? <Comments entity="deposit" entityId={record.id} /> : null}
      receipts={
        <Receipts entity="deposit" recordId={record?.id} canEdit={!locked} files={files} onFiles={setFiles} />
      }
    >
      {record || customerId ? (
        <CustomerLine id={customer} />
      ) : (
        <Field label="مشتری" required error={f.errors.customerId}>
          <OptionPicker
            options={customers}
            value={customer}
            onChange={setCustomer}
            disabled={!!customerId && !record}
            invalid={!!f.errors.customerId}
            placeholder="انتخاب مشتری…"
            searchPlaceholder="نام یا کد مشتری"
            icon="user"
          />
        </Field>
      )}
      <div className={twoCols}>
        <Field label="تاریخ واریز" required error={f.errors.occurredOn}>
          <DatePicker value={occurredOn} onChange={(v) => v && setOccurredOn(v)} />
        </Field>
        <Field label="ارز">
          <CurrencyPicker
            toman
            value={currency}
            onChange={(c) => {
              if (!c) return;
              setCurrency(c);
              setAmount('');
            }}
          />
        </Field>
      </div>
      <div className={twoCols}>
        <Field label="مبلغ" required error={f.errors.amountMinor}>
          <AmountInput
            value={amount}
            onChange={setAmount}
            currency={currency}
            invalid={!!f.errors.amountMinor}
          />
        </Field>
        <Field label="کد پیگیری" optional error={f.errors.trackingCode}>
          <TextInput
            value={trackingCode}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => setTrackingCode(e.target.value)}
          />
        </Field>
      </div>
      <ExchangerField value={exchanger} onChange={setExchanger} error={f.errors.exchangerId} />
      <Field label="یادداشت" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- havaleh */

export function HavalehForm({
  record,
  customerId,
  onClose,
}: {
  record?: Havaleh | null;
  customerId?: number;
  onClose: () => void;
}) {
  const locked = useLock('havalehs', record);
  const { org } = useAuthedMe();
  const s = useSettings();
  const f = useErrors();
  const amounts = useAmountText();
  const customers = useCustomerOptions();
  const saver = useSaveWithReceipts('havalehs', 'havaleh');
  const [customer, setCustomer] = useState<number | null>(record?.customerId ?? customerId ?? null);
  const [occurredOn, setOccurredOn] = useState(record?.occurredOn ?? todayISO());
  const [currency, setCurrency] = useState(record?.currency ?? org.currencies[0] ?? 'CNY');
  const [status, setStatus] = useState<HavalehStatus>(record?.status ?? 'closed');
  const [fixedSide, setFixedSide] = useState<FixedSide>(record?.fixedSide ?? 'foreign');
  const [amount, setAmount] = useState(amounts.toText(record?.amountMinor, record?.currency ?? currency));
  const [rate, setRate] = useState(amounts.toText(record?.rateRials, BASE_CURRENCY));
  const [base, setBase] = useState(amounts.toText(record?.baseAmountMinor, BASE_CURRENCY));
  const [exchanger, setExchanger] = useState<number | null>(record?.exchangerId ?? null);
  const [note, setNote] = useState(record?.note ?? '');
  const [files, setFiles] = useState<PendingFile[]>([]);
  /** The derived side was typed over: stop recomputing it. An existing record keeps what was saved. */
  const [manual, setManual] = useState(!!record);

  const amountMinor = amounts.toMinor(amount, currency);
  const rateRials = amounts.toMinor(rate, BASE_CURRENCY);
  const baseMinor = amounts.toMinor(base, BASE_CURRENCY);
  const typedMinor = fixedSide === 'foreign' ? amountMinor : baseMinor;
  const suggested =
    typedMinor && rateRials ? havalehCounterpart(fixedSide, typedMinor, rateRials, currency) : null;
  const derivedMinor = fixedSide === 'foreign' ? baseMinor : amountMinor;
  const derivedCurrency = fixedSide === 'foreign' ? BASE_CURRENCY : currency;
  const differs = manual && suggested !== null && derivedMinor !== null && derivedMinor !== suggested;

  /** Refill the derived side from the typed one and the rate. */
  function derive(next: { side?: FixedSide; typed?: string; rate?: string; currency?: string }) {
    const side = next.side ?? fixedSide;
    const cur = next.currency ?? currency;
    const typedText = next.typed ?? (side === 'foreign' ? amount : base);
    const typed = amounts.toMinor(typedText, side === 'foreign' ? cur : BASE_CURRENCY);
    const r = amounts.toMinor(next.rate ?? rate, BASE_CURRENCY);
    const value = typed && r ? havalehCounterpart(side, typed, r, cur) : null;
    const text = amounts.toText(value, side === 'foreign' ? BASE_CURRENCY : cur);
    if (side === 'foreign') setBase(text);
    else setAmount(text);
  }

  const setTyped = (text: string) => {
    if (fixedSide === 'foreign') setAmount(text);
    else setBase(text);
    if (!manual) derive({ typed: text });
  };
  const setDerived = (text: string) => {
    if (fixedSide === 'foreign') setBase(text);
    else setAmount(text);
    setManual(true);
  };

  function submit() {
    const input = {
      customerId: customer as number,
      occurredOn,
      currency,
      status,
      fixedSide,
      amountMinor: amountMinor ?? 0,
      rateRials: rateRials || null,
      baseAmountMinor: baseMinor ?? 0,
      exchangerId: exchanger,
      note,
    };
    if (!f.check(havalehInput, input)) return;
    saver.run({ id: record?.id, input, files }, onClose, f.fail);
  }

  const foreignField = (
    <Field
      key="foreign"
      label={`مبلغ ${currencyName(currency)}`}
      required={status === 'closed' || fixedSide === 'foreign'}
      error={f.errors.amountMinor}
    >
      <AmountInput
        value={amount}
        onChange={fixedSide === 'foreign' ? setTyped : setDerived}
        currency={currency}
        invalid={!!f.errors.amountMinor}
      />
    </Field>
  );
  const tomanField = (
    <Field
      key="toman"
      label="معادل تومان"
      required={status === 'closed' || fixedSide === 'toman'}
      error={f.errors.baseAmountMinor}
    >
      <AmountInput
        value={base}
        onChange={fixedSide === 'toman' ? setTyped : setDerived}
        currency={BASE_CURRENCY}
        invalid={!!f.errors.baseAmountMinor}
        suffix="تومان"
      />
    </Field>
  );
  const rateField = (
    <Field
      key="rate"
      label={`نرخ هر ${currencyName(currency)}`}
      required={status === 'closed'}
      error={f.errors.rateRials}
    >
      <AmountInput
        value={rate}
        onChange={(text) => {
          setRate(text);
          if (!manual) derive({ rate: text });
        }}
        currency={BASE_CURRENCY}
        invalid={!!f.errors.rateRials}
        suffix="تومان"
      />
    </Field>
  );

  return (
    <FormDialog
      title={record ? `ویرایش حوالهٔ ${record.seq}` : 'ثبت حواله'}
      onClose={onClose}
      onSubmit={submit}
      saving={saver.saving}
      submitLabel={record ? 'ذخیره' : status === 'closed' ? 'ثبت و بستن حواله' : 'ثبت حوالهٔ باز'}
      general={f.general}
      locked={locked}
      receiptsFirst={!!record?.attachmentCount}
      comments={record ? <Comments entity="havaleh" entityId={record.id} /> : null}
      receipts={
        <Receipts entity="havaleh" recordId={record?.id} canEdit={!locked} files={files} onFiles={setFiles} />
      }
    >
      {record || customerId ? (
        <CustomerLine id={customer} />
      ) : (
        <Field label="مشتری" required error={f.errors.customerId}>
          <OptionPicker
            options={customers}
            value={customer}
            onChange={setCustomer}
            disabled={!!customerId && !record}
            invalid={!!f.errors.customerId}
            placeholder="انتخاب مشتری…"
            searchPlaceholder="نام یا کد مشتری"
            icon="user"
          />
        </Field>
      )}
      <div className={twoCols}>
        <Field
          label={status === 'closed' ? 'تاریخ بسته‌شدن' : 'تاریخ ثبت'}
          required
          error={f.errors.occurredOn}
        >
          <DatePicker value={occurredOn} onChange={(v) => v && setOccurredOn(v)} />
        </Field>
        <Field label="ارز حواله" required error={f.errors.currency}>
          <CurrencyPicker
            value={currency}
            invalid={!!f.errors.currency}
            onChange={(c) => {
              if (!c) return;
              setCurrency(c);
              setAmount('');
              if (fixedSide === 'toman' && !manual) derive({ currency: c });
            }}
          />
        </Field>
      </div>
      <Field label="وضعیت">
        <Segmented
          aria-label="وضعیت حواله"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: 'closed', label: 'بسته شد', icon: 'checkCircle' },
            { value: 'open', label: 'باز (نرخ هنوز بسته نشده)', icon: 'clock' },
          ]}
        />
      </Field>
      <Field label="کدام مبلغ ثابت است؟">
        <Segmented
          aria-label="مبلغ ثابت"
          value={fixedSide}
          onValueChange={(side) => {
            setFixedSide(side);
            setManual(false);
            derive({ side });
          }}
          options={[
            { value: 'foreign', label: `مبلغ ${currencyName(currency)}` },
            { value: 'toman', label: 'مبلغ تومانی' },
          ]}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {fixedSide === 'foreign'
          ? [foreignField, rateField, tomanField]
          : [tomanField, rateField, foreignField]}
      </div>
      {differs && suggested !== null && (
        <Banner
          tone="warn"
          center
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setManual(false);
                derive({});
              }}
            >
              محاسبهٔ دوباره
            </Button>
          }
        >
          با این نرخ {formatMoney(suggested, derivedCurrency, s, 'none')} می‌شود.
        </Banner>
      )}
      <ExchangerField value={exchanger} onChange={setExchanger} error={f.errors.exchangerId} />
      <Field label="یادداشت" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- invoice */

export function InvoiceForm({
  record,
  customerId,
  onClose,
}: {
  record?: Invoice | null;
  customerId?: number;
  onClose: () => void;
}) {
  const locked = useLock('invoices', record);
  const { org } = useAuthedMe();
  const f = useErrors();
  const amounts = useAmountText();
  const customers = useCustomerOptions();
  const suppliers = useSupplierOptions();
  const saver = useSaveWithReceipts('invoices', 'invoice');
  const [customer, setCustomer] = useState<number | null>(record?.customerId ?? customerId ?? null);
  const [supplier, setSupplier] = useState<number | null>(record?.supplierId ?? null);
  const [supplierText, setSupplierText] = useState(record?.supplierText ?? '');
  const [number, setNumber] = useState(record?.number ?? '');
  // A new invoice starts with the number after the last one; whatever is typed stays.
  const suggested = useNextInvoiceNumber(!record).data;
  const [numberTouched, setNumberTouched] = useState(false);
  useEffect(() => {
    if (!record && !numberTouched && suggested) setNumber(suggested);
  }, [record, numberTouched, suggested]);
  const [issuedOn, setIssuedOn] = useState(record?.issuedOn ?? todayISO());
  const [currency, setCurrency] = useState(record?.currency ?? org.currencies[0] ?? 'CNY');
  const [amount, setAmount] = useState(amounts.toText(record?.amountMinor, record?.currency ?? currency));
  const [note, setNote] = useState(record?.note ?? '');
  const [files, setFiles] = useState<PendingFile[]>([]);
  /** Payouts point at it: its customer, supplier and currency stay. */
  const bound = !!record && record.paidMinor > 0;

  function submit() {
    const input = {
      customerId: customer as number,
      supplierId: supplier,
      supplierText,
      number,
      issuedOn,
      currency,
      amountMinor: amounts.toMinor(amount, currency) as number,
      note,
    };
    if (!f.check(invoiceInput, input)) return;
    saver.run({ id: record?.id, input, files }, onClose, f.fail);
  }

  return (
    <FormDialog
      title={record ? 'ویرایش فاکتور' : 'ثبت فاکتور'}
      onClose={onClose}
      onSubmit={submit}
      saving={saver.saving}
      submitLabel={record ? 'ذخیره' : 'ثبت فاکتور'}
      general={f.general}
      locked={locked}
      receiptsFirst={!!record?.attachmentCount}
      comments={record ? <Comments entity="invoice" entityId={record.id} /> : null}
      receipts={
        <Receipts entity="invoice" recordId={record?.id} canEdit={!locked} files={files} onFiles={setFiles} />
      }
    >
      {bound && (
        <Banner tone="pri">برای این فاکتور پرداخت ثبت شده است؛ مشتری، فروشنده و ارز آن ثابت می‌ماند.</Banner>
      )}
      <div className={twoCols}>
        {record || customerId ? (
          <CustomerLine id={customer} />
        ) : (
          <Field label="مشتری" required error={f.errors.customerId}>
            <OptionPicker
              options={customers}
              value={customer}
              onChange={setCustomer}
              disabled={bound || (!!customerId && !record)}
              invalid={!!f.errors.customerId}
              placeholder="انتخاب مشتری…"
              searchPlaceholder="نام یا کد مشتری"
              icon="user"
            />
          </Field>
        )}
        <PartyField
          label="فروشنده"
          options={suppliers}
          supplierId={supplier}
          text={supplierText}
          onChange={(v) => {
            setSupplier(v.supplierId);
            setSupplierText(v.text);
          }}
          disabled={bound}
          error={f.errors.supplierId ?? f.errors.supplierText}
        />
      </div>
      <div className={twoCols}>
        <Field label="شمارهٔ فاکتور" required error={f.errors.number}>
          <TextInput
            value={number}
            dir="ltr"
            autoComplete="off"
            invalid={!!f.errors.number}
            onChange={(e) => {
              setNumberTouched(true);
              setNumber(e.target.value);
            }}
          />
        </Field>
        <Field label="تاریخ فاکتور" required error={f.errors.issuedOn}>
          <DatePicker value={issuedOn} onChange={(v) => v && setIssuedOn(v)} />
        </Field>
      </div>
      <div className={twoCols}>
        <Field label="ارز" required error={f.errors.currency}>
          <CurrencyPicker
            value={currency}
            disabled={bound}
            invalid={!!f.errors.currency}
            onChange={(c) => {
              if (!c) return;
              setCurrency(c);
              setAmount('');
            }}
          />
        </Field>
        <Field label="مبلغ فاکتور" required error={f.errors.amountMinor}>
          <AmountInput
            value={amount}
            onChange={setAmount}
            currency={currency}
            invalid={!!f.errors.amountMinor}
          />
        </Field>
      </div>
      <Field label="شرح" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- payout */

export function PayoutForm({
  record,
  customerId,
  invoice,
  onClose,
}: {
  record?: Payout | null;
  customerId?: number;
  /** Opened from an invoice: its customer, supplier and currency are set, the amount is what is left. */
  invoice?: Invoice | null;
  onClose: () => void;
}) {
  const locked = useLock('payouts', record);
  const { org } = useAuthedMe();
  const s = useSettings();
  const f = useErrors();
  const amounts = useAmountText();
  const customers = useCustomerOptions();
  const suppliers = useSupplierOptions();
  const saver = useSaveWithReceipts('payouts', 'payout');
  const startCurrency = record?.currency ?? invoice?.currency ?? org.currencies[0] ?? 'CNY';
  const [customer, setCustomer] = useState<number | null>(
    record?.customerId ?? invoice?.customerId ?? customerId ?? null,
  );
  const [invoiceId, setInvoiceId] = useState<number | null>(record?.invoiceId ?? invoice?.id ?? null);
  const [supplier, setSupplier] = useState<number | null>(record?.supplierId ?? invoice?.supplierId ?? null);
  const [supplierText, setSupplierText] = useState(record?.supplierText ?? invoice?.supplierText ?? '');
  const [occurredOn, setOccurredOn] = useState(record?.occurredOn ?? todayISO());
  const [currency, setCurrency] = useState(startCurrency);
  const [amount, setAmount] = useState(
    amounts.toText(
      record?.amountMinor ?? (invoice ? Math.max(invoice.amountMinor - invoice.paidMinor, 0) : null),
      startCurrency,
    ),
  );
  const [reference, setReference] = useState(record?.reference ?? '');
  const [note, setNote] = useState(record?.note ?? '');
  const [files, setFiles] = useState<PendingFile[]>([]);

  const invoices = useInvoiceOptions(customer ?? undefined).data ?? [];
  const chosen = invoices.find((i) => i.id === invoiceId);
  const invoiceOptions: Option[] = invoices.map((i) => ({
    id: i.id,
    label: i.supplierName ? `${i.number} · ${i.supplierName}` : i.number,
    hint: `مانده ${formatMoney(Math.max(i.amountMinor - i.paidMinor, 0), i.currency, s, 'none')}`,
  }));

  function pickInvoice(id: number | null) {
    setInvoiceId(id);
    const inv = invoices.find((i) => i.id === id);
    if (!inv) return;
    setSupplier(inv.supplierId);
    setSupplierText(inv.supplierText ?? '');
    setCurrency(inv.currency);
    // What is left to pay, unless an amount is already typed in the same currency.
    if (!amount.trim() || inv.currency !== currency) {
      setAmount(amounts.toText(Math.max(inv.amountMinor - inv.paidMinor, 0), inv.currency));
    }
  }

  function submit() {
    const input = {
      customerId: customer as number,
      supplierId: supplier,
      supplierText,
      invoiceId,
      occurredOn,
      currency,
      amountMinor: amounts.toMinor(amount, currency) as number,
      reference,
      note,
    };
    if (!f.check(payoutInput, input)) return;
    saver.run({ id: record?.id, input, files }, onClose, f.fail);
  }

  return (
    <FormDialog
      title={record ? 'ویرایش پرداخت ارزی' : 'ثبت پرداخت ارزی'}
      onClose={onClose}
      onSubmit={submit}
      saving={saver.saving}
      submitLabel={record ? 'ذخیره' : 'ثبت پرداخت'}
      general={f.general}
      locked={locked}
      receiptsFirst={!!record?.attachmentCount}
      comments={record ? <Comments entity="payout" entityId={record.id} /> : null}
      receipts={
        <Receipts entity="payout" recordId={record?.id} canEdit={!locked} files={files} onFiles={setFiles} />
      }
    >
      {record || customerId || invoice ? (
        <CustomerLine id={customer} />
      ) : (
        <Field label="مشتری" required error={f.errors.customerId}>
          <OptionPicker
            options={customers}
            value={customer}
            onChange={(id) => {
              setCustomer(id);
              setInvoiceId(null);
            }}
            disabled={!record && (!!customerId || !!invoice)}
            invalid={!!f.errors.customerId}
            placeholder="انتخاب مشتری…"
            searchPlaceholder="نام یا کد مشتری"
            icon="user"
          />
        </Field>
      )}
      <Field
        label="فاکتور"
        optional
        error={f.errors.invoiceId}
        hint={
          customer
            ? invoices.length === 0
              ? 'برای این مشتری فاکتوری ثبت نشده است.'
              : 'با انتخاب فاکتور، فروشنده و ارز از آن گرفته می‌شود.'
            : 'ابتدا مشتری را انتخاب کنید.'
        }
      >
        <OptionPicker
          options={invoiceOptions}
          value={invoiceId}
          onChange={pickInvoice}
          disabled={!customer || invoices.length === 0}
          invalid={!!f.errors.invoiceId}
          placeholder="بدون فاکتور"
          clearable="بدون فاکتور"
          searchPlaceholder="شمارهٔ فاکتور یا فروشنده"
          icon="file"
        />
      </Field>
      <div className={twoCols}>
        <PartyField
          label="دریافت‌کننده"
          options={suppliers}
          supplierId={supplier}
          text={supplierText}
          onChange={(v) => {
            setSupplier(v.supplierId);
            setSupplierText(v.text);
          }}
          disabled={!!chosen}
          error={f.errors.supplierId ?? f.errors.supplierText}
        />
        <Field label="تاریخ پرداخت" required error={f.errors.occurredOn}>
          <DatePicker value={occurredOn} onChange={(v) => v && setOccurredOn(v)} />
        </Field>
      </div>
      <div className={twoCols}>
        <Field label="ارز" required error={f.errors.currency}>
          <CurrencyPicker
            value={currency}
            disabled={!!chosen}
            invalid={!!f.errors.currency}
            onChange={(c) => {
              if (!c) return;
              setCurrency(c);
              setAmount('');
            }}
          />
        </Field>
        <Field label={`مبلغ (${currencyLabel(currency)})`} required error={f.errors.amountMinor}>
          <AmountInput
            value={amount}
            onChange={setAmount}
            currency={currency}
            invalid={!!f.errors.amountMinor}
          />
        </Field>
      </div>
      <Field label="شمارهٔ پیگیری" optional error={f.errors.reference}>
        <TextInput
          value={reference}
          dir="ltr"
          autoComplete="off"
          onChange={(e) => setReference(e.target.value)}
        />
      </Field>
      <Field label="یادداشت" optional error={f.errors.note}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
