ALTER TABLE `connection` ADD `earlier_refresh_hash` text;--> statement-breakpoint
ALTER TABLE `connection` ADD `renewed_at` text;--> statement-breakpoint
ALTER TABLE `connection` ADD `renewal_used` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `connection_earlier_refresh_idx` ON `connection` (`earlier_refresh_hash`);