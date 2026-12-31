CREATE TABLE `item_label` (
	`item_id` text NOT NULL,
	`label_id` text NOT NULL,
	CONSTRAINT `item_label_pk` PRIMARY KEY(`item_id`, `label_id`),
	CONSTRAINT `fk_item_label_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_label_label_id_label_id_fk` FOREIGN KEY (`label_id`) REFERENCES `label`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `label` (
	`id` text PRIMARY KEY,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`emoji` text,
	`position` integer NOT NULL,
	CONSTRAINT `fk_label_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `item_label_label_idx` ON `item_label` (`label_id`);--> statement-breakpoint
CREATE INDEX `label_household_idx` ON `label` (`household_id`,`position`);
--> statement-breakpoint
WITH `usual`(`en`, `sv`, `emoji`, `position`) AS (VALUES ('Needed now', 'Behövs nu', '❗', 0), ('If found', 'Om det finns', '👀', 1))
INSERT INTO `label` (`id`, `household_id`, `name`, `emoji`, `position`)
SELECT
	lower(hex(randomblob(16))),
	`household`.`id`,
	CASE WHEN EXISTS (
		SELECT 1 FROM `section`
		WHERE `section`.`household_id` = `household`.`id`
		AND `section`.`name` IN ('Frukt och grönt', 'Bröd', 'Mejeri och ägg', 'Kött, fisk och chark', 'Skafferivaror', 'Fryst', 'Dryck', 'Städ och papper')
	) THEN `usual`.`sv` ELSE `usual`.`en` END,
	`usual`.`emoji`,
	`usual`.`position`
FROM `household` CROSS JOIN `usual`;
