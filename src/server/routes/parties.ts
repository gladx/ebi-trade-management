import { asc, eq } from 'drizzle-orm';

import type { Customer, Exchanger, Lookup, Supplier } from '../../shared/api-types';
import {
  customerInput,
  customerPatch,
  exchangerInput,
  exchangerPatch,
  supplierInput,
  supplierPatch,
} from '../../shared/schemas';
import { normalizeSearch } from '../../shared/text';
import { diffFields, logActivity } from '../activity';
import type { Conn } from '../db';
import {
  type CustomerRow,
  customers,
  type ExchangerRow,
  exchangers,
  type SupplierRow,
  suppliers,
} from '../db/schema';
import { invalid, paramId, parseBody, type Router } from '../http';
import { customerBalances, getCustomer, getExchanger, getSupplier, nowIso, photoVersions } from '../repo';

const searchText = (c: { code: string; name: string; phone: string | null }) =>
  normalizeSearch([c.code, c.name, c.phone ?? ''].join(' '));

const customerOf = (
  row: CustomerRow,
  balances: Customer['balances'] = {},
  photo: string | null = null,
): Customer => ({
  id: row.id,
  code: row.code,
  name: row.name,
  phone: row.phone,
  note: row.note,
  photo,
  disabledAt: row.disabledAt,
  createdAt: row.createdAt,
  balances,
});

const supplierOf = (row: SupplierRow, photo: string | null = null): Supplier => ({
  id: row.id,
  name: row.name,
  note: row.note,
  photo,
  disabledAt: row.disabledAt,
  createdAt: row.createdAt,
});

const exchangerOf = (row: ExchangerRow): Exchanger => ({
  id: row.id,
  name: row.name,
  note: row.note,
  disabledAt: row.disabledAt,
  createdAt: row.createdAt,
});

function assertCodeFree(db: Conn, code: string, exceptId?: number) {
  const hit = db.select({ id: customers.id }).from(customers).where(eq(customers.code, code)).get();
  if (hit && hit.id !== exceptId) throw invalid('code', 'این کد به مشتری دیگری داده شده است.');
}

