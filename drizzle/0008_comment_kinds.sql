PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entity_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`kind` text DEFAULT 'note' NOT NULL,
	`status` text,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "comments_kind" CHECK("kind" in ('note', 'customer', 'task')),
	CONSTRAINT "comments_status" CHECK(("kind" = 'task' and "status" in ('todo', 'doing', 'done')) or ("kind" <> 'task' and "status" is null))
);
--> statement-breakpoint
INSERT INTO `__new_comments`("id", "entity", "entity_id", "user_id", "kind", "status", "body", "created_at", "deleted_at") SELECT "id", "entity", "entity_id", "user_id", 'note', NULL, "body", "created_at", "deleted_at" FROM `comments`;--> statement-breakpoint
DROP TABLE `comments`;--> statement-breakpoint
ALTER TABLE `__new_comments` RENAME TO `comments`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `comments_entity_idx` ON `comments` (`entity`,`entity_id`);--> statement-breakpoint
-- The rebuilt table needs its guard again: comments are taken back with deleted_at, never removed.
CREATE TRIGGER comments_no_delete BEFORE DELETE ON comments
BEGIN
  SELECT RAISE(ABORT, 'comments are soft-deleted only');
END;
