CREATE TABLE `cash_accounts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`name` varchar(80) NOT NULL,
	`type` enum('CASH','BANK','ONLINE') NOT NULL,
	`is_active` boolean NOT NULL DEFAULT true,
	`balance` bigint NOT NULL DEFAULT 0,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `cash_accounts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cash_closings` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`cash_account_id` bigint unsigned NOT NULL,
	`date` date NOT NULL,
	`opening` bigint NOT NULL,
	`total_in` bigint NOT NULL,
	`total_out` bigint NOT NULL,
	`closing` bigint NOT NULL,
	`counted` bigint NOT NULL,
	`diff` bigint NOT NULL,
	`note` varchar(255),
	`closed_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `cash_closings_id` PRIMARY KEY(`id`),
	CONSTRAINT `cash_closings_account_date_uq` UNIQUE(`cash_account_id`,`date`)
);
--> statement-breakpoint
CREATE TABLE `cash_movements` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`cash_account_id` bigint unsigned NOT NULL,
	`type` enum('IN_PAYMENT','IN_COURIER','OUT_EXPENSE','TRANSFER_IN','TRANSFER_OUT','ADJUST','REVERSAL') NOT NULL,
	`amount` bigint NOT NULL,
	`ledger_entry_id` bigint unsigned,
	`expense_id` bigint unsigned,
	`trip_id` bigint unsigned,
	`transfer_peer_id` bigint unsigned,
	`note` varchar(255),
	`created_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `cash_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `expense_categories` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`name` varchar(60) NOT NULL,
	`icon` enum('fuel','wallet','wrench','package','building','zap','megaphone','circle') NOT NULL DEFAULT 'circle',
	`is_active` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `expense_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`category_id` bigint unsigned NOT NULL,
	`cash_account_id` bigint unsigned NOT NULL,
	`amount` bigint NOT NULL,
	`spent_at` date NOT NULL,
	`note` varchar(255),
	`receipt_key` varchar(100),
	`created_by` bigint unsigned,
	`cancelled_at` datetime(3),
	`cancel_reason` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_allocations` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`ledger_entry_id` bigint unsigned NOT NULL,
	`order_id` bigint unsigned NOT NULL,
	`amount` bigint NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `payment_allocations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `ledger_entries` MODIFY COLUMN `type` enum('ORDER_DEBIT','PAYMENT_CASH','PAYMENT_TRANSFER','PAYMENT_ONLINE','ADJUSTMENT','REFUND','REVERSAL') NOT NULL;--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD `cash_counted` bigint;--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD `handover_note` varchar(255);--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD `handed_over_by` bigint unsigned;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `cash_account_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `reversal_of_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `reversed_at` datetime(3);--> statement-breakpoint
ALTER TABLE `products` ADD `cost_price` bigint;--> statement-breakpoint
ALTER TABLE `shops` ADD `credit_blocked` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `cash_closings` ADD CONSTRAINT `cash_closings_cash_account_id_cash_accounts_id_fk` FOREIGN KEY (`cash_account_id`) REFERENCES `cash_accounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_closings` ADD CONSTRAINT `cash_closings_closed_by_users_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_cash_account_id_cash_accounts_id_fk` FOREIGN KEY (`cash_account_id`) REFERENCES `cash_accounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_ledger_entry_id_ledger_entries_id_fk` FOREIGN KEY (`ledger_entry_id`) REFERENCES `ledger_entries`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_expense_id_expenses_id_fk` FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_trip_id_delivery_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `delivery_trips`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_category_id_expense_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `expense_categories`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_cash_account_id_cash_accounts_id_fk` FOREIGN KEY (`cash_account_id`) REFERENCES `cash_accounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_ledger_entry_id_ledger_entries_id_fk` FOREIGN KEY (`ledger_entry_id`) REFERENCES `ledger_entries`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `cash_movements_account_created_idx` ON `cash_movements` (`cash_account_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `cash_movements_ledger_idx` ON `cash_movements` (`ledger_entry_id`);--> statement-breakpoint
CREATE INDEX `cash_movements_trip_idx` ON `cash_movements` (`trip_id`);--> statement-breakpoint
CREATE INDEX `expenses_spent_idx` ON `expenses` (`spent_at`);--> statement-breakpoint
CREATE INDEX `expenses_category_idx` ON `expenses` (`category_id`,`spent_at`);--> statement-breakpoint
CREATE INDEX `payment_allocations_ledger_idx` ON `payment_allocations` (`ledger_entry_id`);--> statement-breakpoint
CREATE INDEX `payment_allocations_order_idx` ON `payment_allocations` (`order_id`);--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD CONSTRAINT `delivery_trips_handed_over_by_users_id_fk` FOREIGN KEY (`handed_over_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD CONSTRAINT `ledger_entries_cash_account_id_cash_accounts_id_fk` FOREIGN KEY (`cash_account_id`) REFERENCES `cash_accounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ledger_entries_type_created_idx` ON `ledger_entries` (`type`,`created_at`);--> statement-breakpoint
INSERT INTO `cash_accounts` (`name`, `type`, `sort_order`) VALUES ('Asosiy naqd kassa', 'CASH', 1), ('Bank hisob raqami', 'BANK', 2);
--> statement-breakpoint
INSERT INTO `expense_categories` (`name`, `icon`, `sort_order`) VALUES ('Yoqilg''i', 'fuel', 1), ('Kuryer ish haqi', 'wallet', 2), ('Transport ta''miri', 'wrench', 3), ('Qadoq / tara', 'package', 4), ('Ijara', 'building', 5), ('Kommunal', 'zap', 6), ('Reklama', 'megaphone', 7), ('Boshqa', 'circle', 8);