export function registerPartyRoutes(r: Router) {
  /** Names for the pickers in every form, whatever the user's role. */
  r.authed('GET', '/api/lookup', (ctx) => {
    const cPhotos = photoVersions(ctx.db, 'customer');
    const sPhotos = photoVersions(ctx.db, 'supplier');
    const lookup: Lookup = {
      customers: ctx.db
        .select()
        .from(customers)
        .orderBy(asc(customers.name))
        .all()
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          disabled: !!c.disabledAt,
          photo: cPhotos.get(c.id) ?? null,
        })),
      suppliers: ctx.db
        .select()
        .from(suppliers)
        .orderBy(asc(suppliers.name))
        .all()
        .map((s) => ({ id: s.id, name: s.name, disabled: !!s.disabledAt, photo: sPhotos.get(s.id) ?? null })),
      exchangers: ctx.db
        .select()
        .from(exchangers)
        .orderBy(asc(exchangers.name))
        .all()
        .map((e) => ({ id: e.id, name: e.name, disabled: !!e.disabledAt })),
    };
    return lookup;
  });

  /* ------------------------------------------------------------ customers */

  r.guarded('GET', '/api/customers', 'customers', 'view', (ctx) => {
    const balances = customerBalances(ctx.db);
    const pics = photoVersions(ctx.db, 'customer');
    const rows = ctx.db.select().from(customers).orderBy(asc(customers.name)).all();
    return { customers: rows.map((row) => customerOf(row, balances.get(row.id), pics.get(row.id))) };
  });

  r.guarded('GET', '/api/customers/:id', 'customers', 'view', (ctx) => {
    const row = getCustomer(ctx.db, paramId(ctx));
    return {
      customer: customerOf(
        row,
        customerBalances(ctx.db, { customerId: row.id }).get(row.id),
        photoVersions(ctx.db, 'customer').get(row.id),
      ),
    };
  });

  r.guarded('POST', '/api/customers', 'customers', 'edit', async (ctx) => {
    const input = await parseBody(ctx, customerInput);
    assertCodeFree(ctx.db, input.code);
    const row = ctx.db.transaction((tx) => {
      const created = tx
        .insert(customers)
        .values({ ...input, searchText: searchText(input), createdBy: ctx.user.id })
        .returning()
        .get();
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'customer',
        entityId: created.id,
        summary: `مشتری «${created.name}» با کد ${created.code} ثبت شد.`,
      });
      return created;
    });
    return Response.json({ customer: customerOf(row) }, { status: 201 });
  });

  r.guarded('PATCH', '/api/customers/:id', 'customers', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const { disabled, ...patch } = await parseBody(ctx, customerPatch);
    const before = getCustomer(ctx.db, id);
    if (patch.code !== undefined) assertCodeFree(ctx.db, patch.code, id);
    const merged = { ...before, ...patch };
    const disabling = disabled === true && !before.disabledAt;
    const enabling = disabled === false && !!before.disabledAt;
    const after = ctx.db.transaction((tx) => {
      const row = tx
        .update(customers)
        .set({
          ...patch,
          searchText: searchText(merged),
          updatedAt: nowIso(),
          ...(disabling ? { disabledAt: nowIso() } : enabling ? { disabledAt: null } : {}),
        })
        .where(eq(customers.id, id))
        .returning()
        .get();
      const changes = diffFields(before, row, {
        code: ['کد'],
        name: ['نام'],
        phone: ['تلفن'],
        note: ['توضیحات'],
      });
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'customer',
          entityId: id,
          summary: `مشتری «${row.name}» ویرایش شد.`,
          changes,
        });
      }
      if (disabling || enabling) {
        logActivity(tx, ctx, {
          action: disabling ? 'disable' : 'enable',
          entity: 'customer',
          entityId: id,
          summary: `مشتری «${row.name}» ${disabling ? 'غیرفعال' : 'فعال'} شد.`,
        });
      }
      return row;
    });
    return {
      customer: customerOf(
        after,
        customerBalances(ctx.db, { customerId: id }).get(id),
        photoVersions(ctx.db, 'customer').get(id),
      ),
    };
  });

  /* ------------------------------------------------------------ suppliers */

  r.guarded('GET', '/api/suppliers', 'suppliers', 'view', (ctx) => ({
    suppliers: (() => {
      const pics = photoVersions(ctx.db, 'supplier');
      return ctx.db
        .select()
        .from(suppliers)
        .orderBy(asc(suppliers.name))
        .all()
        .map((row) => supplierOf(row, pics.get(row.id)));
    })(),
  }));

  r.guarded('POST', '/api/suppliers', 'suppliers', 'edit', async (ctx) => {
    const input = await parseBody(ctx, supplierInput);
    const row = ctx.db.transaction((tx) => {
      const created = tx
        .insert(suppliers)
        .values({ ...input, createdBy: ctx.user.id })
        .returning()
        .get();
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'supplier',
        entityId: created.id,
        summary: `فروشنده «${created.name}» ثبت شد.`,
      });
      return created;
    });
    return Response.json({ supplier: supplierOf(row) }, { status: 201 });
  });

  r.guarded('PATCH', '/api/suppliers/:id', 'suppliers', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const { disabled, ...patch } = await parseBody(ctx, supplierPatch);
    const before = getSupplier(ctx.db, id);
    const disabling = disabled === true && !before.disabledAt;
    const enabling = disabled === false && !!before.disabledAt;
    const after = ctx.db.transaction((tx) => {
      const row = tx
        .update(suppliers)
        .set({
          ...patch,
          updatedAt: nowIso(),
          ...(disabling ? { disabledAt: nowIso() } : enabling ? { disabledAt: null } : {}),
        })
        .where(eq(suppliers.id, id))
        .returning()
        .get();
      const changes = diffFields(before, row, { name: ['نام'], note: ['توضیحات'] });
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'supplier',
          entityId: id,
          summary: `فروشنده «${row.name}» ویرایش شد.`,
          changes,
        });
      }
      if (disabling || enabling) {
        logActivity(tx, ctx, {
          action: disabling ? 'disable' : 'enable',
          entity: 'supplier',
          entityId: id,
          summary: `فروشنده «${row.name}» ${disabling ? 'غیرفعال' : 'فعال'} شد.`,
        });
      }
      return row;
    });
    return { supplier: supplierOf(after, photoVersions(ctx.db, 'supplier').get(id)) };
  });

  /* ------------------------------------------------------------ exchangers */

  r.guarded('GET', '/api/exchangers', 'exchangers', 'view', (ctx) => ({
    exchangers: ctx.db.select().from(exchangers).orderBy(asc(exchangers.name)).all().map(exchangerOf),
  }));

  r.guarded('POST', '/api/exchangers', 'exchangers', 'edit', async (ctx) => {
    const input = await parseBody(ctx, exchangerInput);
    const row = ctx.db.transaction((tx) => {
      const created = tx
        .insert(exchangers)
        .values({ ...input, createdBy: ctx.user.id })
        .returning()
        .get();
      logActivity(tx, ctx, {
        action: 'create',
        entity: 'exchanger',
        entityId: created.id,
        summary: `صراف «${created.name}» ثبت شد.`,
      });
      return created;
    });
    return Response.json({ exchanger: exchangerOf(row) }, { status: 201 });
  });

  r.guarded('PATCH', '/api/exchangers/:id', 'exchangers', 'edit', async (ctx) => {
    const id = paramId(ctx);
    const { disabled, ...patch } = await parseBody(ctx, exchangerPatch);
    const before = getExchanger(ctx.db, id);
    const disabling = disabled === true && !before.disabledAt;
    const enabling = disabled === false && !!before.disabledAt;
    const after = ctx.db.transaction((tx) => {
      const row = tx
        .update(exchangers)
        .set({
          ...patch,
          updatedAt: nowIso(),
          ...(disabling ? { disabledAt: nowIso() } : enabling ? { disabledAt: null } : {}),
        })
        .where(eq(exchangers.id, id))
        .returning()
        .get();
      const changes = diffFields(before, row, { name: ['نام'], note: ['توضیحات'] });
      if (changes.length) {
        logActivity(tx, ctx, {
          action: 'update',
          entity: 'exchanger',
          entityId: id,
          summary: `صراف «${row.name}» ویرایش شد.`,
          changes,
        });
      }
      if (disabling || enabling) {
        logActivity(tx, ctx, {
          action: disabling ? 'disable' : 'enable',
          entity: 'exchanger',
          entityId: id,
          summary: `صراف «${row.name}» ${disabling ? 'غیرفعال' : 'فعال'} شد.`,
        });
      }
      return row;
    });
    return { exchanger: exchangerOf(after) };
  });
}
