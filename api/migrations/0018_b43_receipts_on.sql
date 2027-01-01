-- B43 (mijoz talabi, 2026-12-14): agent buyurtma cheki va kuryer yetkazish cheki standart yoqiq.
-- Admin Sozlamalar → Cheklar orqali istalgan vaqtda o'chira oladi.
UPDATE `settings` SET `value` = CAST('true' AS JSON) WHERE `key` IN ('receipt_enabled_agent', 'receipt_enabled_courier');--> statement-breakpoint
INSERT IGNORE INTO `settings` (`key`, `value`) VALUES ('receipt_enabled_agent', CAST('true' AS JSON)), ('receipt_enabled_courier', CAST('true' AS JSON));
