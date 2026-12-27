ALTER TABLE `item` ADD `removals` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `thing` ADD `removals` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
DROP INDEX IF EXISTS `touch_idx`;--> statement-breakpoint
CREATE INDEX `touch_item_idx` ON `touch` (`item_id`);--> statement-breakpoint
CREATE INDEX `touch_thing_idx` ON `touch` (`thing_id`);