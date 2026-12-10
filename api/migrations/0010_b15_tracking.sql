CREATE TABLE `order_tracking` (
	`order_id` bigint unsigned NOT NULL,
	`approach_at` datetime(3),
	`arrived_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `order_tracking_order_id` PRIMARY KEY(`order_id`)
);
--> statement-breakpoint
CREATE TABLE `positions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`courier_id` bigint unsigned NOT NULL,
	`source` enum('DEVICE','PHONE') NOT NULL DEFAULT 'PHONE',
	`recorded_at` datetime(3) NOT NULL,
	`lat` decimal(9,6) NOT NULL,
	`lng` decimal(9,6) NOT NULL,
	`speed_kmh` smallint unsigned,
	`course` smallint unsigned,
	`accuracy_m` int,
	`received_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `positions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tracking_alerts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`courier_id` bigint unsigned NOT NULL,
	`type` enum('SIGNAL_LOST','LONG_STOP','OVERSPEED','GEOFENCE_ARRIVED') NOT NULL,
	`order_id` bigint unsigned,
	`meta` json,
	`resolved_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `tracking_alerts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `courier_live` ADD `speed_kmh` smallint unsigned;--> statement-breakpoint
ALTER TABLE `courier_live` ADD `course` smallint unsigned;--> statement-breakpoint
ALTER TABLE `courier_live` ADD `stopped_since` datetime(3);--> statement-breakpoint
ALTER TABLE `users` ADD `tracking_consent_at` datetime(3);--> statement-breakpoint
ALTER TABLE `order_tracking` ADD CONSTRAINT `order_tracking_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `positions` ADD CONSTRAINT `positions_courier_id_users_id_fk` FOREIGN KEY (`courier_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tracking_alerts` ADD CONSTRAINT `tracking_alerts_courier_id_users_id_fk` FOREIGN KEY (`courier_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tracking_alerts` ADD CONSTRAINT `tracking_alerts_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `positions_courier_time_idx` ON `positions` (`courier_id`,`recorded_at`);--> statement-breakpoint
CREATE INDEX `positions_recorded_idx` ON `positions` (`recorded_at`);--> statement-breakpoint
CREATE INDEX `tracking_alerts_open_idx` ON `tracking_alerts` (`resolved_at`,`created_at`);--> statement-breakpoint
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES ('tracking_overspeed_kmh', CAST('90' AS JSON)), ('positions_keep_days', CAST('90' AS JSON));
