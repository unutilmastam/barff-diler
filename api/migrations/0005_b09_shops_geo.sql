CREATE TABLE `geo_cache` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`cache_key` varchar(191) NOT NULL,
	`response` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `geo_cache_id` PRIMARY KEY(`id`),
	CONSTRAINT `geo_cache_cache_key_unique` UNIQUE(`cache_key`)
);
--> statement-breakpoint
CREATE TABLE `geo_usage` (
	`day` date NOT NULL,
	`count` int unsigned NOT NULL DEFAULT 0,
	`warned_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `geo_usage_day` PRIMARY KEY(`day`)
);
--> statement-breakpoint
CREATE TABLE `shop_change_requests` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`shop_id` bigint unsigned NOT NULL,
	`requested_by` bigint unsigned NOT NULL,
	`changes` json NOT NULL,
	`status` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
	`reviewed_by` bigint unsigned,
	`reviewed_at` datetime(3),
	`review_comment` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `shop_change_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `shop_change_requests_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
ALTER TABLE `shops` ADD `client_id` char(26);--> statement-breakpoint
ALTER TABLE `shops` ADD CONSTRAINT `shops_client_id_unique` UNIQUE(`client_id`);--> statement-breakpoint
ALTER TABLE `shop_change_requests` ADD CONSTRAINT `shop_change_requests_shop_id_shops_id_fk` FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shop_change_requests` ADD CONSTRAINT `shop_change_requests_requested_by_users_id_fk` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shop_change_requests` ADD CONSTRAINT `shop_change_requests_reviewed_by_users_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `geo_cache_created_idx` ON `geo_cache` (`created_at`);--> statement-breakpoint
CREATE INDEX `shop_change_requests_shop_idx` ON `shop_change_requests` (`shop_id`);--> statement-breakpoint
CREATE INDEX `shop_change_requests_status_idx` ON `shop_change_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `shops_updated_idx` ON `shops` (`updated_at`);