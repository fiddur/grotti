CREATE TABLE `ica_good` (
	`name_key` text PRIMARY KEY,
	`name` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `ica_link` ADD `not_placed` text DEFAULT '[]' NOT NULL;