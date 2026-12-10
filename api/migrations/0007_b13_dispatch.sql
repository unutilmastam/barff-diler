ALTER TABLE `delivery_trips` ADD `public_id` char(26) NOT NULL;--> statement-breakpoint
ALTER TABLE `delivery_trips` ADD CONSTRAINT `delivery_trips_public_id_unique` UNIQUE(`public_id`);