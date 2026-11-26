-- Откат начальной схемы. Таблицы удаляются в порядке, обратном созданию:
-- сначала projects, которая ссылается на users, затем сами users.
-- Индексы и ограничения удаляются вместе со своими таблицами.

BEGIN;

DROP TABLE IF EXISTS insolation_cache;
DROP TABLE IF EXISTS batteries;
DROP TABLE IF EXISTS inverters;
DROP TABLE IF EXISTS solar_panels;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS users;

COMMIT;
