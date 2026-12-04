const { body, validationResult, matchedData } = require("express-validator");
const bcrypt = require("bcryptjs");

const SALT_ROUNDS = 10;

const validateSignUp = [
  body("firstName").trim()
    .notEmpty().withMessage("Give your first name.")
    .isLength({ max: 60 }).withMessage("A first name can be up to 60 characters."),
  body("lastName").trim()
    .notEmpty().withMessage("Give your last name.")
    .isLength({ max: 60 }).withMessage("A last name can be up to 60 characters."),
  body("email").trim()
    .isEmail().withMessage("Give a real email address, like name@example.com.")
    .isLength({ max: 255 }).withMessage("An email can be up to 255 characters.")
    .toLowerCase(),
  body("password")
    .isLength({ min: 8 }).withMessage("Choose a password of at least 8 characters.")
    // bcrypt reads only the first 72 bytes. Refuse a longer password and do
    // not quietly cut it short.
    .custom((value) => Buffer.byteLength(String(value)) <= 72).withMessage("A password can be up to 72 characters."),
  // The custom validator the brief asks for. It is given the whole request,
  // so it can compare this field with another.
  body("confirmPassword")
    .custom((value, { req }) => value === req.body.password).withMessage("The two passwords do not match."),
];

function makeAuthController(db, passport, { saltRounds = SALT_ROUNDS } = {}) {
  function signUpForm(req, res) {
    res.render("sign-up", { title: "Sign up", values: {}, errors: [] });
  }

  const signUp = [
    validateSignUp,
    async (req, res, next) => {
      // The passwords are never sent back to the page.
      const { firstName, lastName, email } = req.body ?? {};
      const refuse = (errors) => res.status(400).render("sign-up", { title: "Sign up", values: { firstName, lastName, email }, errors });

      const errors = validationResult(req).array();
      if (errors.length > 0) return refuse(errors);

      const data = matchedData(req);
      const user = await db.createUser({
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        passwordHash: await bcrypt.hash(data.password, saltRounds),
      });
      if (user === null) return refuse([{ msg: "There is already an account with that email." }]);

      // A new user is logged in straight away, but is not a member yet.
      req.login(user, (error) => (error ? next(error) : res.redirect("/join")));
    },
  ];

  function logInForm(req, res) {
    res.render("log-in", { title: "Log in", email: "", errors: [] });
  }

  // passport.authenticate with a callback, so a failed login can show the
  // form again with a 401 and the email kept.
  function logIn(req, res, next) {
    passport.authenticate("local", (error, user, info) => {
      if (error) return next(error);
      if (!user) {
        return res.status(401).render("log-in", {
          title: "Log in",
          email: String(req.body?.email ?? ""),
          errors: [{ msg: info?.message ?? "Give your email and password." }],
        });
      }
      // req.login starts a fresh session, so an old session id cannot be
      // carried over into the logged in one.
      req.login(user, (loginError) => (loginError ? next(loginError) : res.redirect("/")));
    })(req, res, next);
  }

  function logOut(req, res, next) {
    req.logout((error) => (error ? next(error) : res.redirect("/")));
  }

  return { signUpForm, signUp, logInForm, logIn, logOut };
}

module.exports = { makeAuthController };
