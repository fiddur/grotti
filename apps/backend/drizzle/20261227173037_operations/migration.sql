CREATE TABLE `account` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text,
	`role` text NOT NULL,
	`lang` text NOT NULL,
	`created_at` text NOT NULL,
	`last_here_at` text,
	`paused_at` text
);
--> statement-breakpoint
CREATE TABLE `author` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`account_id` text,
	`app_key` text,
	`outside_id` text,
	`through` text,
	CONSTRAINT `fk_author_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `bought` (
	`id` text PRIMARY KEY,
	`list_id` text,
	`household_id` text,
	`account_id` text,
	`thing_id` text,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`at` text NOT NULL,
	CONSTRAINT `fk_bought_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_bought_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bought_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bought_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `challenge` (
	`challenge` text PRIMARY KEY,
	`purpose` text NOT NULL,
	`nonce` text,
	`account_id` text,
	`token_hash` text,
	`name` text,
	`expires_at` text NOT NULL,
	CONSTRAINT `fk_challenge_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `change` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`at` text NOT NULL,
	`made_at` text NOT NULL,
	`by` text,
	`kind` text NOT NULL,
	`object_id` text NOT NULL,
	`list_id` text,
	`household_id` text,
	`account_id` text,
	`did` text,
	`amount` real,
	`unit` text,
	`text` text,
	`place_id` text,
	CONSTRAINT `fk_change_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`),
	CONSTRAINT `fk_change_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `comment` (
	`id` text PRIMARY KEY,
	`item_id` text,
	`thing_id` text,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`seq` integer NOT NULL,
	`text` text NOT NULL,
	CONSTRAINT `fk_comment_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_comment_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_comment_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`),
	CONSTRAINT "comment_target_check" CHECK(("item_id" is null) <> ("thing_id" is null))
);
--> statement-breakpoint
CREATE TABLE `connection` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`client_id` text,
	`name` text NOT NULL,
	`address` text,
	`rights` text NOT NULL,
	`every_list` integer DEFAULT false NOT NULL,
	`every_household` integer DEFAULT false NOT NULL,
	`access_hash` text UNIQUE,
	`access_expires_at` text,
	`refresh_hash` text UNIQUE,
	`refresh_expires_at` text,
	`app_version` text,
	`created_at` text NOT NULL,
	`last_used_at` text,
	CONSTRAINT `fk_connection_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `connection_household` (
	`connection_id` text NOT NULL,
	`household_id` text NOT NULL,
	`account_id` text NOT NULL,
	CONSTRAINT `connection_household_pk` PRIMARY KEY(`connection_id`, `household_id`),
	CONSTRAINT `fk_connection_household_connection_id_connection_id_fk` FOREIGN KEY (`connection_id`) REFERENCES `connection`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_connection_household_household_id_account_id_member_household_id_account_id_fk` FOREIGN KEY (`household_id`,`account_id`) REFERENCES `member`(`household_id`,`account_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `connection_list` (
	`connection_id` text NOT NULL,
	`list_id` text NOT NULL,
	CONSTRAINT `connection_list_pk` PRIMARY KEY(`connection_id`, `list_id`),
	CONSTRAINT `fk_connection_list_connection_id_connection_id_fk` FOREIGN KEY (`connection_id`) REFERENCES `connection`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_connection_list_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `device_link` (
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`token_hash` text NOT NULL UNIQUE,
	`made_by` text,
	`expires_at` text NOT NULL,
	CONSTRAINT `device_link_pk` PRIMARY KEY(`account_id`, `kind`),
	CONSTRAINT `fk_device_link_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_device_link_made_by_account_id_fk` FOREIGN KEY (`made_by`) REFERENCES `account`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `household` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`measures` text DEFAULT 'kitchen' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ica_connection` (
	`account_id` text PRIMARY KEY,
	`refresh_secret` text,
	`state` text NOT NULL,
	`connected_at` text NOT NULL,
	CONSTRAINT `fk_ica_connection_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `ica_link` (
	`list_id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`ica_list_id` text NOT NULL,
	`ica_name` text NOT NULL,
	`state` text NOT NULL,
	`last_sent_at` text,
	`last_fetched_at` text,
	`agreed` text,
	CONSTRAINT `fk_ica_link_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_ica_link_account_id_ica_connection_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `ica_connection`(`account_id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `identity` (
	`provider` text NOT NULL,
	`subject` text NOT NULL,
	`account_id` text NOT NULL,
	`email` text,
	`created_at` text NOT NULL,
	`last_used_at` text,
	CONSTRAINT `identity_pk` PRIMARY KEY(`provider`, `subject`),
	CONSTRAINT `fk_identity_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `invite` (
	`id` text PRIMARY KEY,
	`token_hash` text NOT NULL UNIQUE,
	`to` text NOT NULL,
	`household_id` text,
	`list_id` text,
	`email` text,
	`made_by` text,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`used_by` text,
	CONSTRAINT `fk_invite_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invite_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invite_made_by_account_id_fk` FOREIGN KEY (`made_by`) REFERENCES `account`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invite_used_by_account_id_fk` FOREIGN KEY (`used_by`) REFERENCES `account`(`id`) ON DELETE SET NULL,
	CONSTRAINT "invite_target_check" CHECK(("to" = 'household') = ("household_id" is not null) and ("to" = 'list') = ("list_id" is not null))
);
--> statement-breakpoint
CREATE TABLE `item` (
	`id` text PRIMARY KEY,
	`list_id` text NOT NULL,
	`seq` integer NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`thing_id` text,
	`section_id` text,
	`added_by` text NOT NULL,
	`added_at` text NOT NULL,
	`kept` text,
	`removed` text,
	`removed_at` text,
	`written` text NOT NULL,
	CONSTRAINT `fk_item_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_item_section_id_section_id_fk` FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_item_added_by_author_id_fk` FOREIGN KEY (`added_by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `item_alias` (
	`id` text PRIMARY KEY,
	`item_id` text NOT NULL,
	CONSTRAINT `fk_item_alias_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `item_part` (
	`id` text PRIMARY KEY,
	`item_id` text NOT NULL,
	`seq` integer NOT NULL,
	`kind` text NOT NULL,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`amount` real,
	`unit` text,
	`label` text,
	`url` text,
	`url_private` integer DEFAULT false NOT NULL,
	`need_set_id` text,
	`need_key` text,
	CONSTRAINT `fk_item_part_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_part_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`),
	CONSTRAINT `fk_item_part_need_set_id_need_set_id_fk` FOREIGN KEY (`need_set_id`) REFERENCES `need_set`(`id`) ON DELETE CASCADE,
	CONSTRAINT "item_part_need_check" CHECK(("kind" = 'need') = ("need_set_id" is not null))
);
--> statement-breakpoint
CREATE TABLE `item_tick` (
	`item_id` text NOT NULL,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`seq` integer NOT NULL,
	CONSTRAINT `item_tick_pk` PRIMARY KEY(`item_id`, `by`),
	CONSTRAINT `fk_item_tick_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_item_tick_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `list` (
	`id` text PRIMARY KEY,
	`seq` integer NOT NULL,
	`name` text NOT NULL,
	`sort` text DEFAULT 'store' NOT NULL,
	`household_id` text,
	`made_by` text,
	`created_at` text NOT NULL,
	`deleted_at` text,
	`deleted_by` text,
	CONSTRAINT `fk_list_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_list_made_by_account_id_fk` FOREIGN KEY (`made_by`) REFERENCES `account`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_list_deleted_by_account_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `account`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `list_guest` (
	`list_id` text NOT NULL,
	`account_id` text NOT NULL,
	`joined_at` text NOT NULL,
	CONSTRAINT `list_guest_pk` PRIMARY KEY(`list_id`, `account_id`),
	CONSTRAINT `fk_list_guest_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_list_guest_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `member` (
	`household_id` text NOT NULL,
	`account_id` text NOT NULL,
	`role` text NOT NULL,
	`joined_at` text NOT NULL,
	CONSTRAINT `member_pk` PRIMARY KEY(`household_id`, `account_id`),
	CONSTRAINT `fk_member_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_member_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `need_bought` (
	`id` text PRIMARY KEY,
	`need_set_id` text NOT NULL,
	`need_key` text NOT NULL,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`amount` real,
	`unit` text,
	CONSTRAINT `fk_need_bought_need_set_id_need_set_id_fk` FOREIGN KEY (`need_set_id`) REFERENCES `need_set`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_need_bought_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `need_set` (
	`id` text PRIMARY KEY,
	`list_id` text NOT NULL,
	`app_key` text NOT NULL,
	`app_name` text NOT NULL,
	`app_address` text,
	`replaced_at` text NOT NULL,
	CONSTRAINT `fk_need_set_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `notice` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`kind` text NOT NULL,
	`at` text NOT NULL,
	`by` text,
	`name` text NOT NULL,
	`list_id` text,
	`household_id` text,
	`item_id` text,
	`thing_id` text,
	`dismissed_at` text,
	CONSTRAINT `fk_notice_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notice_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`),
	CONSTRAINT `fk_notice_list_id_list_id_fk` FOREIGN KEY (`list_id`) REFERENCES `list`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notice_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notice_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notice_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `oauth_client` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`redirect_uris` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oauth_code` (
	`code_hash` text PRIMARY KEY,
	`connection_id` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`code_challenge` text NOT NULL,
	`resource` text,
	`expires_at` text NOT NULL,
	CONSTRAINT `fk_oauth_code_connection_id_connection_id_fk` FOREIGN KEY (`connection_id`) REFERENCES `connection`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`credential_id` text NOT NULL UNIQUE,
	`public_key` text NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL,
	`transports` text,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`last_used_at` text,
	CONSTRAINT `fk_passkey_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `place` (
	`id` text PRIMARY KEY,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`room` text DEFAULT '' NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `fk_place_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_source` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`address` text NOT NULL,
	`client_id` text NOT NULL,
	`access_secret` text,
	`access_expires_at` text,
	`refresh_secret` text,
	`state` text NOT NULL,
	`connected_at` text NOT NULL,
	CONSTRAINT `fk_recipe_source_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `section` (
	`id` text PRIMARY KEY,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `fk_section_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sent_change` (
	`sender` text NOT NULL,
	`id` text NOT NULL,
	`operation` text NOT NULL,
	`answer` text NOT NULL,
	`received_at` text NOT NULL,
	CONSTRAINT `sent_change_pk` PRIMARY KEY(`sender`, `id`)
);
--> statement-breakpoint
CREATE TABLE `session` (
	`token_hash` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	CONSTRAINT `fk_session_account_id_account_id_fk` FOREIGN KEY (`account_id`) REFERENCES `account`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `stock` (
	`id` text PRIMARY KEY,
	`thing_id` text NOT NULL,
	`place_id` text,
	`level` text NOT NULL,
	`amount` real,
	`unit` text,
	`counted_by` text,
	`counted_at` text,
	`spot` text DEFAULT '' NOT NULL,
	`spot_at` text,
	CONSTRAINT `fk_stock_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_stock_place_id_place_id_fk` FOREIGN KEY (`place_id`) REFERENCES `place`(`id`),
	CONSTRAINT `fk_stock_counted_by_author_id_fk` FOREIGN KEY (`counted_by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `stock_added` (
	`id` text PRIMARY KEY,
	`stock_id` text NOT NULL,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`amount` real,
	`unit` text,
	CONSTRAINT `fk_stock_added_stock_id_stock_id_fk` FOREIGN KEY (`stock_id`) REFERENCES `stock`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_stock_added_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`)
);
--> statement-breakpoint
CREATE TABLE `thing` (
	`id` text PRIMARY KEY,
	`household_id` text NOT NULL,
	`seq` integer NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`section_id` text,
	`usual_place_id` text,
	`skips_pantry` integer DEFAULT false NOT NULL,
	`always_at_home` integer DEFAULT false NOT NULL,
	`grams_per_dl` real,
	`kept` text,
	`removed` text,
	`removed_at` text,
	`written` text NOT NULL,
	CONSTRAINT `fk_thing_household_id_household_id_fk` FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_thing_section_id_section_id_fk` FOREIGN KEY (`section_id`) REFERENCES `section`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_thing_usual_place_id_place_id_fk` FOREIGN KEY (`usual_place_id`) REFERENCES `place`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `thing_name` (
	`thing_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `thing_name_pk` PRIMARY KEY(`thing_id`, `name_key`),
	CONSTRAINT `fk_thing_name_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `touch` (
	`id` text PRIMARY KEY,
	`item_id` text,
	`thing_id` text,
	`by` text NOT NULL,
	`at` text NOT NULL,
	`seq` integer NOT NULL,
	`did` text NOT NULL,
	`amount` real,
	`unit` text,
	`text` text,
	`place_id` text,
	CONSTRAINT `fk_touch_item_id_item_id_fk` FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_touch_thing_id_thing_id_fk` FOREIGN KEY (`thing_id`) REFERENCES `thing`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_touch_by_author_id_fk` FOREIGN KEY (`by`) REFERENCES `author`(`id`),
	CONSTRAINT "touch_target_check" CHECK(("item_id" is null) <> ("thing_id" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `author_idx` ON `author` (`kind`,coalesce("account_id", "id"),coalesce("app_key", ''),coalesce("outside_id", ''));--> statement-breakpoint
CREATE INDEX `bought_household_idx` ON `bought` (`household_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `bought_account_idx` ON `bought` (`account_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `change_list_idx` ON `change` (`list_id`,`seq`);--> statement-breakpoint
CREATE INDEX `change_household_idx` ON `change` (`household_id`,`seq`);--> statement-breakpoint
CREATE INDEX `change_account_idx` ON `change` (`account_id`,`seq`);--> statement-breakpoint
CREATE INDEX `change_object_idx` ON `change` (`object_id`,`seq`);--> statement-breakpoint
CREATE INDEX `change_at_idx` ON `change` (`at`);--> statement-breakpoint
CREATE INDEX `comment_item_idx` ON `comment` (`item_id`);--> statement-breakpoint
CREATE INDEX `comment_thing_idx` ON `comment` (`thing_id`);--> statement-breakpoint
CREATE INDEX `connection_account_idx` ON `connection` (`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ica_link_idx` ON `ica_link` (`account_id`,`ica_list_id`);--> statement-breakpoint
CREATE INDEX `identity_account_idx` ON `identity` (`account_id`);--> statement-breakpoint
CREATE INDEX `item_list_idx` ON `item` (`list_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `item_thing_idx` ON `item` (`thing_id`);--> statement-breakpoint
CREATE INDEX `item_alias_idx` ON `item_alias` (`item_id`);--> statement-breakpoint
CREATE INDEX `item_part_idx` ON `item_part` (`item_id`);--> statement-breakpoint
CREATE INDEX `list_household_idx` ON `list` (`household_id`);--> statement-breakpoint
CREATE INDEX `list_made_by_idx` ON `list` (`made_by`);--> statement-breakpoint
CREATE INDEX `list_guest_account_idx` ON `list_guest` (`account_id`);--> statement-breakpoint
CREATE INDEX `member_account_idx` ON `member` (`account_id`);--> statement-breakpoint
CREATE INDEX `need_bought_idx` ON `need_bought` (`need_set_id`,`need_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `need_set_idx` ON `need_set` (`list_id`,`app_key`);--> statement-breakpoint
CREATE INDEX `notice_account_idx` ON `notice` (`account_id`,`dismissed_at`);--> statement-breakpoint
CREATE INDEX `passkey_account_idx` ON `passkey` (`account_id`);--> statement-breakpoint
CREATE INDEX `place_household_idx` ON `place` (`household_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_source_idx` ON `recipe_source` (`account_id`,`address`);--> statement-breakpoint
CREATE INDEX `section_household_idx` ON `section` (`household_id`,`position`);--> statement-breakpoint
CREATE INDEX `sent_change_received_idx` ON `sent_change` (`received_at`);--> statement-breakpoint
CREATE INDEX `session_account_idx` ON `session` (`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `stock_place_idx` ON `stock` (`thing_id`,coalesce("place_id", ''));--> statement-breakpoint
CREATE INDEX `stock_place_id_idx` ON `stock` (`place_id`);--> statement-breakpoint
CREATE INDEX `stock_added_idx` ON `stock_added` (`stock_id`);--> statement-breakpoint
CREATE INDEX `thing_name_idx` ON `thing` (`household_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `thing_name_key_idx` ON `thing_name` (`name_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `touch_idx` ON `touch` (coalesce("item_id", "thing_id"),`by`,coalesce("place_id", ''));