CREATE TABLE `notification_marks` (
	`key` varchar(80) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `notification_marks_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `telegram_actions` (
	`nonce` varchar(24) NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`kind` enum('ORDER_NEW','COURIER_ASSIGNED') NOT NULL,
	`used_at` datetime(3),
	`used_by` bigint unsigned,
	`result` varchar(160),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_actions_nonce` PRIMARY KEY(`nonce`)
);
--> statement-breakpoint
CREATE TABLE `telegram_bot` (
	`id` int unsigned NOT NULL,
	`bot_id` bigint,
	`username` varchar(64),
	`name` varchar(128),
	`token_enc` varchar(255),
	`token_last4` char(4),
	`webhook_secret_hash` char(64),
	`status` enum('DISCONNECTED','CONNECTED','ERROR') NOT NULL DEFAULT 'DISCONNECTED',
	`last_error` varchar(255),
	`last_update_at` datetime(3),
	`connected_by` bigint unsigned,
	`connected_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_bot_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `telegram_chats` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`chat_id` bigint NOT NULL,
	`type` enum('PRIVATE','GROUP','SUPERGROUP') NOT NULL,
	`title` varchar(128),
	`purpose` enum('ADMINS','WAREHOUSE','COURIERS','FINANCE','USER') NOT NULL,
	`user_id` bigint unsigned,
	`linked_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_chats_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_chats_chat_id_unique` UNIQUE(`chat_id`)
);
--> statement-breakpoint
CREATE TABLE `telegram_event_routes` (
	`event` varchar(30) NOT NULL,
	`purpose` enum('ADMINS','WAREHOUSE','COURIERS','FINANCE') NOT NULL,
	`enabled` boolean NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_event_routes_event_purpose_pk` PRIMARY KEY(`event`,`purpose`)
);
--> statement-breakpoint
CREATE TABLE `telegram_link_codes` (
	`code` varchar(24) NOT NULL,
	`purpose` enum('ADMINS','WAREHOUSE','COURIERS','FINANCE','USER') NOT NULL,
	`user_id` bigint unsigned,
	`expires_at` datetime(3) NOT NULL,
	`used_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_link_codes_code` PRIMARY KEY(`code`)
);
--> statement-breakpoint
CREATE TABLE `telegram_outbox` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`chat_id` bigint NOT NULL,
	`text` text NOT NULL,
	`reply_markup` json,
	`notification_id` bigint unsigned,
	`status` enum('PENDING','SENT','FAILED') NOT NULL DEFAULT 'PENDING',
	`attempts` smallint unsigned NOT NULL DEFAULT 0,
	`next_try_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`sent_at` datetime(3),
	`tg_message_id` bigint,
	`error` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `notifications` ADD `push_state` enum('PENDING','SENT','SKIPPED','FAILED') DEFAULT 'PENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` ADD `tg_state` enum('PENDING','SENT','SKIPPED','FAILED') DEFAULT 'PENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `telegram_username` varchar(64);--> statement-breakpoint
ALTER TABLE `telegram_actions` ADD CONSTRAINT `telegram_actions_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_actions` ADD CONSTRAINT `telegram_actions_used_by_users_id_fk` FOREIGN KEY (`used_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_bot` ADD CONSTRAINT `telegram_bot_connected_by_users_id_fk` FOREIGN KEY (`connected_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_chats` ADD CONSTRAINT `telegram_chats_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_link_codes` ADD CONSTRAINT `telegram_link_codes_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_outbox` ADD CONSTRAINT `telegram_outbox_notification_id_notifications_id_fk` FOREIGN KEY (`notification_id`) REFERENCES `notifications`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `telegram_chats_purpose_idx` ON `telegram_chats` (`purpose`,`is_active`);--> statement-breakpoint
CREATE INDEX `telegram_outbox_status_idx` ON `telegram_outbox` (`status`,`next_try_at`);--> statement-breakpoint
CREATE INDEX `telegram_outbox_chat_idx` ON `telegram_outbox` (`chat_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `notifications_push_idx` ON `notifications` (`push_state`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_tg_idx` ON `notifications` (`tg_state`,`created_at`);