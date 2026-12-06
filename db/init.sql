CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA core;
CREATE SCHEMA medical;
CREATE SCHEMA rescue;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA core FROM PUBLIC;
REVOKE ALL ON SCHEMA medical FROM PUBLIC;
REVOKE ALL ON SCHEMA rescue FROM PUBLIC;

\getenv core_password CORE_DB_PASSWORD
\getenv medical_password MEDICAL_DB_PASSWORD
\getenv rescue_password RESCUE_DB_PASSWORD

CREATE ROLE core_user LOGIN PASSWORD :'core_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE medical_user LOGIN PASSWORD :'medical_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE rescue_user LOGIN PASSWORD :'rescue_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

CREATE TABLE core.users (
    id uuid PRIMARY KEY,
    email text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('PUBLIC', 'SHELTER', 'MEDICAL', 'ADMIN')),
    verified boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.shelters (
    id uuid PRIMARY KEY,
    admin_user_id uuid NOT NULL REFERENCES core.users(id),
    name text NOT NULL,
    address text NOT NULL,
    location geography(Point, 4326)
);

CREATE TABLE core.species (
    id uuid PRIMARY KEY,
    name text UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.field_definitions (
    id uuid PRIMARY KEY,
    species_id uuid NOT NULL REFERENCES core.species(id),
    key text NOT NULL,
    label text NOT NULL,
    type text NOT NULL CHECK (type IN ('text', 'number', 'bool', 'enum', 'date')),
    required boolean NOT NULL DEFAULT false,
    options jsonb,
    filterable boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT true,
    version int NOT NULL DEFAULT 1,
    UNIQUE (species_id, key)
);

CREATE TABLE core.animals (
    id uuid PRIMARY KEY,
    shelter_id uuid NOT NULL REFERENCES core.shelters(id),
    species_id uuid NOT NULL REFERENCES core.species(id),
    name text NOT NULL,
    status text NOT NULL CHECK (status IN ('AVAILABLE', 'PENDING', 'ADOPTED')),
    is_cleared boolean NOT NULL DEFAULT false,
    attributes jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_animals_attributes_gin
    ON core.animals USING GIN (attributes jsonb_path_ops);

CREATE TABLE core.animal_photos (
    id uuid PRIMARY KEY,
    animal_id uuid NOT NULL REFERENCES core.animals(id),
    original_key text NOT NULL,
    thumb_key text,
    sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE core.applications (
    id uuid PRIMARY KEY,
    animal_id uuid NOT NULL REFERENCES core.animals(id),
    user_id uuid NOT NULL REFERENCES core.users(id),
    answers jsonb NOT NULL DEFAULT '{}',
    status text NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    decided_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE medical.medical_records (
    id uuid PRIMARY KEY,
    animal_id uuid NOT NULL,
    vet_id uuid NOT NULL,
    type text NOT NULL CHECK (type IN ('VACCINATION', 'TREATMENT', 'SURGERY', 'NOTE')),
    details text NOT NULL,
    record_date date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE medical.health_clearances (
    id uuid PRIMARY KEY,
    animal_id uuid NOT NULL,
    vet_id uuid NOT NULL,
    cleared boolean NOT NULL,
    issued_at timestamptz NOT NULL DEFAULT now(),
    valid_until date NOT NULL
);

CREATE TABLE medical.audit_log (
    id bigserial PRIMARY KEY,
    user_id uuid,
    role text NOT NULL,
    ip inet,
    endpoint text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('ALLOWED', 'DENIED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rescue.sos_reports (
    id uuid PRIMARY KEY,
    reporter_id uuid,
    idempotency_key text UNIQUE NOT NULL,
    location geography(Point, 4326) NOT NULL,
    description text NOT NULL,
    photo_key text,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACCEPTED', 'CLOSED')),
    accepted_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sos_location_gist
    ON rescue.sos_reports USING GIST (location);

CREATE TABLE rescue.lost_found (
    id uuid PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('LOST', 'FOUND')),
    owner_id uuid NOT NULL,
    species_id uuid NOT NULL,
    description text NOT NULL,
    location geography(Point, 4326) NOT NULL,
    photo_key text,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'RESOLVED')),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_lost_found_location_gist
    ON rescue.lost_found USING GIST (location);

CREATE TABLE rescue.kennel_capacity (
    shelter_id uuid PRIMARY KEY,
    total int NOT NULL CHECK (total >= 0),
    occupied int NOT NULL CHECK (occupied >= 0 AND occupied <= total),
    updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT USAGE ON SCHEMA core TO core_user;
GRANT USAGE ON SCHEMA public TO core_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA core TO core_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA core TO core_user;

GRANT USAGE ON SCHEMA medical TO medical_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON medical.medical_records, medical.health_clearances TO medical_user;
GRANT SELECT, INSERT ON medical.audit_log TO medical_user;
GRANT USAGE, SELECT ON SEQUENCE medical.audit_log_id_seq TO medical_user;

GRANT USAGE ON SCHEMA rescue TO rescue_user;
GRANT USAGE ON SCHEMA public TO rescue_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA rescue TO rescue_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA rescue TO rescue_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA core
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO core_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA core
    GRANT USAGE, SELECT ON SEQUENCES TO core_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA medical
    GRANT SELECT, INSERT ON TABLES TO medical_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA rescue
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rescue_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA rescue
    GRANT USAGE, SELECT ON SEQUENCES TO rescue_user;

INSERT INTO core.users (id, email, password_hash, role, verified) VALUES
    ('10000000-0000-4000-8000-000000000001', 'public@example.test', '$2b$12$duEUzXau3YtUMQq3Ejv0tODSF8hd5J63Tbfr/nU8rb9JD9kaszow2', 'PUBLIC', true),
    ('10000000-0000-4000-8000-000000000002', 'shelter@example.test', '$2b$12$duEUzXau3YtUMQq3Ejv0tODSF8hd5J63Tbfr/nU8rb9JD9kaszow2', 'SHELTER', true),
    ('10000000-0000-4000-8000-000000000003', 'medical@example.test', '$2b$12$duEUzXau3YtUMQq3Ejv0tODSF8hd5J63Tbfr/nU8rb9JD9kaszow2', 'MEDICAL', true),
    ('10000000-0000-4000-8000-000000000004', 'admin@example.test', '$2b$12$duEUzXau3YtUMQq3Ejv0tODSF8hd5J63Tbfr/nU8rb9JD9kaszow2', 'ADMIN', true);

INSERT INTO core.shelters (id, admin_user_id, name, address, location) VALUES
    ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
     'Demo City Animal Shelter', '1 Adoption Way, Demo City',
     ST_SetSRID(ST_MakePoint(31.2357, 30.0444), 4326)::geography);

INSERT INTO core.species (id, name) VALUES
    ('30000000-0000-4000-8000-000000000001', 'Dog'),
    ('30000000-0000-4000-8000-000000000002', 'Bird');

INSERT INTO core.field_definitions
    (id, species_id, key, label, type, required, options, filterable, active, version)
VALUES
    ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001',
     'breed', 'Breed', 'text', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001',
     'good_with_children', 'Good with children', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000002',
     'can_fly', 'Can fly', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000002',
     'vocalization', 'Vocalization', 'enum', false, '["quiet", "moderate", "loud"]', true, true, 1);
