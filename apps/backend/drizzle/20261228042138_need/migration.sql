CREATE TABLE `need` (
	`need_set_id` text NOT NULL,
	`key` text NOT NULL,
	`name_key` text NOT NULL,
	`thing_id` text,
	`gone_at` text,
	CONSTRAINT `need_pk` PRIMARY KEY(`need_set_id`, `key`),
	CONSTRAINT `fk_need_need_set_id_need_set_id_fk` FOREIGN KEY (`need_set_id`) REFERENCES `need_set`(`id`) ON DELETE CASCADE
);
