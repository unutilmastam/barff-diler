CREATE TABLE `staff_debts` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`amount` bigint NOT NULL,
	`paid` bigint NOT NULL DEFAULT 0,
	`note` varchar(255) NOT NULL,
	`trip_id` bigint unsigned,
	`handover_id` bigint unsigned,
	`settled_at` datetime(3),
	`created_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `staff_debts_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_debts_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
CREATE TABLE `staff_handovers` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`user_id` bigint unsigned NOT NULL,
	`expected` bigint NOT NULL,
	`counted` bigint NOT NULL,
	`note` varchar(255),
	`created_by` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `staff_handovers_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_handovers_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
ALTER TABLE `ledger_entries` ADD `handover_id` bigint unsigned;--> statement-breakpoint
ALTER TABLE `staff_debts` ADD CONSTRAINT `staff_debts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_debts` ADD CONSTRAINT `staff_debts_trip_id_delivery_trips_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `delivery_trips`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_debts` ADD CONSTRAINT `staff_debts_handover_id_staff_handovers_id_fk` FOREIGN KEY (`handover_id`) REFERENCES `staff_handovers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_debts` ADD CONSTRAINT `staff_debts_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_handovers` ADD CONSTRAINT `staff_handovers_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_handovers` ADD CONSTRAINT `staff_handovers_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `staff_debts_user_idx` ON `staff_debts` (`user_id`,`settled_at`);--> statement-breakpoint
CREATE INDEX `staff_handovers_user_idx` ON `staff_handovers` (`user_id`);--> statement-breakpoint
CREATE INDEX `ledger_entries_held_idx` ON `ledger_entries` (`created_by`,`handover_id`);