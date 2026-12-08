CREATE TABLE `addresses` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`dealer_id` bigint unsigned NOT NULL,
	`label` varchar(60) NOT NULL,
	`address_text` varchar(255) NOT NULL,
	`landmark` varchar(160),
	`lat` decimal(9,6) NOT NULL,
	`lng` decimal(9,6) NOT NULL,
	`contact_name` varchar(120),
	`contact_phone` varchar(16),
	`is_default` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `addresses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned,
	`action` varchar(60) NOT NULL,
	`entity` varchar(40) NOT NULL,
	`entity_id` varchar(40),
	`before` json,
	`after` json,
	`ip` varchar(45),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`slug` varchar(60) NOT NULL,
	`name_uz` varchar(80) NOT NULL,
	`name_ru` varchar(80) NOT NULL,
	`sort` int NOT NULL DEFAULT 0,
	`icon` varchar(40),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `dealer_applications` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`company_name` varchar(160) NOT NULL,
	`contact_name` varchar(120) NOT NULL,
	`phone` varchar(16) NOT NULL,
	`region` varchar(60) NOT NULL,
	`message` varchar(1000),
	`status` enum('NEW','APPROVED','DECLINED') NOT NULL DEFAULT 'NEW',
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `dealer_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dealer_members` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`dealer_id` bigint unsigned NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`is_owner` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `dealer_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `dealer_members_user_id_unique` UNIQUE(`user_id`)
);
--> statement-breakpoint
CREATE TABLE `dealers` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`company_name` varchar(160) NOT NULL,
	`inn` varchar(14),
	`contact_name` varchar(120) NOT NULL,
	`contact_phone` varchar(16) NOT NULL,
	`region` varchar(60) NOT NULL,
	`district` varchar(60) NOT NULL,
	`price_list_id` bigint unsigned NOT NULL,
	`credit_limit` bigint NOT NULL DEFAULT 0,
	`balance` bigint NOT NULL DEFAULT 0,
	`min_order_amount` bigint,
	`status` enum('PENDING','ACTIVE','BLOCKED') NOT NULL DEFAULT 'PENDING',
	`notes` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `dealers_id` PRIMARY KEY(`id`),
	CONSTRAINT `dealers_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
CREATE TABLE `delivery_trips` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`courier_id` bigint unsigned NOT NULL,
	`date` date NOT NULL,
	`status` enum('PLANNED','ACTIVE','DONE') NOT NULL DEFAULT 'PLANNED',
	`started_at` datetime(3),
	`finished_at` datetime(3),
	`cash_total` bigint NOT NULL DEFAULT 0,
	`cash_handed_over` boolean NOT NULL DEFAULT false,
	`handed_over_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `delivery_trips_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ledger_entries` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`dealer_id` bigint unsigned NOT NULL,
	`order_id` bigint unsigned,
	`type` enum('ORDER_DEBIT','PAYMENT_CASH','PAYMENT_TRANSFER','PAYMENT_ONLINE','ADJUSTMENT','REFUND') NOT NULL,
	`amount` bigint NOT NULL,
	`note` varchar(255),
	`created_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `ledger_entries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`type` varchar(40) NOT NULL,
	`title` varchar(160) NOT NULL,
	`body` varchar(500),
	`order_id` bigint unsigned,
	`read_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`from_status` enum('NEW','CONFIRMED','PICKING','PICK_ISSUE','READY','ASSIGNED','ACCEPTED','ON_THE_WAY','DELIVERED','FAILED','REJECTED','CANCELLED'),
	`to_status` enum('NEW','CONFIRMED','PICKING','PICK_ISSUE','READY','ASSIGNED','ACCEPTED','ON_THE_WAY','DELIVERED','FAILED','REJECTED','CANCELLED') NOT NULL,
	`actor_id` bigint unsigned,
	`actor_role` enum('DEALER','ADMIN','MANAGER','WAREHOUSE','COURIER','OWNER'),
	`note` varchar(500),
	`lat` decimal(9,6),
	`lng` decimal(9,6),
	`meta` json,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `order_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_files` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`kind` enum('PROOF_PHOTO','SIGNATURE','PACKED_PHOTO','INVOICE_PDF') NOT NULL,
	`path` varchar(255) NOT NULL,
	`uploaded_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `order_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`product_snapshot` json NOT NULL,
	`qty_packs` int NOT NULL,
	`pack_size` int NOT NULL,
	`unit_price` bigint NOT NULL,
	`line_total` bigint NOT NULL,
	`picked_qty` int,
	`pick_note` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`number` varchar(20) NOT NULL,
	`dealer_id` bigint unsigned NOT NULL,
	`created_by` bigint unsigned NOT NULL,
	`status` enum('NEW','CONFIRMED','PICKING','PICK_ISSUE','READY','ASSIGNED','ACCEPTED','ON_THE_WAY','DELIVERED','FAILED','REJECTED','CANCELLED') NOT NULL DEFAULT 'NEW',
	`address_id` bigint unsigned NOT NULL,
	`address_snapshot` json NOT NULL,
	`delivery_date` date NOT NULL,
	`delivery_slot` varchar(11) NOT NULL,
	`payment_method` enum('CASH','TRANSFER','CREDIT','ONLINE') NOT NULL,
	`payment_status` enum('UNPAID','PARTIAL','PAID') NOT NULL DEFAULT 'UNPAID',
	`subtotal` bigint NOT NULL,
	`discount` bigint NOT NULL DEFAULT 0,
	`total` bigint NOT NULL,
	`paid_amount` bigint NOT NULL DEFAULT 0,
	`comment` varchar(500),
	`admin_note` varchar(500),
	`reject_reason` varchar(255),
	`courier_id` bigint unsigned,
	`trip_id` bigint unsigned,
	`confirmed_at` datetime(3),
	`ready_at` datetime(3),
	`assigned_at` datetime(3),
	`accepted_at` datetime(3),
	`departed_at` datetime(3),
	`delivered_at` datetime(3),
	`cash_collected` bigint,
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `orders_number_unique` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `price_list_items` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`price_list_id` bigint unsigned NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`pack_price` bigint NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `price_list_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `price_list_items_list_product_uq` UNIQUE(`price_list_id`,`product_id`)
);
--> statement-breakpoint
CREATE TABLE `price_lists` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`name` varchar(60) NOT NULL,
	`is_default` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `price_lists_id` PRIMARY KEY(`id`),
	CONSTRAINT `price_lists_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`slug` varchar(80) NOT NULL,
	`category_id` bigint unsigned NOT NULL,
	`name_uz` varchar(120) NOT NULL,
	`name_uz_cyrl` varchar(120) NOT NULL,
	`name_ru` varchar(120) NOT NULL,
	`flavor` varchar(40) NOT NULL,
	`volume_ml` int NOT NULL,
	`pack_size` int NOT NULL,
	`pack_weight_g` int,
	`sku` varchar(40),
	`barcode` varchar(32),
	`image_url` varchar(255) NOT NULL,
	`shelf_life_days` int,
	`is_active` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`is_mock` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `products_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `products_sku_unique` UNIQUE(`sku`)
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`endpoint` varchar(500) NOT NULL,
	`p256dh` varchar(120) NOT NULL,
	`auth` varchar(60) NOT NULL,
	`user_agent` varchar(255),
	`last_used_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `push_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_subscriptions_endpoint_unique` UNIQUE(`endpoint`)
);
--> statement-breakpoint
CREATE TABLE `refresh_tokens` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`token_hash` char(64) NOT NULL,
	`user_agent` varchar(255),
	`ip` varchar(45),
	`expires_at` datetime(3) NOT NULL,
	`revoked_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `refresh_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `refresh_tokens_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(60) NOT NULL,
	`value` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `stock` (
	`product_id` bigint unsigned NOT NULL,
	`on_hand` int NOT NULL DEFAULT 0,
	`reserved` int NOT NULL DEFAULT 0,
	`min_level` int NOT NULL DEFAULT 0,
	`location` varchar(20),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `stock_product_id` PRIMARY KEY(`product_id`)
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`product_id` bigint unsigned NOT NULL,
	`type` enum('IN','OUT','RESERVE','UNRESERVE','ADJUST','RETURN') NOT NULL,
	`qty` int NOT NULL,
	`order_id` bigint unsigned,
	`user_id` bigint unsigned,
	`note` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `stock_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`phone` varchar(16) NOT NULL,
	`password_hash` varchar(72) NOT NULL,
	`full_name` varchar(120) NOT NULL,
	`role` enum('DEALER','ADMIN','MANAGER','WAREHOUSE','COURIER','OWNER') NOT NULL,
	`avatar_url` varchar(255),
	`locale` enum('uz','uz-Cyrl','ru') NOT NULL DEFAULT 'uz',
	`telegram_chat_id` bigint,
	`is_active` boolean NOT NULL DEFAULT true,
	`last_seen_at` datetime(3),
	`vehicle` varchar(60),
	`courier_status` enum('FREE','BUSY','OFF'),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_public_id_unique` UNIQUE(`public_id`),
	CONSTRAINT `users_phone_unique` UNIQUE(`phone`)
);
--> statement-breakpoint
ALTER TABLE `addresses` ADD CONSTRAINT `addresses_dealer_id_dealers_id_fk` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dealer_members` ADD CONSTRAINT `dealer_members_dealer_id_dealers_id_fk` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dealer_members` ADD CONSTRAINT `dealer_members_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dealers` ADD CONSTRAINT `dealers_price_list_id_price_lists_id_fk` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD CONSTRAINT `delivery_trips_courier_id_users_id_fk` FOREIGN KEY (`courier_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_dealer_id_dealers_id_fk` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_events` ADD CONSTRAINT `order_events_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_events` ADD CONSTRAINT `order_events_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_files` ADD CONSTRAINT `order_files_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_files` ADD CONSTRAINT `order_files_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_dealer_id_dealers_id_fk` FOREIGN KEY (`dealer_id`) REFERENCES `dealers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_address_id_addresses_id_fk` FOREIGN KEY (`address_id`) REFERENCES `addresses`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_courier_id_users_id_fk` FOREIGN KEY (`courier_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_trip_id_delivery_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `delivery_trips`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `price_list_items` ADD CONSTRAINT `price_list_items_price_list_id_price_lists_id_fk` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `price_list_items` ADD CONSTRAINT `price_list_items_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `push_subscriptions` ADD CONSTRAINT `push_subscriptions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock` ADD CONSTRAINT `stock_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `addresses_dealer_idx` ON `addresses` (`dealer_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_idx` ON `audit_logs` (`entity`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_created_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_user_idx` ON `audit_logs` (`user_id`);--> statement-breakpoint
CREATE INDEX `dealer_applications_status_idx` ON `dealer_applications` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `dealer_members_dealer_idx` ON `dealer_members` (`dealer_id`);--> statement-breakpoint
CREATE INDEX `dealers_status_idx` ON `dealers` (`status`);--> statement-breakpoint
CREATE INDEX `dealers_district_idx` ON `dealers` (`region`,`district`);--> statement-breakpoint
CREATE INDEX `dealers_price_list_idx` ON `dealers` (`price_list_id`);--> statement-breakpoint
CREATE INDEX `delivery_trips_courier_date_idx` ON `delivery_trips` (`courier_id`,`date`);--> statement-breakpoint
CREATE INDEX `ledger_entries_dealer_created_idx` ON `ledger_entries` (`dealer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ledger_entries_order_idx` ON `ledger_entries` (`order_id`);--> statement-breakpoint
CREATE INDEX `notifications_user_read_idx` ON `notifications` (`user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `order_events_order_created_idx` ON `order_events` (`order_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `order_files_order_idx` ON `order_files` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_items_product_idx` ON `order_items` (`product_id`);--> statement-breakpoint
CREATE INDEX `orders_status_date_idx` ON `orders` (`status`,`delivery_date`);--> statement-breakpoint
CREATE INDEX `orders_dealer_created_idx` ON `orders` (`dealer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_courier_status_idx` ON `orders` (`courier_id`,`status`);--> statement-breakpoint
CREATE INDEX `orders_updated_idx` ON `orders` (`updated_at`);--> statement-breakpoint
CREATE INDEX `price_list_items_product_idx` ON `price_list_items` (`product_id`);--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `products_active_sort_idx` ON `products` (`is_active`,`sort`);--> statement-breakpoint
CREATE INDEX `push_subscriptions_user_idx` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE INDEX `refresh_tokens_user_idx` ON `refresh_tokens` (`user_id`);--> statement-breakpoint
CREATE INDEX `refresh_tokens_expires_idx` ON `refresh_tokens` (`expires_at`);--> statement-breakpoint
CREATE INDEX `stock_movements_product_created_idx` ON `stock_movements` (`product_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `stock_movements_order_idx` ON `stock_movements` (`order_id`);--> statement-breakpoint
CREATE INDEX `users_role_idx` ON `users` (`role`);