// Passport, set up for logging in with an email and a password.
const { Passport } = require("passport");
const LocalStrategy = require("passport-local").Strategy;
const bcrypt = require("bcryptjs");

// A real bcrypt hash of nothing in particular. When the email is unknown the
// password is compared with this, so a wrong email takes as long to refuse
// as a wrong password. Otherwise timing would tell a stranger which emails
// have accounts.
const DUMMY_HASH = bcrypt.hashSync("no such user", 10);

function makePassport(db) {
  const passport = new Passport();

  passport.use(
    // The form's field is called email, not username.
    new LocalStrategy({ usernameField: "email" }, async (email, password, done) => {
      try {
        const user = await db.getUserForLogin(email);
        const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
        // One message for both cases, for the same reason.
        if (!user || !match) return done(null, false, { message: "That email and password do not match an account." });
        const { passwordHash, ...safeUser } = user;
        return done(null, safeUser);
      } catch (error) {
        return done(error);
      }
    }),
  );

  // Only the id goes into the session. Every request looks the user up
  // again, so a change of membership shows on the very next page.
  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id, done) => {
    try {
      done(null, (await db.getUserById(id)) ?? false);
    } catch (error) {
      done(error);
    }
  });

  return passport;
}

module.exports = { makePassport };
