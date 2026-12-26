CREATE TABLE `activity_log` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned,
	`role` enum('AGENT','ADMIN','MANAGER','ACCOUNTANT','OWNER','WAREHOUSE','COURIER','VENDOR'),
	`action` enum('ORDER_CREATED','ORDER_EDITED','ORDER_CANCELLED','ORDER_CONTINUED','SHOP_CREATED','SHOP_UPDATED','PICK_STARTED','PICK_DONE','COURIER_ASSIGNED','DELIVERED','FAILED','PAYMENT_RECEIVED','RECEIPT_GIVEN','LOGIN','SHIFT_START','SHIFT_END') NOT NULL,
	`entity` varchar(40) NOT NULL,
	`entity_id` varchar(40) NOT NULL,
	`summary` varchar(255) NOT NULL,
	`amount` bigint,
	`lat` decimal(9,6),
	`lng` decimal(9,6),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `activity_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_counters` (
	`day` date NOT NULL,
	`seq` int unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `order_counters_day` PRIMARY KEY(`day`)
);
--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`kind` enum('ORDER','DELIVERY') NOT NULL,
	`code` char(10) NOT NULL,
	`snapshot` json NOT NULL,
	`created_by` bigint unsigned NOT NULL,
	`method` enum('SHARE_IMAGE','LINK','BT_PRINTER','PDF'),
	`printed_count` int unsigned NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `receipts_id` PRIMARY KEY(`id`),
	CONSTRAINT `receipts_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `receipts_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `client_id` char(26);--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_client_id_unique` UNIQUE(`client_id`);--> statement-breakpoint
ALTER TABLE `activity_log` ADD CONSTRAINT `activity_log_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `receipts` ADD CONSTRAINT `receipts_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `receipts` ADD CONSTRAINT `receipts_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `activity_log_user_created_idx` ON `activity_log` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `activity_log_created_idx` ON `activity_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `receipts_order_idx` ON `receipts` (`order_id`,`kind`);--> statement-breakpoint
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES ('offline_price_policy', CAST('"current"' AS JSON)), ('receipt_phone', CAST('""' AS JSON)), ('order_comment_chips', CAST('["Orqa eshikdan","Ertalab","Qo''ng''iroq qiling"]' AS JSON));
