CREATE TABLE `telegram_key_sessions` (
	`chat_id` bigint NOT NULL,
	`role` enum('ADMIN','AGENT','WAREHOUSE','COURIER'),
	`expires_at` datetime(3),
	`failed_attempts` tinyint unsigned NOT NULL DEFAULT 0,
	`blocked_until` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_key_sessions_chat_id` PRIMARY KEY(`chat_id`)
);
--> statement-breakpoint
CREATE TABLE `telegram_personal_routes` (
	`event` varchar(30) NOT NULL,
	`target` enum('ADMINS','AGENT','WAREHOUSE','COURIER') NOT NULL,
	`enabled` boolean NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_personal_routes_event_target_pk` PRIMARY KEY(`event`,`target`)
);
--> statement-breakpoint
CREATE TABLE `telegram_role_keys` (
	`role` enum('ADMIN','AGENT','WAREHOUSE','COURIER') NOT NULL,
	`key_enc` varchar(255) NOT NULL,
	`key_hash` char(64) NOT NULL,
	`rotated_by` bigint unsigned,
	`rotated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `telegram_role_keys_role` PRIMARY KEY(`role`),
	CONSTRAINT `telegram_role_keys_key_hash_unique` UNIQUE(`key_hash`)
);
--> statement-breakpoint
ALTER TABLE `telegram_outbox` ADD `deleted_at` datetime(3);--> statement-breakpoint
ALTER TABLE `users` ADD `telegram_phone` varchar(16);--> statement-breakpoint
ALTER TABLE `users` ADD `telegram_linked_at` datetime(3);--> statement-breakpoint
ALTER TABLE `telegram_role_keys` ADD CONSTRAINT `telegram_role_keys_rotated_by_users_id_fk` FOREIGN KEY (`rotated_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;