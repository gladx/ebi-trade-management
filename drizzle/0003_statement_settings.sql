ALTER TABLE `settings` ADD `statement` text;--> statement-breakpoint
ALTER TABLE `statements` ADD `daily_summary` integer DEFAULT 1 NOT NULL;