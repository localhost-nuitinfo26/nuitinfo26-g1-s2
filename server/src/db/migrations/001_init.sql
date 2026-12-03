-- La Nuit en Direct : schéma initial

CREATE TABLE IF NOT EXISTS events (
  id                BIGINT PRIMARY KEY,
  source            TEXT NOT NULL,
  type              TEXT NOT NULL,
  team              TEXT,
  actor_login       TEXT,
  actor_display     TEXT,
  repo              TEXT,
  title             TEXT NOT NULL,
  raw_summary       TEXT NOT NULL DEFAULT '',
  commentary        TEXT,
  commentary_status TEXT NOT NULL DEFAULT 'pending',
  points_team       INTEGER NOT NULL DEFAULT 0,
  points_adversary  INTEGER NOT NULL DEFAULT 0,
  is_highlight      BOOLEAN NOT NULL DEFAULT FALSE,
  hidden            BOOLEAN NOT NULL DEFAULT FALSE,
  external_id       TEXT UNIQUE,
  photo_id          BIGINT,
  meta              JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_created_at_idx ON events (created_at);

CREATE TABLE IF NOT EXISTS photos (
  id                  BIGINT PRIMARY KEY,
  event_id            BIGINT,
  status              TEXT NOT NULL DEFAULT 'pending',
  mime                TEXT NOT NULL,
  data                BYTEA,
  width               INTEGER NOT NULL DEFAULT 0,
  height              INTEGER NOT NULL DEFAULT 0,
  proposed_caption    TEXT,
  final_caption       TEXT,
  telegram_message_id BIGINT,
  telegram_chat_id    BIGINT,
  telegram_file_id    TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS objectives (
  id           BIGINT PRIMARY KEY,
  repo         TEXT NOT NULL,
  issue_number INTEGER NOT NULL,
  title        TEXT NOT NULL,
  state        TEXT NOT NULL,
  team         TEXT,
  closed_at    TIMESTAMPTZ,
  UNIQUE (repo, issue_number)
);

CREATE TABLE IF NOT EXISTS energy_log (
  id         BIGSERIAL PRIMARY KEY,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL,
  value      INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS predictions (
  id             BIGINT PRIMARY KEY,
  template_id    TEXT,
  question       TEXT NOT NULL,
  options        JSONB NOT NULL,
  status         TEXT NOT NULL,
  answer         TEXT,
  opens_at       TIMESTAMPTZ NOT NULL,
  votes_close_at TIMESTAMPTZ NOT NULL,
  closes_at      TIMESTAMPTZ NOT NULL,
  resolved_at    TIMESTAMPTZ,
  meta           JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS prediction_votes (
  prediction_id BIGINT NOT NULL,
  option        TEXT NOT NULL,
  voter_hash    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (prediction_id, voter_hash)
);

CREATE TABLE IF NOT EXISTS encouragements (
  preset_id TEXT PRIMARY KEY,
  count     INTEGER NOT NULL DEFAULT 0,
  last_at   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS final_votes (
  kind       TEXT NOT NULL,
  choice     TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, voter_hash)
);

CREATE TABLE IF NOT EXISTS reactions (
  event_id BIGINT NOT NULL,
  emoji    TEXT NOT NULL,
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, emoji)
);

CREATE TABLE IF NOT EXISTS bulletins (
  id          BIGINT PRIMARY KEY,
  hour_bucket TEXT NOT NULL UNIQUE,
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS story_state (
  id         INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  summary    TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
