// Middleware that stands in front of routes and decides who gets through.
// Authentication is "who are you?". Authorisation is "what may you do?".
const crypto = require("node:crypto");

// Not logged in: go and log in.
function mustBeLoggedIn(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.redirect("/log-in");
}

// Logged in already: the sign up and log in pages have nothing for you.
function mustBeLoggedOut(req, res, next) {
  if (!req.isAuthenticated()) return next();
  res.redirect("/");
}

// Logged in or not, only an admin may pass. The check is here on the
// server. Hiding the delete button is not protection.
function mustBeAdmin(req, res, next) {
  if (req.isAuthenticated() && req.user.isAdmin) return next();
  res.status(403).render("error", { title: "Not allowed", message: "Only an admin can do that." });
}

// Compares a typed passcode with the real one in the same time whatever was
// typed. === stops at the first wrong character, which leaks a little.
function samePasscode(given, expected) {
  if (!expected) return false; // no passcode configured: nobody gets in
  const hash = (text) => crypto.createHash("sha256").update(String(text)).digest();
  return crypto.timingSafeEqual(hash(given), hash(expected));
}

module.exports = { mustBeLoggedIn, mustBeLoggedOut, mustBeAdmin, samePasscode };
