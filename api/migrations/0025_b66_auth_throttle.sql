CREATE TABLE `auth_throttle` (
	`key_hash` char(64) NOT NULL,
	`fails` int NOT NULL DEFAULT 0,
	`window_start` datetime(3) NOT NULL,
	`blocked_until` datetime(3),
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `auth_throttle_key_hash` PRIMARY KEY(`key_hash`)
);
--> statement-breakpoint
CREATE INDEX `auth_throttle_updated_idx` ON `auth_throttle` (`updated_at`);