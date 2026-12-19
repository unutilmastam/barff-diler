CREATE TABLE `shortage_reports` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`public_id` char(26) NOT NULL,
	`created_by` bigint unsigned NOT NULL,
	`items` json NOT NULL,
	`note` varchar(1000),
	`status` enum('NEW','SEEN') NOT NULL DEFAULT 'NEW',
	`seen_by` bigint unsigned,
	`seen_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `shortage_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `shortage_reports_public_id_unique` UNIQUE(`public_id`)
);
--> statement-breakpoint
ALTER TABLE `shortage_reports` ADD CONSTRAINT `shortage_reports_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shortage_reports` ADD CONSTRAINT `shortage_reports_seen_by_users_id_fk` FOREIGN KEY (`seen_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `shortage_reports_status_created_idx` ON `shortage_reports` (`status`,`created_at`);