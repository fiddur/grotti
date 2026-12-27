ALTER TABLE `need_bought` ADD `item_id` text REFERENCES item(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `need_bought_item_idx` ON `need_bought` (`item_id`);