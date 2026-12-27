CREATE TABLE `spent_refresh` (
	`token_hash` text PRIMARY KEY,
	`connection_id` text NOT NULL,
	`spent_at` text NOT NULL,
	CONSTRAINT `fk_spent_refresh_connection_id_connection_id_fk` FOREIGN KEY (`connection_id`) REFERENCES `connection`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `connection` ADD `earlier_refresh_hash` text;--> statement-breakpoint
ALTER TABLE `connection` ADD `renewed_at` text;--> statement-breakpoint
ALTER TABLE `connection` ADD `renewal_used` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `oauth_code` ADD `is_spent` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `connection_earlier_refresh_idx` ON `connection` (`earlier_refresh_hash`);--> statement-breakpoint
CREATE INDEX `spent_refresh_connection_idx` ON `spent_refresh` (`connection_id`);