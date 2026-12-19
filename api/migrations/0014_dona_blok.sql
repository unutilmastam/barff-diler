ALTER TABLE `order_items` ADD `qty_loose` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `picked_loose` int;--> statement-breakpoint
-- Qoldiq blokdan donaga (SAVOLLAR #128): magazin endi istalgan dona olishi mumkin.
UPDATE `stock` s JOIN `products` p ON p.`id` = s.`product_id` SET s.`on_hand` = s.`on_hand` * GREATEST(p.`pack_size`, 1), s.`reserved` = s.`reserved` * GREATEST(p.`pack_size`, 1), s.`min_level` = s.`min_level` * GREATEST(p.`pack_size`, 1);--> statement-breakpoint
UPDATE `stock_movements` m JOIN `products` p ON p.`id` = m.`product_id` SET m.`qty` = m.`qty` * GREATEST(p.`pack_size`, 1);
