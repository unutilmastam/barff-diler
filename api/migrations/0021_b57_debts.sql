CREATE TABLE `debt_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`shop_id` bigint unsigned NOT NULL,
	`order_id` bigint unsigned,
	`type` enum('EXTEND') NOT NULL,
	`due_from` date,
	`due_to` date,
	`note` varchar(255),
	`created_by` bigint unsigned NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `debt_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `activity_log` MODIFY COLUMN `action` enum('ORDER_CREATED','ORDER_EDITED','ORDER_CANCELLED','ORDER_CONTINUED','SHOP_CREATED','SHOP_UPDATED','PICK_STARTED','PICK_DONE','COURIER_ASSIGNED','DELIVERED','FAILED','PAYMENT_RECEIVED','DEBT_EXTENDED','RECEIPT_GIVEN','LOGIN','SHIFT_START','SHIFT_END') NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `debt_due_on` date;--> statement-breakpoint
ALTER TABLE `debt_events` ADD CONSTRAINT `debt_events_shop_id_shops_id_fk` FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `debt_events` ADD CONSTRAINT `debt_events_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `debt_events` ADD CONSTRAINT `debt_events_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `debt_events_shop_created_idx` ON `debt_events` (`shop_id`,`created_at`);