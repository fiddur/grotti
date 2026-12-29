CREATE TABLE `picture` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`from` text NOT NULL,
	`type` text NOT NULL,
	`content` blob NOT NULL,
	CONSTRAINT `fk_picture_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `account` ADD `picture` text;--> statement-breakpoint
ALTER TABLE `account` ADD `picture_from` text DEFAULT 'google' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `picture_account_idx` ON `picture` (`account_id`,`from`);