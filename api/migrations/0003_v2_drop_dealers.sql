-- v2: dealer_members va dealer_applications olib tashlanadi (B21+ magazin ilovasi bilan qaytishi mumkin)
ALTER TABLE `addresses` DROP FOREIGN KEY `addresses_dealer_id_dealers_id_fk`;
--> statement-breakpoint
ALTER TABLE `ledger_entries` DROP FOREIGN KEY `ledger_entries_dealer_id_dealers_id_fk`;
--> statement-breakpoint
ALTER TABLE `orders` DROP FOREIGN KEY `orders_dealer_id_dealers_id_fk`;
--> statement-breakpoint
DROP INDEX `addresses_dealer_idx` ON `addresses`;--> statement-breakpoint
DROP INDEX `ledger_entries_dealer_created_idx` ON `ledger_entries`;--> statement-breakpoint
DROP INDEX `orders_dealer_created_idx` ON `orders`;--> statement-breakpoint
ALTER TABLE `addresses` DROP COLUMN `dealer_id`;--> statement-breakpoint
ALTER TABLE `ledger_entries` DROP COLUMN `dealer_id`;--> statement-breakpoint
ALTER TABLE `orders` DROP COLUMN `dealer_id`;--> statement-breakpoint
DROP TABLE `dealer_applications`;--> statement-breakpoint
DROP TABLE `dealer_members`;--> statement-breakpoint
DROP TABLE `dealers`;
