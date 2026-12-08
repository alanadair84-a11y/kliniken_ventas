-- Kliniken CRM: esquema inicial de PostgreSQL (v1)
-- Basado en los datos que la app guarda hoy en localStorage:
--   app_vendors -> users, app_clients -> clients (+ client_phones, client_edits),
--   app_visits  -> activities
-- Los nombres de columna siguen los campos de la app (camelCase -> snake_case)
-- para que la API los traduzca sin sorpresas.

BEGIN;

CREATE TYPE user_role       AS ENUM ('Administrador', 'Jefe de Equipo', 'Vendedor');
CREATE TYPE activity_type   AS ENUM ('visit', 'call', 'task');
CREATE TYPE activity_status AS ENUM ('scheduled', 'completed', 'missed');

-- Usuarios (en la app: vendors / user)
CREATE TABLE users (
    id             BIGSERIAL PRIMARY KEY,
    name           TEXT NOT NULL,
    last_name      TEXT NOT NULL DEFAULT '',
    full_name      TEXT GENERATED ALWAYS AS (btrim(name || ' ' || last_name)) STORED,
    initials       VARCHAR(3),
    phone          TEXT,
    role           user_role NOT NULL DEFAULT 'Vendedor',
    password_hash  TEXT NOT NULL,              -- bcrypt/argon2 calculado en la API, nunca base64
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    manager_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
    legacy_id      BIGINT UNIQUE,              -- id Date.now() de localStorage, para importar
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_full_name_uq ON users (lower(btrim(name || ' ' || last_name)));

-- Clientes
CREATE TABLE clients (
    id                    BIGSERIAL PRIMARY KEY,
    name                  TEXT NOT NULL,
    email                 TEXT,
    address_street_name   TEXT,
    address_ext_num       TEXT,
    address_int_num       TEXT,
    address_neighborhood  TEXT,
    address_zip_code      VARCHAR(10),
    address_city          TEXT,
    lat                   NUMERIC(9,6),
    lng                   NUMERIC(9,6),
    notes                 TEXT,
    vendor_id             BIGINT REFERENCES users(id) ON DELETE SET NULL,   -- responsable
    transfer_to_id        BIGINT REFERENCES users(id) ON DELETE SET NULL,   -- transferStatusId (solicitud pendiente)
    odoo_partner_id       INTEGER UNIQUE,      -- res.partner en Odoo 14 (para la sincronización)
    legacy_id             BIGINT UNIQUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX clients_vendor_idx ON clients (vendor_id);
CREATE INDEX clients_name_idx   ON clients (lower(name));

-- Teléfonos de cada cliente (en la app: phones[])
CREATE TABLE client_phones (
    id         BIGSERIAL PRIMARY KEY,
    client_id  BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    phone      TEXT NOT NULL,
    position   SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (client_id, phone)
);

-- Historial de cambios de un cliente (en la app: editHistory[])
CREATE TABLE client_edits (
    id          BIGSERIAL PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    editor_id   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    editor_name TEXT,                           -- se conserva aunque el usuario se borre
    details     TEXT[] NOT NULL,
    edited_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX client_edits_client_idx ON client_edits (client_id, edited_at DESC);

-- Actividades: visitas, llamadas y tareas (en la app: visits)
CREATE TABLE activities (
    id               BIGSERIAL PRIMARY KEY,
    client_id        BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    vendor_id        BIGINT REFERENCES users(id) ON DELETE SET NULL,   -- asignado a
    created_by_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    type             activity_type   NOT NULL,
    status           activity_status NOT NULL DEFAULT 'scheduled',
    date             DATE NOT NULL,
    time             TIME,
    notes            TEXT,                       -- bitácora completa, como hoy
    details          JSONB NOT NULL DEFAULT '{}', -- campos de TASK_TEMPLATES (motivo, producto, cantidad...)
    check_in_at      TIMESTAMPTZ,
    closing_lat      NUMERIC(9,6),
    closing_lng      NUMERIC(9,6),
    closed_at        TIMESTAMPTZ,
    parent_id        BIGINT REFERENCES activities(id) ON DELETE SET NULL, -- "próximo paso" creado al cerrar otra
    odoo_event_id    INTEGER UNIQUE,             -- calendar.event / mail.activity en Odoo
    legacy_id        BIGINT UNIQUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activities_vendor_date_idx ON activities (vendor_id, date);
CREATE INDEX activities_client_idx      ON activities (client_id, date DESC);
CREATE INDEX activities_pending_idx     ON activities (date) WHERE status = 'scheduled';

-- updated_at automático
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER users_touch      BEFORE UPDATE ON users      FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER clients_touch    BEFORE UPDATE ON clients    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER activities_touch BEFORE UPDATE ON activities FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Usuario de la base para la API (sin permisos de dueño). La contraseña real se pone al crearlo:
--   CREATE ROLE kliniken_api LOGIN PASSWORD '...';
-- y después:
--   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO kliniken_api;
--   GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO kliniken_api;

COMMIT;
