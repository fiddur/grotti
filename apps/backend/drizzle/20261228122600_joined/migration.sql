CREATE TABLE `joined_items` (
	`seq` integer PRIMARY KEY,
	`item_id` text NOT NULL,
	`one` text NOT NULL,
	`other` text NOT NULL,
	CONSTRAINT `fk_joined_items_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `joined_things` (
	`seq` integer PRIMARY KEY,
	`thing_id` text NOT NULL,
	`one` text NOT NULL,
	`other` text NOT NULL,
	CONSTRAINT `fk_joined_things_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `joined_items_idx` ON `joined_items` (`item_id`);--> statement-breakpoint
CREATE INDEX `joined_things_idx` ON `joined_things` (`thing_id`);