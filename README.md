# Members Only

A clubhouse built with Express, Passport and PostgreSQL for
[The Odin Project](https://www.theodinproject.com/lessons/node-path-nodejs-members-only).

![The clubhouse page listing three messages with their authors hidden](docs/screenshot.jpg)

Anyone can read the messages. Only members can see who wrote each one, and
when. Only admins can delete.

## Who can do what

| | Visitor | Signed up | Member | Admin |
| --- | --- | --- | --- | --- |
| Read messages | Yes | Yes | Yes | Yes |
| Write a message | | Yes | Yes | Yes |
| See authors and dates | | | Yes | Yes |
| Delete a message | | | | Yes |

Signing up does not make you a member. A signed up user joins by giving the
club passcode on `/join`, and becomes an admin by giving the admin passcode
on `/admin`.

## The data

| Table | Columns |
| --- | --- |
| `users` | `id`, `first_name`, `last_name`, `email` (unique, ignoring capitals), `password_hash`, `is_member`, `is_admin` |
| `messages` | `id`, `title`, `body`, `created_at`, `author_id` |
| `session` | The logged in sessions, kept by `connect-pg-simple` |

One user writes many messages.

## How it keeps things safe

- Passwords are stored as bcrypt hashes, never as text.
- A non-member's page is built from a query that does not select the author
  or the date, so they cannot leak into the HTML.
- Every permission is checked on the server by a guard in front of the route.
  Hiding a button is not the protection.
- A wrong password and an unknown email get the same answer.
- The session cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` when
  `NODE_ENV` is `production`.
- Sessions are rows in the database, so logins survive a restart.
- Logging out and deleting are POSTs.

## Running it

It needs a PostgreSQL server.

```sh
npm install
createdb members_only
cp .env.sample .env    # then fill it in
npm run seed           # makes the tables and three made up members, run it once
npm run dev            # http://localhost:3000
npm test               # 25 tests, in a database of their own that is dropped after
```

## Environment variables

| Name | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Yes | `postgresql://role:password@host:5432/database` |
| `SESSION_SECRET` | Yes | A long random string that signs the session cookie |
| `MEMBER_PASSCODE` | To let anyone join | What a user types on `/join` |
| `ADMIN_PASSCODE` | To let anyone become an admin | What a user types on `/admin` |
| `NODE_ENV` | On a host | Set to `production` so the cookie is HTTPS only |
| `PORT` | No | Port to listen on. 3000 by default. |

## How it is laid out

| Path | Job |
| --- | --- |
| `app.js` | Builds the Express app: session, Passport, routes |
| `auth/passport.js` | The login strategy and what goes in the session |
| `auth/guards.js` | Middleware that decides who may use a route |
| `routes/router.js` | Every route with its guard |
| `controllers/` | Sign up and log in, the two passcode pages, messages |
| `db/schema.sql` | The tables |
| `db/queries.js` | Every SQL statement |
| `db/populatedb.js` | Creates the tables and seeds them. Takes a database address |
| `views/` | EJS templates |

## Deploying

Set every variable above in the host's settings. The start command is
`npm start`. Seed the hosted database once, from your own machine:

```sh
node db/populatedb.js <the hosted database's address>
```
