ALTER TABLE `identity` ADD `name` text;--> statement-breakpoint
ALTER TABLE `passkey` ADD `rp_id` text DEFAULT '' NOT NULL;