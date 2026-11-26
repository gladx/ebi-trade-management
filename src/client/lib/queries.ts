import {
  keepPreviousData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import type {
  ActivityItem,
  Attachment,
  AttachmentEntity,
  BalanceReport,
  Comment,
  Customer,
  Deposit,
  Exchanger,
  ExchangerStatementData,
  Havaleh,
  Invoice,
  InvoiceOption,
  IssuedStatement,
  ListResponse,
  Lookup,
  Me,
  NoteItem,
  OrgSettings,
  Payout,
  PhotoEntity,
  Role,
  StatementData,
  Supplier,
  UserItem,
} from '../../shared/api-types';
import type { CommentKind, CommentTarget, TaskStatus } from '../../shared/comments';
import type { UserSettings } from '../../shared/format';
import type {
  ActivityQuery,
  CustomerInput,
  CustomerPatch,
  DepositInput,
  ExchangerInput,
  ExchangerPatch,
  HavalehInput,
  InvoiceInput,
  ListQuery,
  OrgSettingsPatch,
  PayoutInput,
  RoleInput,
  StatementInput,
  StatementSettingsPatch,
  SupplierInput,
  SupplierPatch,
  UserInput,
  UserPatch,
} from '../../shared/schemas';
import { api, ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) => !(err instanceof ApiError && err.status > 0 && err.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

export const qk = { me: ['me'] as const };

/** Everything derived from money records; invalidated after any write to them. */
const MONEY_KEYS = [
  'deposits',
  'havalehs',
  'invoices',
  'payouts',
  'customers',
  'customer',
  'statement',
  'report',
  'invoice-options',
  'activity',
];

export function invalidateMoney(qc: QueryClient) {
  return Promise.all(MONEY_KEYS.map((key) => qc.invalidateQueries({ queryKey: [key] })));
}

/* ---------------------------------------------------------------- session */

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        return (await api<{ user: Me }>('/api/me')).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      api<{ user: Me }>('/api/auth/login', { method: 'POST', body: input }),
    onSuccess: (res) => {
      qc.clear();
      qc.setQueryData(qk.me, res.user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/api/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(qk.me, null);
    },
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<UserSettings>) =>
      api<{ user: Me }>('/api/me/settings', { method: 'PATCH', body: patch }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: qk.me });
      const prev = qc.getQueryData<Me | null>(qk.me);
      if (prev) qc.setQueryData(qk.me, { ...prev, settings: { ...prev.settings, ...patch } });
      return { prev };
    },
    onError: (_err, _patch, context) => {
      if (context?.prev) qc.setQueryData(qk.me, context.prev);
    },
    onSuccess: (res) => qc.setQueryData(qk.me, res.user),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string }) => api<{ user: Me }>('/api/me', { method: 'PATCH', body: input }),
    onSuccess: (res) => qc.setQueryData(qk.me, res.user),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { current: string; next: string }) =>
      api('/api/me/password', { method: 'POST', body: input }),
  });
}

export function useUpdateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: OrgSettingsPatch) =>
      api<{ org: OrgSettings }>('/api/settings', { method: 'PATCH', body: patch }),
    onSuccess: (res) => {
      const prev = qc.getQueryData<Me | null>(qk.me);
      if (prev) qc.setQueryData(qk.me, { ...prev, org: res.org });
    },
  });
}

/* ---------------------------------------------------------------- users, roles, activity */

/** Statement look (only «مدیر سیستم») and the notes under its tables. */
export function useUpdateStatementSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: StatementSettingsPatch) =>
      api<{ org: OrgSettings }>('/api/settings/statement', { method: 'PATCH', body: patch }),
    onSuccess: (res) => {
      const prev = qc.getQueryData<Me | null>(qk.me);
      if (prev) qc.setQueryData(qk.me, { ...prev, org: res.org });
    },
  });
}

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api<{ users: UserItem[] }>('/api/users')).users,
    enabled,
  });
}

export function useSaveUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: UserInput | UserPatch }) =>
      id
        ? api<{ user: UserItem }>(`/api/users/${id}`, { method: 'PATCH', body: input })
        : api<{ user: UserItem }>('/api/users', { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['users'] }),
        qc.invalidateQueries({ queryKey: ['roles'] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]),
  });
}

export function useRoles(enabled = true) {
  return useQuery({
    queryKey: ['roles'],
    queryFn: async () => (await api<{ roles: Role[] }>('/api/roles')).roles,
    enabled,
  });
}

export function useSaveRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: RoleInput }) =>
      id
        ? api<{ role: Role }>(`/api/roles/${id}`, { method: 'PATCH', body: input })
        : api<{ role: Role }>('/api/roles', { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['roles'] }),
        qc.invalidateQueries({ queryKey: ['users'] }),
        qc.invalidateQueries({ queryKey: qk.me }),
      ]),
  });
}

export function useDeleteRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/roles/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['roles'] }),
  });
}

type ActivityPage = { items: ActivityItem[]; hasMore: boolean };

