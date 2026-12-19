CREATE TABLE `doc_counters` (
	`name` varchar(32) NOT NULL,
	`seq` int unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `doc_counters_name` PRIMARY KEY(`name`)
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `invoice_no` int unsigned;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_invoice_no_unique` UNIQUE(`invoice_no`);--> statement-breakpoint
SET @barff_inv := 0;--> statement-breakpoint
UPDATE `orders` SET `invoice_no` = (@barff_inv := @barff_inv + 1) ORDER BY `created_at`, `id`;--> statement-breakpoint
INSERT INTO `doc_counters` (`name`, `seq`) SELECT 'invoice', COALESCE(MAX(`invoice_no`), 0) FROM `orders`;
