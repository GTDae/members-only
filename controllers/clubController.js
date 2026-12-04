const { samePasscode } = require("../auth/guards");

// Joining the club and becoming an admin are the same idea twice: a logged
// in user types a secret passcode, and a flag on their row is switched on.
function makeClubController(db, { memberPasscode, adminPasscode }) {
  function joinForm(req, res) {
    res.render("passcode", {
      title: "Join the club",
      action: "/join",
      intro: "Members can see who wrote each message, and when. To join, give the club passcode.",
      done: req.user.isMember ? "You are already a member." : null,
      errors: [],
    });
  }

  async function join(req, res) {
    if (!samePasscode(req.body?.passcode ?? "", memberPasscode)) {
      return res.status(403).render("passcode", {
        title: "Join the club",
        action: "/join",
        intro: "Members can see who wrote each message, and when. To join, give the club passcode.",
        done: null,
        errors: [{ msg: "That is not the club passcode." }],
      });
    }
    await db.makeMember(req.user.id);
    res.redirect("/");
  }

  function adminForm(req, res) {
    res.render("passcode", {
      title: "Become an admin",
      action: "/admin",
      intro: "Admins can delete messages. To become one, give the admin passcode.",
      done: req.user.isAdmin ? "You are already an admin." : null,
      errors: [],
    });
  }

  async function becomeAdmin(req, res) {
    if (!samePasscode(req.body?.passcode ?? "", adminPasscode)) {
      return res.status(403).render("passcode", {
        title: "Become an admin",
        action: "/admin",
        intro: "Admins can delete messages. To become one, give the admin passcode.",
        done: null,
        errors: [{ msg: "That is not the admin passcode." }],
      });
    }
    await db.makeAdmin(req.user.id);
    res.redirect("/");
  }

  return { joinForm, join, adminForm, becomeAdmin };
}

module.exports = { makeClubController };
