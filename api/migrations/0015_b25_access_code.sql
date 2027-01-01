CREATE TABLE `staff_devices` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`token_hash` char(64) NOT NULL,
	`app` enum('diler','ombor','kuryer') NOT NULL,
	`status` enum('PENDING','ACTIVE','BLOCKED','REVOKED') NOT NULL DEFAULT 'PENDING',
	`user_id` bigint unsigned,
	`failed_attempts` tinyint NOT NULL DEFAULT 0,
	`user_agent` varchar(255),
	`ip` varchar(45),
	`appeal_name` varchar(120),
	`appeal_phone` varchar(16),
	`appeal_note` varchar(300),
	`appeal_at` datetime(3),
	`blocked_at` datetime(3),
	`unlocked_at` datetime(3),
	`last_used_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `staff_devices_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_devices_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `staff_devices_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
ALTER TABLE `refresh_tokens` ADD `device_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `users` ADD `access_code_hash` char(64);--> statement-breakpoint
ALTER TABLE `users` ADD `access_code_set_at` datetime(3);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_access_code_hash_unique` UNIQUE(`access_code_hash`);--> statement-breakpoint
ALTER TABLE `staff_devices` ADD CONSTRAINT `staff_devices_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `staff_devices_status_idx` ON `staff_devices` (`status`);--> statement-breakpoint
CREATE INDEX `staff_devices_user_idx` ON `staff_devices` (`user_id`);--> statement-breakpoint
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_device_id_staff_devices_id_fk` FOREIGN KEY (`device_id`) REFERENCES `staff_devices`(`id`) ON DELETE cascade ON UPDATE no action;