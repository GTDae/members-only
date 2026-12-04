// Every SQL statement in the app. All values go in as placeholders.
const UNIQUE_VIOLATION = "23505";
const isId = (id) => Number.isSafeInteger(id) && id >= 1 && id <= 2147483647;

// What the rest of the app knows about a user. The password hash is left
// out, so it cannot end up in a view or a log by accident.
const USER_COLUMNS = `id, first_name AS "firstName", last_name AS "lastName", email,
  is_member AS "isMember", is_admin AS "isAdmin"`;

function makeQueries(pool) {
  return {
    // Returns the new user, or null when the email already has an account.
    async createUser({ firstName, lastName, email, passwordHash }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO users (first_name, last_name, email, password_hash)
           VALUES ($1, $2, $3, $4) RETURNING ${USER_COLUMNS}`,
          [firstName, lastName, email, passwordHash],
        );
        return rows[0];
      } catch (error) {
        if (error.code === UNIQUE_VIOLATION) return null;
        throw error;
      }
    },

    async getUserById(id) {
      if (!isId(id)) return undefined;
      const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
      return rows[0];
    },

    // The one query that reads the hash. Only the login strategy calls it.
    async getUserForLogin(email) {
      const { rows } = await pool.query(
        `SELECT ${USER_COLUMNS}, password_hash AS "passwordHash" FROM users WHERE lower(email) = lower($1)`,
        [email],
      );
      return rows[0];
    },

    async makeMember(id) {
      await pool.query("UPDATE users SET is_member = true WHERE id = $1", [id]);
    },

    // An admin sees everything, so an admin is a member too.
    async makeAdmin(id) {
      await pool.query("UPDATE users SET is_admin = true, is_member = true WHERE id = $1", [id]);
    },

    async createMessage({ title, body, authorId }) {
      const { rows } = await pool.query(
        "INSERT INTO messages (title, body, author_id) VALUES ($1, $2, $3) RETURNING id",
        [title, body, authorId],
      );
      return rows[0].id;
    },

    // For visitors and for users who have not joined. The author and the
    // date are not selected at all, so they cannot leak into the page.
    async getMessagesWithoutAuthors() {
      const { rows } = await pool.query("SELECT id, title, body FROM messages ORDER BY created_at DESC, id DESC");
      return rows;
    },

    // For members.
    async getMessagesWithAuthors() {
      const { rows } = await pool.query(
        `SELECT messages.id, messages.title, messages.body, messages.created_at AS "createdAt",
                users.first_name || ' ' || users.last_name AS author
           FROM messages JOIN users ON users.id = messages.author_id
          ORDER BY messages.created_at DESC, messages.id DESC`,
      );
      return rows;
    },

    async deleteMessage(id) {
      if (!isId(id)) return false;
      const { rowCount } = await pool.query("DELETE FROM messages WHERE id = $1", [id]);
      return rowCount === 1;
    },
  };
}

module.exports = { makeQueries };
