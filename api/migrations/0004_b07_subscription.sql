CREATE TABLE `subscription` (
	`id` int NOT NULL,
	`install_id` char(26) NOT NULL,
	`client_name` varchar(160) NOT NULL,
	`plan` varchar(40) NOT NULL,
	`monthly_fee` bigint NOT NULL,
	`paid_until` datetime(3) NOT NULL,
	`grace_days` tinyint unsigned NOT NULL DEFAULT 3,
	`manual_lock` boolean NOT NULL DEFAULT false,
	`lock_reason` varchar(255),
	`signature` char(64) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `subscription_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`type` enum('EXTENDED','EXPIRING','GRACE','SUSPENDED','REACTIVATED','LOCKED','UNLOCKED','FEE_CHANGED','TAMPER_DETECTED') NOT NULL,
	`meta` json,
	`actor_id` bigint unsigned,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `subscription_payments` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`amount` bigint NOT NULL,
	`months` tinyint unsigned NOT NULL,
	`method` enum('CASH','TRANSFER','CLICK','PAYME','OTHER') NOT NULL,
	`paid_at` datetime(3) NOT NULL,
	`period_from` date NOT NULL,
	`period_to` date NOT NULL,
	`note` varchar(500),
	`created_by` bigint unsigned NOT NULL,
	`receipt_file_id` varchar(120),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscription_payments_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
ALTER TABLE `subscription_events` ADD CONSTRAINT `subscription_events_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `subscription_payments_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `subscription_events_type_idx` ON `subscription_events` (`type`,`created_at`);--> statement-breakpoint
CREATE INDEX `subscription_payments_paid_idx` ON `subscription_payments` (`paid_at`);