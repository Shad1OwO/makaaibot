export const SCHEMA_VERSION = 2;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS guilds (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  icon_url      TEXT,
  owner_id      TEXT,
  member_count  INTEGER NOT NULL DEFAULT 0,
  bot_present   INTEGER NOT NULL DEFAULT 0,
  joined_at     TEXT,
  last_seen_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id              TEXT PRIMARY KEY REFERENCES guilds(id) ON DELETE CASCADE,
  locale                TEXT NOT NULL DEFAULT 'en',
  timezone              TEXT NOT NULL DEFAULT 'UTC',
  mod_log_enabled       INTEGER NOT NULL DEFAULT 1,
  mod_log_channel_id    TEXT,
  dm_on_action          INTEGER NOT NULL DEFAULT 1,
  welcome_enabled       INTEGER NOT NULL DEFAULT 1,
  welcome_channel_id    TEXT,
  welcome_message       TEXT NOT NULL DEFAULT 'Welcome to {server}, {user}! Pull up a chair.',
  welcome_dm            INTEGER NOT NULL DEFAULT 0,
  autorole_enabled      INTEGER NOT NULL DEFAULT 1,
  autorole_role_ids     TEXT NOT NULL DEFAULT '[]',
  logging_enabled       INTEGER NOT NULL DEFAULT 1,
  logging_channel_id    TEXT,
  logging_events        TEXT NOT NULL DEFAULT '["member_join","member_leave","mod_action"]',
  require_reason        INTEGER NOT NULL DEFAULT 1,
  escalation_window_hours INTEGER NOT NULL DEFAULT 24,
  updated_at            TEXT NOT NULL,
  updated_by            TEXT
);

CREATE TABLE IF NOT EXISTS mod_cases (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id         TEXT NOT NULL,
  action           TEXT NOT NULL,
  target_id        TEXT NOT NULL,
  target_tag       TEXT NOT NULL,
  target_avatar_url TEXT,
  moderator_id     TEXT NOT NULL,
  moderator_tag    TEXT NOT NULL,
  reason           TEXT NOT NULL DEFAULT '',
  duration_seconds INTEGER,
  expires_at       TEXT,
  status           TEXT NOT NULL DEFAULT 'active',
  created_at       TEXT NOT NULL,
  revoked_at       TEXT,
  revoked_by       TEXT,
  source           TEXT NOT NULL DEFAULT 'panel',
  applied          INTEGER NOT NULL DEFAULT 1,
  error            TEXT
);
CREATE INDEX IF NOT EXISTS idx_cases_guild ON mod_cases(guild_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_target ON mod_cases(guild_id, target_id);
CREATE INDEX IF NOT EXISTS idx_cases_status ON mod_cases(guild_id, status);

CREATE TABLE IF NOT EXISTS automations (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id         TEXT NOT NULL,
  kind             TEXT NOT NULL,
  name             TEXT NOT NULL,
  enabled          INTEGER NOT NULL DEFAULT 1,
  config           TEXT NOT NULL,
  trigger_count    INTEGER NOT NULL DEFAULT 0,
  last_triggered_at TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_automations_guild ON automations(guild_id, kind);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id   TEXT NOT NULL,
  actor_id   TEXT NOT NULL,
  actor_tag  TEXT NOT NULL,
  action     TEXT NOT NULL,
  target     TEXT,
  detail     TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_guild ON audit_log(guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  sid             TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL,
  username        TEXT NOT NULL,
  global_name     TEXT,
  discriminator   TEXT NOT NULL DEFAULT '0',
  avatar_url      TEXT,
  access_token    TEXT,
  refresh_token   TEXT,
  token_expires_at TEXT,
  demo            INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reaction_panels (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id       TEXT NOT NULL,
  channel_id     TEXT NOT NULL,
  message_id     TEXT,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  mode           TEXT NOT NULL DEFAULT 'multiple',
  color          INTEGER NOT NULL DEFAULT 15978135,
  require_role_id TEXT,
  enabled        INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  posted_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_reaction_panels_guild ON reaction_panels(guild_id);

CREATE TABLE IF NOT EXISTS reaction_entries (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  panel_id  INTEGER NOT NULL REFERENCES reaction_panels(id) ON DELETE CASCADE,
  emoji     TEXT NOT NULL,
  role_id   TEXT NOT NULL,
  label     TEXT NOT NULL DEFAULT '',
  position  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_reaction_entries_panel ON reaction_entries(panel_id, position);

CREATE TABLE IF NOT EXISTS activity_daily (
  guild_id TEXT NOT NULL,
  date     TEXT NOT NULL,
  joins    INTEGER NOT NULL DEFAULT 0,
  leaves   INTEGER NOT NULL DEFAULT 0,
  cases    INTEGER NOT NULL DEFAULT 0,
  messages INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, date)
);
`;
