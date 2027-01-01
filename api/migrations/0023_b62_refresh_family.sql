ALTER TABLE `refresh_tokens` ADD `family_id` char(32);--> statement-breakpoint
ALTER TABLE `refresh_tokens` ADD `parent_id` bigint unsigned;--> statement-breakpoint
CREATE INDEX `refresh_tokens_family_idx` ON `refresh_tokens` (`family_id`);--> statement-breakpoint
CREATE INDEX `refresh_tokens_parent_idx` ON `refresh_tokens` (`parent_id`);