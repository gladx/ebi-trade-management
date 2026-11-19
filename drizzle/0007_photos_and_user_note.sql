CREATE TABLE `photos` (
	`entity` text NOT NULL,
	`entity_id` integer NOT NULL,
	`mime` text NOT NULL,
	`data` blob NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`entity`, `entity_id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `note` text;