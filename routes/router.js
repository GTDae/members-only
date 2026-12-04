const { Router } = require("express");
const { mustBeLoggedIn, mustBeLoggedOut, mustBeAdmin } = require("../auth/guards");

// One router, read top to bottom: the guard in front of each route says who
// may use it.
function makeRouter({ auth, club, messages }) {
  const router = Router();

  // Anyone
  router.get("/", messages.listMessages);

  // Only when logged out
  router.get("/sign-up", mustBeLoggedOut, auth.signUpForm);
  router.post("/sign-up", mustBeLoggedOut, auth.signUp);
  router.get("/log-in", mustBeLoggedOut, auth.logInForm);
  router.post("/log-in", mustBeLoggedOut, auth.logIn);

  // Only when logged in
  router.post("/log-out", mustBeLoggedIn, auth.logOut);
  router.get("/join", mustBeLoggedIn, club.joinForm);
  router.post("/join", mustBeLoggedIn, club.join);
  router.get("/admin", mustBeLoggedIn, club.adminForm);
  router.post("/admin", mustBeLoggedIn, club.becomeAdmin);
  router.get("/messages/new", mustBeLoggedIn, messages.newMessageForm);
  router.post("/messages/new", mustBeLoggedIn, messages.createMessage);

  // Only admins
  router.post("/messages/:id/delete", mustBeAdmin, messages.deleteMessage);

  return router;
}

module.exports = { makeRouter };
