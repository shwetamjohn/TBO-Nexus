-- Production PostgreSQL + PostGIS schema for TBO Nexus
-- Mirrors the Unified Inventory Database layer in the system architecture.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE canonical_properties (
  canonical_id        TEXT PRIMARY KEY,
  canonical_name      TEXT NOT NULL,
  normalized_name     TEXT NOT NULL,
  city                TEXT NOT NULL,
  country             TEXT NOT NULL,
  address_line        TEXT NOT NULL,
  postal_code         TEXT,
  star_rating         NUMERIC(2, 1) NOT NULL,
  property_type       TEXT NOT NULL DEFAULT 'Hotel',
  location            GEOGRAPHY(Point, 4326) NOT NULL,
  amenities           JSONB NOT NULL DEFAULT '[]'::jsonb,
  description         TEXT NOT NULL,
  image_url           TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_canonical_location ON canonical_properties USING GIST (location);
CREATE INDEX idx_canonical_city ON canonical_properties (LOWER(city));
CREATE INDEX idx_canonical_name_trgm ON canonical_properties USING GIN (normalized_name gin_trgm_ops);

CREATE TABLE supplier_records (
  record_id           TEXT PRIMARY KEY,
  supplier            TEXT NOT NULL CHECK (supplier IN ('Hotelbeds', 'WebBeds', 'DidaTravel')),
  supplier_hotel_code TEXT NOT NULL,
  canonical_id        TEXT REFERENCES canonical_properties(canonical_id) ON DELETE SET NULL,
  raw_name            TEXT NOT NULL,
  normalized_name     TEXT NOT NULL,
  raw_address         TEXT NOT NULL,
  normalized_address  TEXT NOT NULL,
  city                TEXT NOT NULL,
  country             TEXT NOT NULL,
  postal_code         TEXT,
  phone               TEXT,
  star_rating         NUMERIC(2, 1) NOT NULL,
  property_type       TEXT NOT NULL DEFAULT 'Hotel',
  latitude            DOUBLE PRECISION NOT NULL,
  longitude           DOUBLE PRECISION NOT NULL,
  location            GEOGRAPHY(Point, 4326) NOT NULL,
  raw_amenities       JSONB NOT NULL DEFAULT '[]'::jsonb,
  normalized_amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_payload         JSONB NOT NULL,
  ingested_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (supplier, supplier_hotel_code)
);

CREATE INDEX idx_supplier_location ON supplier_records USING GIST (location);
CREATE INDEX idx_supplier_canonical ON supplier_records (canonical_id);

CREATE TABLE supplier_offers (
  offer_id            TEXT PRIMARY KEY,
  record_id           TEXT NOT NULL REFERENCES supplier_records(record_id) ON DELETE CASCADE,
  canonical_id        TEXT NOT NULL REFERENCES canonical_properties(canonical_id) ON DELETE CASCADE,
  supplier            TEXT NOT NULL,
  raw_room_type       TEXT NOT NULL,
  room_tier           TEXT NOT NULL,
  raw_meal_plan       TEXT NOT NULL,
  meal_plan_code      TEXT NOT NULL CHECK (meal_plan_code IN ('RO', 'BB', 'HB', 'FB', 'AI')),
  cancellation_type   TEXT NOT NULL CHECK (cancellation_type IN ('FREE_CANCELLATION', 'NON_REFUNDABLE', 'PARTIAL')),
  cancellation_label  TEXT NOT NULL,
  free_cancel_until   TIMESTAMPTZ,
  currency            TEXT NOT NULL DEFAULT 'INR',
  base_price          INTEGER NOT NULL,
  taxes_and_fees      INTEGER NOT NULL,
  total_price         INTEGER NOT NULL,
  availability        TEXT NOT NULL CHECK (availability IN ('Available', 'Limited', 'Sold Out')),
  rooms_left          INTEGER NOT NULL DEFAULT 5,
  revalidated_at      TIMESTAMPTZ
);

CREATE INDEX idx_offers_canonical ON supplier_offers (canonical_id, total_price);

CREATE TABLE match_decisions (
  review_id           TEXT PRIMARY KEY,
  left_record_id      TEXT NOT NULL REFERENCES supplier_records(record_id),
  right_record_id     TEXT NOT NULL REFERENCES supplier_records(record_id),
  proposed_canonical_id TEXT,
  confidence_score    NUMERIC(5, 4) NOT NULL,
  tier                TEXT NOT NULL CHECK (tier IN ('HIGH', 'MEDIUM', 'LOW')),
  status              TEXT NOT NULL CHECK (status IN ('AUTO_LINKED', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SEPARATE')),
  score_breakdown     JSONB NOT NULL,
  contradictions      JSONB NOT NULL DEFAULT '[]'::jsonb,
  llm_verdict         JSONB,
  reviewed_by         TEXT,
  review_note         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at         TIMESTAMPTZ
);

CREATE TABLE override_rules (
  rule_id             TEXT PRIMARY KEY,
  left_key            TEXT NOT NULL,
  right_key           TEXT NOT NULL,
  action              TEXT NOT NULL CHECK (action IN ('FORCE_LINK', 'FORCE_SEPARATE')),
  reason              TEXT NOT NULL,
  created_by          TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bookings (
  booking_id          TEXT PRIMARY KEY,
  voucher_code        TEXT UNIQUE NOT NULL,
  canonical_id        TEXT NOT NULL REFERENCES canonical_properties(canonical_id),
  offer_id            TEXT NOT NULL REFERENCES supplier_offers(offer_id),
  supplier            TEXT NOT NULL,
  guest_name          TEXT NOT NULL,
  check_in            DATE NOT NULL,
  check_out           DATE NOT NULL,
  rooms               INTEGER NOT NULL,
  adults              INTEGER NOT NULL,
  children            INTEGER NOT NULL DEFAULT 0,
  total_paid          INTEGER NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'MODIFIED', 'CANCELLED', 'DISRUPTED')),
  add_ons             JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
