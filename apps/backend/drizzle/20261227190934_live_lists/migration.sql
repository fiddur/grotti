ALTER TABLE `change` ADD `connection_id` text REFERENCES connection(id) ON DELETE CASCADE;--> statement-breakpoint
CREATE INDEX `change_connection_idx` ON `change` (`connection_id`);