-- Коммерческие предложения по проектам (ЛР №6–7).
-- Цена фиксируется на дату выдачи, предложение действует до valid_until.

BEGIN;

CREATE TABLE offers (
    id                UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    -- RESTRICT: проект, по которому выдано предложение, нельзя удалить незаметно.
    project_id        UUID           NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
    configuration_key VARCHAR(40)    NOT NULL DEFAULT 'recommended',
    total_price       NUMERIC(12, 2) NOT NULL,
    status            VARCHAR(20)    NOT NULL DEFAULT 'active',
    valid_until       TIMESTAMPTZ    NOT NULL,
    created_at        TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT chk_offers_price CHECK (total_price > 0),
    CONSTRAINT chk_offers_status CHECK (status IN ('active', 'cancelled', 'expired')),
    CONSTRAINT chk_offers_validity CHECK (valid_until > created_at)
);

-- Индекс по внешнему ключу и для списка предложений проекта.
CREATE INDEX idx_offers_project_created ON offers (project_id, created_at);

-- Не больше одного действующего предложения на проект. Ограничение в самой базе
-- защищает от гонки «проверка — действие» при одновременных запросах.
CREATE UNIQUE INDEX uq_offers_active_project ON offers (project_id) WHERE status = 'active';

COMMIT;