export function useActivity(params: ActivityQuery, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['activity', params],
    queryFn: ({ pageParam }) =>
      api<ActivityPage>('/api/activity', { query: { ...params, before: pageParam } }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.items.at(-1)?.id : undefined),
    enabled,
  });
}

export function useActivityUsers(enabled = true) {
  return useQuery({
    queryKey: ['activity-users'],
    queryFn: async () => (await api<{ users: { id: number; name: string }[] }>('/api/activity/users')).users,
    enabled,
    staleTime: 60_000,
  });
}

/* ---------------------------------------------------------------- customers, suppliers */

export function useLookup() {
  return useQuery({ queryKey: ['lookup'], queryFn: () => api<Lookup>('/api/lookup'), staleTime: 30_000 });
}

export function useCustomers(enabled = true) {
  return useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await api<{ customers: Customer[] }>('/api/customers')).customers,
    enabled,
  });
}

export function useCustomer(id: number | undefined) {
  return useQuery({
    queryKey: ['customer', id],
    queryFn: async () => (await api<{ customer: Customer }>(`/api/customers/${id}`)).customer,
    enabled: !!id,
  });
}

export function useSaveCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: CustomerInput | CustomerPatch }) =>
      id
        ? api<{ customer: Customer }>(`/api/customers/${id}`, { method: 'PATCH', body: input })
        : api<{ customer: Customer }>('/api/customers', { method: 'POST', body: input }),
    onSuccess: () => Promise.all([invalidateMoney(qc), qc.invalidateQueries({ queryKey: ['lookup'] })]),
  });
}

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => (await api<{ suppliers: Supplier[] }>('/api/suppliers')).suppliers,
    enabled,
  });
}

export function useSaveSupplier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: SupplierInput | SupplierPatch }) =>
      id
        ? api<{ supplier: Supplier }>(`/api/suppliers/${id}`, { method: 'PATCH', body: input })
        : api<{ supplier: Supplier }>('/api/suppliers', { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['suppliers'] }),
        qc.invalidateQueries({ queryKey: ['lookup'] }),
        invalidateMoney(qc),
      ]),
  });
}

export function useExchangers(enabled = true) {
  return useQuery({
    queryKey: ['exchangers'],
    queryFn: async () => (await api<{ exchangers: Exchanger[] }>('/api/exchangers')).exchangers,
    enabled,
  });
}

export function useSaveExchanger() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: ExchangerInput | ExchangerPatch }) =>
      id
        ? api<{ exchanger: Exchanger }>(`/api/exchangers/${id}`, { method: 'PATCH', body: input })
        : api<{ exchanger: Exchanger }>('/api/exchangers', { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['exchangers'] }),
        qc.invalidateQueries({ queryKey: ['lookup'] }),
        invalidateMoney(qc),
      ]),
  });
}

/* ---------------------------------------------------------------- money records */

export type RecordKind = 'deposits' | 'havalehs' | 'invoices' | 'payouts';
type RecordOf = { deposits: Deposit; havalehs: Havaleh; invoices: Invoice; payouts: Payout };
type InputOf = {
  deposits: DepositInput;
  havalehs: HavalehInput;
  invoices: InvoiceInput;
  payouts: PayoutInput;
};

export function useRecords<K extends RecordKind>(kind: K, params: ListQuery, enabled = true) {
  return useQuery({
    queryKey: [kind, params],
    queryFn: () => api<ListResponse<RecordOf[K]>>(`/api/${kind}`, { query: params }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useSaveRecord<K extends RecordKind>(kind: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: InputOf[K] }) =>
      api<Record<string, RecordOf[K]>>(id ? `/api/${kind}/${id}` : `/api/${kind}`, {
        method: id ? 'PATCH' : 'POST',
        body: input,
      }).then((res) => Object.values(res)[0]!),
    onSuccess: () => invalidateMoney(qc),
  });
}

export function useDeleteRecord(kind: RecordKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/${kind}/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateMoney(qc),
  });
}

