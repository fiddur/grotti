ALTER TABLE `list` ADD `lang` text DEFAULT 'as_written' NOT NULL;--> statement-breakpoint
ALTER TABLE `thing` ADD `lang_names` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `thing` ADD `former_names` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `thing_name` ADD `is_only_in_lang` integer DEFAULT false NOT NULL;