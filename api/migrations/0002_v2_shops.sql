CREATE TABLE `shops` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`name` varchar(160) NOT NULL,
	`owner_full_name` varchar(120) NOT NULL,
	`owner_phone` varchar(16) NOT NULL,
	`extra_phone` varchar(16),
	`address_text` varchar(255) NOT NULL,
	`address_components` json,
	`landmark` varchar(160),
	`lat` decimal(9,6),
	`lng` decimal(9,6),
	`geo_precision` enum('exact','number','near','range','street','other','manual'),
	`region` varchar(60) NOT NULL,
	`district` varchar(60) NOT NULL,
	`photo_key` varchar(100),
	`inn` varchar(14),
	`price_list_id` bigint unsigned NOT NULL,
	`credit_limit` bigint NOT NULL DEFAULT 0,
	`balance` bigint NOT NULL DEFAULT 0,
	`min_order_amount` bigint,
	`status` enum('ACTIVE','BLOCKED') NOT NULL DEFAULT 'ACTIVE',
	`created_by` bigint unsigned,
	`assigned_agent_id` bigint unsigned,
	`notes` text,
	`last_order_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`deleted_at` datetime(3),
	CONSTRAINT `shops_id` PRIMARY KEY(`id`),
	CONSTRAINT `shops_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
