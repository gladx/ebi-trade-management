-- «صراف» (money changer): a list like the sellers', chosen optionally on deposits and havalehs.
CREATE TABLE `exchangers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`note` text,
	`disabled_at` text,
	`created_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TRIGGER exchangers_no_delete BEFORE DELETE ON exchangers
BEGIN
  SELECT RAISE(ABORT, 'exchangers are never deleted');
END;
--> statement-breakpoint
ALTER TABLE `deposits` ADD `exchanger_id` integer REFERENCES exchangers(id);--> statement-breakpoint
CREATE INDEX `deposits_exchanger_idx` ON `deposits` (`exchanger_id`);--> statement-breakpoint
ALTER TABLE `havalehs` ADD `exchanger_id` integer REFERENCES exchangers(id);--> statement-breakpoint
CREATE INDEX `havalehs_exchanger_idx` ON `havalehs` (`exchanger_id`);--> statement-breakpoint
-- Whoever could see or edit the sellers gets the same on the changers.
UPDATE `roles` SET `permissions` = json_set(`permissions`, '$.exchangers', coalesce(json_extract(`permissions`, '$.suppliers'), 'none'));--> statement-breakpoint
-- Invoices and payouts: the seller / receiver becomes optional, and can be typed instead of picked.
-- SQLite cannot drop NOT NULL, so both tables are rebuilt with their rows and ids kept: the rows wait in
-- plain copies while the tables are dropped and made again, then go back (payouts after invoices).
CREATE TABLE `tmp_invoices` AS SELECT * FROM `invoices`;--> statement-breakpoint
CREATE TABLE `tmp_payouts` AS SELECT * FROM `payouts`;--> statement-breakpoint
DROP TABLE `payouts`;--> statement-breakpoint
DROP TABLE `invoices`;--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_id` integer NOT NULL,
	`supplier_id` integer,
	`supplier_text` text,
	`number` text NOT NULL,
	`issued_on` text NOT NULL,
	`currency` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`note` text,
	`created_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoices_amount" CHECK("amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE `payouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_id` integer NOT NULL,
	`supplier_id` integer,
	`supplier_text` text,
	`invoice_id` integer,
	`occurred_on` text NOT NULL,
	`currency` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`reference` text,
	`note` text,
	`created_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payouts_amount" CHECK("amount_minor" > 0)
);
--> statement-breakpoint
INSERT INTO `invoices`("id", "customer_id", "supplier_id", "number", "issued_on", "currency", "amount_minor", "note", "created_by", "created_at", "updated_at", "deleted_at") SELECT "id", "customer_id", "supplier_id", "number", "issued_on", "currency", "amount_minor", "note", "created_by", "created_at", "updated_at", "deleted_at" FROM `tmp_invoices`;--> statement-breakpoint
INSERT INTO `payouts`("id", "customer_id", "supplier_id", "invoice_id", "occurred_on", "currency", "amount_minor", "reference", "note", "created_by", "created_at", "updated_at", "deleted_at") SELECT "id", "customer_id", "supplier_id", "invoice_id", "occurred_on", "currency", "amount_minor", "reference", "note", "created_by", "created_at", "updated_at", "deleted_at" FROM `tmp_payouts`;--> statement-breakpoint
DROP TABLE `tmp_invoices`;--> statement-breakpoint
DROP TABLE `tmp_payouts`;--> statement-breakpoint
CREATE INDEX `invoices_customer_idx` ON `invoices` (`customer_id`,`issued_on`);--> statement-breakpoint
CREATE INDEX `invoices_supplier_idx` ON `invoices` (`supplier_id`);--> statement-breakpoint
CREATE INDEX `payouts_customer_idx` ON `payouts` (`customer_id`,`occurred_on`);--> statement-breakpoint
CREATE INDEX `payouts_invoice_idx` ON `payouts` (`invoice_id`);--> statement-breakpoint
CREATE INDEX `payouts_supplier_idx` ON `payouts` (`supplier_id`);--> statement-breakpoint
CREATE TRIGGER invoices_no_delete BEFORE DELETE ON invoices
BEGIN
  SELECT RAISE(ABORT, 'invoices are soft-deleted only');
END;
--> statement-breakpoint
CREATE TRIGGER payouts_no_delete BEFORE DELETE ON payouts
BEGIN
  SELECT RAISE(ABORT, 'payouts are soft-deleted only');
END;