export function useRestoreRecord(kind: RecordKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/${kind}/${id}/restore`, { method: 'POST' }),
    onSuccess: () => invalidateMoney(qc),
  });
}

/** The number offered to a new invoice (the last one plus one); null when there is none to count from. */
export function useNextInvoiceNumber(enabled: boolean) {
  return useQuery({
    queryKey: ['invoices', 'next-number'],
    queryFn: async () => (await api<{ number: string | null }>('/api/invoices/next-number')).number,
    enabled,
    staleTime: 0,
  });
}

export function useInvoiceOptions(customerId: number | undefined) {
  return useQuery({
    queryKey: ['invoice-options', customerId],
    queryFn: async () =>
      (await api<{ invoices: InvoiceOption[] }>('/api/lookup/invoices', { query: { customerId } })).invoices,
    enabled: !!customerId,
  });
}

/* ---------------------------------------------------------------- receipts */

export function useAttachments(entity: AttachmentEntity, entityId: number | undefined) {
  return useQuery({
    queryKey: ['attachments', entity, entityId],
    queryFn: async () =>
      (await api<{ attachments: Attachment[] }>('/api/attachments', { query: { entity, entityId } }))
        .attachments,
    enabled: !!entityId,
  });
}

export function useUploadAttachments(entity: AttachmentEntity) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ entityId, files }: { entityId: number; files: { file: File; note: string }[] }) => {
      // One file per request: a failure names the file it failed on.
      for (const { file, note } of files) {
        const form = new FormData();
        form.append('file', file, file.name);
        if (note.trim()) form.append('note', note.trim());
        await api(`/api/attachments/${entity}/${entityId}`, { method: 'POST', form });
      }
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['attachments'] }), invalidateMoney(qc)]),
  });
}

/** Sets (a file) or removes (null) a person's profile picture. */
export function useSetPhoto(entity: PhotoEntity) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: number; file: File | null }) => {
      if (!file) return api(`/api/photos/${entity}/${id}`, { method: 'DELETE' });
      const form = new FormData();
      form.append('file', file, file.name);
      return api(`/api/photos/${entity}/${id}`, { method: 'PUT', form });
    },
    onSuccess: () =>
      Promise.all(
        ['customers', 'customer', 'suppliers', 'users', 'lookup', 'comments', 'me'].map((key) =>
          qc.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

export function useComments(entity: CommentTarget, entityId: number) {
  return useQuery({
    queryKey: ['comments', entity, entityId],
    queryFn: async () =>
      (await api<{ comments: Comment[] }>('/api/comments', { query: { entity, entityId } })).comments,
  });
}

export function useAddComment(entity: CommentTarget, entityId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; kind: CommentKind }) =>
      api(`/api/comments/${entity}/${entityId}`, { method: 'POST', body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['comments'] }),
        qc.invalidateQueries({ queryKey: ['notes'] }),
        invalidateMoney(qc),
      ]),
  });
}

/** One change to a comment: a task's status, pinning, or (its author) its text. */
export function useUpdateComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: number; status?: TaskStatus; body?: string; pinned?: boolean }) =>
      api(`/api/comments/${id}`, { method: 'PATCH', body: patch }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['comments'] }),
        qc.invalidateQueries({ queryKey: ['notes'] }),
      ]),
  });
}

type NotesPage = { items: NoteItem[]; hasMore: boolean; openTasks: number };

/** The dashboard's feed of comments, newest first. */
export function useNotes(params: {
  kind?: CommentKind;
  open?: '1';
  pinned?: '1';
  pinnedFirst?: '1';
  limit?: number;
}) {
  return useInfiniteQuery({
    queryKey: ['notes', params],
    queryFn: ({ pageParam }) =>
      api<NotesPage>('/api/notes', { query: { limit: 20, ...params, before: pageParam } }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.items.at(-1)?.id : undefined),
  });
}

export function useDeleteComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/comments/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['comments'] }),
        qc.invalidateQueries({ queryKey: ['notes'] }),
        invalidateMoney(qc),
      ]),
  });
}

export function useUpdateAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      api(`/api/attachments/${id}`, { method: 'PATCH', body: { note } }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['attachments'] }), invalidateMoney(qc)]),
  });
}

export function useDeleteAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/api/attachments/${id}`, { method: 'DELETE' }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['attachments'] }), invalidateMoney(qc)]),
  });
}

/* ---------------------------------------------------------------- statements, reports */

export function useExchangerStatementPreview(
  exchangerId: number,
  params: { from?: string; to?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: ['exchanger-statement', exchangerId, params],
    queryFn: async () =>
      (
        await api<{ statement: ExchangerStatementData }>(`/api/exchangers/${exchangerId}/statement`, {
          query: params,
        })
      ).statement,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useStatementPreview(
  customerId: number,
  params: { from?: string; to?: string; declared?: number; daily?: '0' },
  enabled = true,
) {
  return useQuery({
    queryKey: ['statement', customerId, params],
    queryFn: async () =>
      (await api<{ statement: StatementData }>(`/api/customers/${customerId}/statement`, { query: params }))
        .statement,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useIssuedStatements(customerId: number, enabled = true) {
  return useQuery({
    queryKey: ['statements', customerId],
    queryFn: async () =>
      (await api<{ items: IssuedStatement[] }>(`/api/customers/${customerId}/statements`)).items,
    enabled,
  });
}

export function useIssueStatement(customerId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: StatementInput) =>
      (
        await api<{ statement: IssuedStatement }>(`/api/customers/${customerId}/statements`, {
          method: 'POST',
          body: input,
        })
      ).statement,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['statements', customerId] }),
        qc.invalidateQueries({ queryKey: ['activity'] }),
      ]),
  });
}

export function useBalanceReport(asOf: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['report', 'balances', asOf],
    queryFn: () => api<BalanceReport>('/api/reports/balances', { query: { asOf } }),
    placeholderData: keepPreviousData,
    enabled,
  });
}
