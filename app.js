// Members Only: a clubhouse where anyone can read the messages, but only
// members can see who wrote them.
// Run with: npm run dev   (see the README for the environment variables)
const express = require("express");
const session = require("express-session");
const connectPgSimple = require("connect-pg-simple");
const path = require("node:path");
const { makeQueries } = require("./db/queries");
const { makePassport } = require("./auth/passport");
const { makeAuthController } = require("./controllers/authController");
const { makeClubController } = require("./controllers/clubController");
const { makeMessageController } = require("./controllers/messageController");
const { makeRouter } = require("./routes/router");

const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short" });

function createApp({
  pool,
  sessionSecret = process.env.SESSION_SECRET,
  memberPasscode = process.env.MEMBER_PASSCODE,
  adminPasscode = process.env.ADMIN_PASSCODE,
  production = process.env.NODE_ENV === "production",
  saltRounds,
  pruneSessionInterval,
  log = console.error,
}) {
  if (!sessionSecret) throw new Error("SESSION_SECRET is not set. Copy .env.sample to .env and fill it in.");

  const app = express();
  const db = makeQueries(pool);
  const passport = makePassport(db);

  app.set("views", path.join(__dirname, "views"));
  app.set("view engine", "ejs");
  // A host puts a proxy in front of the app. This lets Express see that the
  // visitor's own connection was HTTPS, which secure cookies need.
  if (production) app.set("trust proxy", 1);

  app.locals.formatDate = (date) => dateFormat.format(date);

  app.use(express.static(path.join(__dirname, "public")));

  // Order matters from here: session, then Passport, then everything that
  // wants to know who the user is.
  const PgStore = connectPgSimple(session);
  app.use(
    session({
      // Sessions live in the database, so logins survive a restart. The
      // default store keeps them in memory and is not meant for real use.
      store: new PgStore({ pool, tableName: "session", pruneSessionInterval }),
      secret: sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        maxAge: ONE_WEEK,
        httpOnly: true, // page scripts cannot read the cookie
        sameSite: "lax", // other sites' forms cannot send it with a POST
        secure: production, // HTTPS only, once deployed
      },
    }),
  );
  app.use(passport.session());
  app.use(express.urlencoded({ extended: false }));
  app.use((req, res, next) => {
    res.locals.currentUser = req.user;
    next();
  });

  app.use(
    "/",
    makeRouter({
      auth: makeAuthController(db, passport, { saltRounds }),
      club: makeClubController(db, { memberPasscode, adminPasscode }),
      messages: makeMessageController(db),
    }),
  );

  app.use((req, res) => {
    res.status(404).render("error", { title: "Page not found", message: "There is no page at that address." });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    log(err);
    res.status(500).render("error", { title: "Something went wrong", message: "The server hit a problem. Please try again." });
  });

  return app;
}

if (require.main === module) {
  const { createPool } = require("./db/pool");
  const PORT = process.env.PORT || 3000;
  createApp({ pool: createPool() }).listen(PORT, (error) => {
    if (error) throw error;
    console.log(`Members Only listening on port ${PORT}`);
  });
}

module.exports = { createApp };
