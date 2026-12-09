-- Откат: индексы и ограничения удаляются вместе с таблицей.

BEGIN;

DROP TABLE IF EXISTS offers;

COMMIT;