-- v2: DEALER → AGENT (docs/00 §3). Avval kengaytiriladi, qiymatlar ko'chiriladi, keyin toraytiriladi.
ALTER TABLE `users` MODIFY COLUMN `role` enum('DEALER','AGENT','ADMIN','MANAGER','ACCOUNTANT','OWNER','WAREHOUSE','COURIER','VENDOR') NOT NULL;--> statement-breakpoint
UPDATE `users` SET `role` = 'AGENT' WHERE `role` = 'DEALER';--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('AGENT','ADMIN','MANAGER','ACCOUNTANT','OWNER','WAREHOUSE','COURIER','VENDOR') NOT NULL;--> statement-breakpoint
ALTER TABLE `order_events` MODIFY COLUMN `actor_role` enum('DEALER','AGENT','ADMIN','MANAGER','ACCOUNTANT','OWNER','WAREHOUSE','COURIER','VENDOR');--> statement-breakpoint
UPDATE `order_events` SET `actor_role` = 'AGENT' WHERE `actor_role` = 'DEALER';--> statement-breakpoint
ALTER TABLE `order_events` MODIFY COLUMN `actor_role` enum('AGENT','ADMIN','MANAGER','ACCOUNTANT','OWNER','WAREHOUSE','COURIER','VENDOR');--> statement-breakpoint
ALTER TABLE `orders` MODIFY COLUMN `address_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `addresses` ADD `shop_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `shop_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD `shop_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD `agent_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD `source` enum('AGENT','ADMIN') DEFAULT 'AGENT' NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `created_lat` decimal(9,6);--> statement-breakpoint
ALTER TABLE `orders` ADD `created_lng` decimal(9,6);--> statement-breakpoint
ALTER TABLE `orders` ADD `created_distance_m` int;--> statement-breakpoint
ALTER TABLE `orders` ADD `offline_created_at` datetime(3);--> statement-breakpoint
ALTER TABLE `orders` ADD `receipt_code` char(10);--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_receipt_code_unique` UNIQUE(`receipt_code`);--> statement-breakpoint
-- v2: dealers → shops (id saqlanadi, shuning uchun shop_id = dealer_id)
INSERT INTO `shops` (`id`, `public_id`, `name`, `owner_full_name`, `owner_phone`, `address_text`, `region`, `district`, `inn`, `price_list_id`, `credit_limit`, `balance`, `min_order_amount`, `status`, `notes`, `created_at`, `updated_at`, `deleted_at`)
SELECT `id`, `public_id`, `company_name`, `contact_name`, `contact_phone`, CONCAT(`region`, ', ', `district`), `region`, `district`, `inn`, `price_list_id`, `credit_limit`, `balance`, `min_order_amount`, IF(`status` = 'BLOCKED', 'BLOCKED', 'ACTIVE'), `notes`, `created_at`, `updated_at`, `deleted_at` FROM `dealers`;--> statement-breakpoint
-- Asosiy manzil va koordinata: dealerning standart (yoki birinchi) manzilidan
UPDATE `shops` `sh` JOIN `addresses` `a` ON `a`.`id` = (SELECT `a2`.`id` FROM `addresses` `a2` WHERE `a2`.`dealer_id` = `sh`.`id` ORDER BY `a2`.`is_default` DESC, `a2`.`id` LIMIT 1) SET `sh`.`address_text` = `a`.`address_text`, `sh`.`landmark` = `a`.`landmark`, `sh`.`lat` = `a`.`lat`, `sh`.`lng` = `a`.`lng`, `sh`.`geo_precision` = 'manual';--> statement-breakpoint
UPDATE `addresses` SET `shop_id` = `dealer_id`;--> statement-breakpoint
UPDATE `ledger_entries` SET `shop_id` = `dealer_id`;--> statement-breakpoint
UPDATE `orders` SET `shop_id` = `dealer_id`, `source` = 'AGENT';--> statement-breakpoint
ALTER TABLE `addresses` MODIFY COLUMN `shop_id` bigint unsigned NOT NULL;--> statement-breakpoint
ALTER TABLE `ledger_entries` MODIFY COLUMN `shop_id` bigint unsigned NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` MODIFY COLUMN `shop_id` bigint unsigned NOT NULL;--> statement-breakpoint
ALTER TABLE `shops` ADD CONSTRAINT `shops_price_list_id_price_lists_id_fk` FOREIGN KEY (`price_list_id`) REFERENCES `price_lists`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shops` ADD CONSTRAINT `shops_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shops` ADD CONSTRAINT `shops_assigned_agent_id_users_id_fk` FOREIGN KEY (`assigned_agent_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `shops_lat_lng_idx` ON `shops` (`lat`,`lng`);--> statement-breakpoint
CREATE INDEX `shops_owner_phone_idx` ON `shops` (`owner_phone`);--> statement-breakpoint
CREATE INDEX `shops_status_idx` ON `shops` (`status`);--> statement-breakpoint
CREATE INDEX `shops_district_idx` ON `shops` (`region`,`district`);--> statement-breakpoint
CREATE INDEX `shops_price_list_idx` ON `shops` (`price_list_id`);--> statement-breakpoint
CREATE INDEX `shops_created_by_idx` ON `shops` (`created_by`);--> statement-breakpoint
CREATE INDEX `shops_agent_idx` ON `shops` (`assigned_agent_id`);--> statement-breakpoint
ALTER TABLE `addresses` ADD CONSTRAINT `addresses_shop_id_shops_id_fk` FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_shop_id_shops_id_fk` FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_shop_id_shops_id_fk` FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_agent_id_users_id_fk` FOREIGN KEY (`agent_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `addresses_shop_idx` ON `addresses` (`shop_id`);--> statement-breakpoint
CREATE INDEX `ledger_entries_shop_created_idx` ON `ledger_entries` (`shop_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_shop_created_idx` ON `orders` (`shop_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_agent_created_idx` ON `orders` (`agent_id`,`created_at`);
--> statement-breakpoint
-- Qidiruv: nom va egasi (docs/00 §6)
CREATE FULLTEXT INDEX `shops_name_owner_ft` ON `shops` (`name`,`owner_full_name`);--> statement-breakpoint
-- v2 sozlamalari (mavjud bo'lsa — tegilmaydi)
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES ('require_admin_confirmation', CAST('false' AS JSON)), ('agent_can_see_all_shops', CAST('true' AS JSON)), ('order_far_from_shop_m', CAST('300' AS JSON)), ('receipt_enabled_agent', CAST('false' AS JSON)), ('receipt_enabled_courier', CAST('false' AS JSON)), ('receipt_footer_text', CAST('"Rahmat!"' AS JSON));
