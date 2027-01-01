-- B70: limiti 0 bo'lgan (va admin qarzni yopmagan) magazinlarga standart 2 000 000 so'm qarz limiti.
UPDATE `shops` SET `credit_limit` = 2000000 WHERE `credit_limit` = 0 AND `credit_blocked` = false AND `deleted_at` IS NULL;
