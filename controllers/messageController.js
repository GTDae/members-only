const { body, validationResult, matchedData } = require("express-validator");

const validateMessage = [
  body("title").trim()
    .notEmpty().withMessage("Give the message a title.")
    .isLength({ max: 100 }).withMessage("A title can be up to 100 characters."),
  body("body").trim()
    .notEmpty().withMessage("Write a message.")
    .isLength({ max: 1000 }).withMessage("A message can be up to 1000 characters."),
];

function makeMessageController(db) {
  // The heart of the project. Who is asking decides which query runs, so a
  // non-member's page is built from rows that never held an author.
  async function listMessages(req, res) {
    const isMember = Boolean(req.user?.isMember);
    const messages = isMember ? await db.getMessagesWithAuthors() : await db.getMessagesWithoutAuthors();
    res.render("index", { title: "The clubhouse", messages, isMember });
  }

  function newMessageForm(req, res) {
    res.render("new-message", { title: "New message", values: {}, errors: [] });
  }

  const createMessage = [
    validateMessage,
    async (req, res) => {
      const errors = validationResult(req).array();
      if (errors.length > 0) {
        return res.status(400).render("new-message", { title: "New message", values: req.body, errors });
      }
      // The author is whoever is logged in. It is never read from the form,
      // or anyone could post as anyone.
      await db.createMessage({ ...matchedData(req), authorId: req.user.id });
      res.redirect("/");
    },
  ];

  async function deleteMessage(req, res) {
    const deleted = await db.deleteMessage(Number(req.params.id));
    if (!deleted) return res.status(404).render("error", { title: "Not found", message: "That message does not exist." });
    res.redirect("/");
  }

  return { listMessages, newMessageForm, createMessage, deleteMessage };
}

module.exports = { makeMessageController };
