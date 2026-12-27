CREATE TABLE `thing_alias` (
	`id` text PRIMARY KEY,
	`thing_id` text NOT NULL,
	CONSTRAINT `fk_thing_alias_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `thing_alias_idx` ON `thing_alias` (`thing_id`);