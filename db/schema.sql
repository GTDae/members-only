-- The models, written down first, as the brief asks.
--
--   users 1 ───< messages      a user writes many messages
--
-- A user has a first and last name, an email to log in with, a password
-- hash, and two flags: is_member and is_admin. Both start false.
-- A message has a title, some text, a timestamp and its author.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  first_name    VARCHAR ( 60 ) NOT NULL,
  last_name     VARCHAR ( 60 ) NOT NULL,
  email         VARCHAR ( 255 ) NOT NULL,
  -- A bcrypt hash. The password itself is never stored.
  password_hash VARCHAR ( 255 ) NOT NULL,
  is_member     BOOLEAN NOT NULL DEFAULT false,
  is_admin      BOOLEAN NOT NULL DEFAULT false
);

-- One account for each email, whatever the capital letters.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  title      VARCHAR ( 100 ) NOT NULL,
  body       VARCHAR ( 1000 ) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- If a user is deleted, their messages go with them.
  author_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE
);

-- Where logins are remembered. This is the table connect-pg-simple expects.
-- Sessions kept in the database survive a restart of the app.
CREATE TABLE IF NOT EXISTS session (
  sid    VARCHAR PRIMARY KEY,
  sess   JSON NOT NULL,
  expire TIMESTAMP ( 6 ) NOT NULL
);

CREATE INDEX IF NOT EXISTS session_expire ON session (expire);
