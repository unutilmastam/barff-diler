ALTER TABLE `users` MODIFY COLUMN `phone` varchar(16);--> statement-breakpoint
ALTER TABLE `users` ADD `login` varchar(32);--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_login_unique` UNIQUE(`login`);