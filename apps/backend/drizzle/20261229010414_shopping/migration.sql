CREATE TABLE `item_next_time` (
	`item_id` text NOT NULL,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`seq` integer NOT NULL,
	CONSTRAINT `item_next_time_pk` PRIMARY KEY(`item_id`, `by`),
	CONSTRAINT `fk_item_next_time_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_next_time_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `shopping` (
	`list_id` text NOT NULL,
	`account_id` text NOT NULL,
	`began_at` text NOT NULL,
	CONSTRAINT `shopping_pk` PRIMARY KEY(`list_id`, `account_id`),
	CONSTRAINT `fk_shopping_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_shopping_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `list` ADD `shopped_at` text;