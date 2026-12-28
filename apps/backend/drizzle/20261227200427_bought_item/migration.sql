ALTER TABLE `bought` ADD `item_id` text REFERENCES item(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `bought_item_idx` ON `bought` (`item_id`);