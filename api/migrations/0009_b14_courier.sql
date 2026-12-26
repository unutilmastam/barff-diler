CREATE TABLE `courier_live` (
	`courier_id` bigint unsigned NOT NULL,
	`lat` decimal(9,6) NOT NULL,
	`lng` decimal(9,6) NOT NULL,
	`accuracy_m` int,
	`source` enum('DEVICE','PHONE') NOT NULL DEFAULT 'PHONE',
	`recorded_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `courier_live_courier_id` PRIMARY KEY(`courier_id`)
);
--> statement-breakpoint
ALTER TABLE `courier_live` ADD CONSTRAINT `courier_live_courier_id_users_id_fk` FOREIGN KEY (`courier_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES ('courier_accept_is_departure', CAST('false' AS JSON)), ('courier_signature_mode', CAST('"optional"' AS JSON)), ('courier_photo_required', CAST('false' AS JSON));
