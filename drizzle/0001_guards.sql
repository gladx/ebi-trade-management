-- The activity log is append-only: what was done stays as it was written.
CREATE TRIGGER activity_log_no_update BEFORE UPDATE ON activity_log
BEGIN
  SELECT RAISE(ABORT, 'activity_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER activity_log_no_delete BEFORE DELETE ON activity_log
BEGIN
  SELECT RAISE(ABORT, 'activity_log is append-only');
END;
--> statement-breakpoint
-- Customers and suppliers are disabled, never removed: their records and statements must stay readable.
CREATE TRIGGER customers_no_delete BEFORE DELETE ON customers
BEGIN
  SELECT RAISE(ABORT, 'customers are never deleted');
END;
--> statement-breakpoint
CREATE TRIGGER suppliers_no_delete BEFORE DELETE ON suppliers
BEGIN
  SELECT RAISE(ABORT, 'suppliers are never deleted');
END;
--> statement-breakpoint
-- Money records and receipts are soft-deleted only (deleted_at), so the log and old statements keep their subject.
CREATE TRIGGER deposits_no_delete BEFORE DELETE ON deposits
BEGIN
  SELECT RAISE(ABORT, 'deposits are soft-deleted only');
END;
--> statement-breakpoint
CREATE TRIGGER havalehs_no_delete BEFORE DELETE ON havalehs
BEGIN
  SELECT RAISE(ABORT, 'havalehs are soft-deleted only');
END;
--> statement-breakpoint
CREATE TRIGGER invoices_no_delete BEFORE DELETE ON invoices
BEGIN
  SELECT RAISE(ABORT, 'invoices are soft-deleted only');
END;
--> statement-breakpoint
CREATE TRIGGER payouts_no_delete BEFORE DELETE ON payouts
BEGIN
  SELECT RAISE(ABORT, 'payouts are soft-deleted only');
END;
--> statement-breakpoint
CREATE TRIGGER attachments_no_delete BEFORE DELETE ON attachments
BEGIN
  SELECT RAISE(ABORT, 'attachments are soft-deleted only');
END;
--> statement-breakpoint
-- A user who has done anything is in the log; they are disabled, never removed.
CREATE TRIGGER users_no_delete BEFORE DELETE ON users
BEGIN
  SELECT RAISE(ABORT, 'users are never deleted');
END;
