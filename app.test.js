// These tests need the local PostgreSQL server to be running. They make a
// database of their own, use it and drop it.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { createApp } = require("./app.js");
const { createPool } = require("./db/pool");
const { createTables } = require("./db/populatedb");
const { createTestDatabase } = require("./db/testDatabase");

const MEMBER_PASSCODE = "test-member-passcode";
const ADMIN_PASSCODE = "test-admin-passcode";

let database;
let pool;
let server;
let base;
const serverErrors = [];

const start = async (options = {}) => {
  const app = createApp({
    pool,
    sessionSecret: "test-only-secret",
    memberPasscode: MEMBER_PASSCODE,
    adminPasscode: ADMIN_PASSCODE,
    production: false,
    saltRounds: 4, // quick for tests, the app's default is 10
    pruneSessionInterval: false, // no timer left running after the tests
    log: (error) => serverErrors.push(error),
    ...options,
  });
  const listening = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listening.once("listening", resolve));
  return listening;
};

before(async () => {
  database = await createTestDatabase("members_only_test");
  pool = createPool(database.connectionString);
  await createTables(database.connectionString);
  server = await start();
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await pool.end();
  await database.drop();
});

beforeEach(async () => {
  serverErrors.length = 0;
  await pool.query("TRUNCATE users, messages, session RESTART IDENTITY CASCADE");
});

// fetch keeps no cookies, so this is a tiny browser that does.
function browser(origin = base) {
  let cookie = "";
  const request = async (path, options = {}) => {
    const response = await fetch(origin + path, { redirect: "manual", ...options, headers: { ...options.headers, cookie } });
    const set = response.headers.getSetCookie();
    if (set.length > 0) cookie = set.map((line) => line.split(";")[0]).join("; ");
    return response;
  };
  const tab = {
    get: (path) => request(path),
    page: async (path) => (await request(path)).text(),
    post: (path, fields = {}) =>
      request(path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) }),
    cookie: () => cookie,
    signUp: (person) => tab.post("/sign-up", { ...person, confirmPassword: person.password }),
    logIn: (person) => tab.post("/log-in", { email: person.email, password: person.password }),
  };
  return tab;
}

const naledi = { firstName: "Naledi", lastName: "Dlamini", email: "naledi@example.com", password: "correct horse battery" };
const thabo = { firstName: "Thabo", lastName: "Nkosi", email: "thabo@example.com", password: "another long password" };
const userRow = async (email) => (await pool.query("SELECT * FROM users WHERE email = $1", [email])).rows[0];

// Someone who has signed up, and optionally joined or become an admin.
async function someone(person, { member = false, admin = false } = {}) {
  const tab = browser();
  await tab.signUp(person);
  if (member) await tab.post("/join", { passcode: MEMBER_PASSCODE });
  if (admin) await tab.post("/admin", { passcode: ADMIN_PASSCODE });
  return tab;
}

// ---------- signing up ----------

test("signing up stores a bcrypt hash, logs you in, and does not make you a member", async () => {
  const tab = browser();
  const response = await tab.signUp(naledi);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/join");

  const row = await userRow(naledi.email);
  assert.equal(row.first_name, "Naledi");
  assert.equal(row.is_member, false);
  assert.equal(row.is_admin, false);
  assert.notEqual(row.password_hash, naledi.password);
  assert.equal(await bcrypt.compare(naledi.password, row.password_hash), true);

  const home = await tab.page("/");
  assert.ok(home.includes("Not a member"));
  assert.ok(home.includes("Create a new message"));
});

test("the confirm password field must match, by a custom validator", async () => {
  const response = await browser().post("/sign-up", { ...naledi, confirmPassword: "something else entirely" });
  assert.equal(response.status, 400);
  const html = await response.text();
  assert.ok(html.includes("The two passwords do not match."));
  assert.equal(await userRow(naledi.email), undefined);
  // Names and email are kept. Passwords are never sent back.
  assert.ok(html.includes('value="Naledi"'));
  assert.ok(!html.includes(naledi.password));
});

test("sign up validates and sanitises every field", async () => {
  const response = await browser().post("/sign-up", { firstName: "  ", lastName: "", email: "not-an-email", password: "short", confirmPassword: "short" });
  assert.equal(response.status, 400);
  const html = await response.text();
  for (const message of ["Give your first name.", "Give your last name.", "Give a real email address", "at least 8 characters"]) {
    assert.ok(html.includes(message), message);
  }

  await browser().signUp({ ...naledi, firstName: "  Naledi  ", email: "  NALEDI@Example.com " });
  const row = await userRow("naledi@example.com");
  assert.equal(row.first_name, "Naledi");
});

test("one account for each email, whatever the capital letters", async () => {
  await browser().signUp(naledi);
  const response = await browser().signUp({ ...thabo, email: "Naledi@Example.COM" });
  assert.equal(response.status, 400);
  assert.ok((await response.text()).includes("There is already an account with that email."));
  assert.equal((await pool.query("SELECT 1 FROM users")).rowCount, 1);
});

test("the sign up form cannot make you a member or an admin", async () => {
  await browser().post("/sign-up", { ...naledi, confirmPassword: naledi.password, isMember: "true", isAdmin: "true", is_admin: "true" });
  const row = await userRow(naledi.email);
  assert.equal(row.is_member, false);
  assert.equal(row.is_admin, false);
});

// ---------- logging in and out ----------

test("logging in works with the right password and any capitals in the email", async () => {
  await browser().signUp(naledi);
  const tab = browser();
  const response = await tab.logIn({ ...naledi, email: "NALEDI@example.com" });
  assert.equal(response.status, 302);
  assert.match(response.headers.getSetCookie()[0], /HttpOnly/);
  assert.match(response.headers.getSetCookie()[0], /SameSite=Lax/);
  assert.ok((await tab.page("/")).includes("Naledi"));
});

test("a wrong password and an unknown email get the same answer", async () => {
  await browser().signUp(naledi);
  const wrong = await browser().logIn({ ...naledi, password: "not the password" });
  const unknown = await browser().logIn(thabo);
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  const message = "That email and password do not match an account.";
  assert.ok((await wrong.text()).includes(message));
  assert.ok((await unknown.text()).includes(message));
});

test("logging out is a POST and ends the session", async () => {
  const tab = await someone(naledi);
  assert.equal((await tab.get("/log-out")).status, 404);
  assert.equal((await tab.post("/log-out")).status, 302);
  const response = await tab.get("/messages/new");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/log-in");
});

test("sessions are rows in the database, so a restarted app still knows you", async () => {
  const tab = await someone(naledi);
  assert.equal((await pool.query("SELECT 1 FROM session")).rowCount, 1);

  const second = await start();
  try {
    const sameCookies = await fetch(`http://127.0.0.1:${second.address().port}/`, { headers: { cookie: tab.cookie() } });
    assert.ok((await sameCookies.text()).includes("Naledi"));
  } finally {
    second.close();
  }
});

test("once deployed, the session cookie is only sent over HTTPS", async () => {
  const live = await start({ production: true });
  try {
    const tab = browser(`http://127.0.0.1:${live.address().port}`);
    const response = await fetch(`http://127.0.0.1:${live.address().port}/sign-up`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Forwarded-Proto": "https" },
      body: new URLSearchParams({ ...naledi, confirmPassword: naledi.password }),
    });
    assert.match(response.headers.getSetCookie()[0], /Secure/);
    assert.ok(tab);
  } finally {
    live.close();
  }
});

// ---------- joining the club ----------

test("the club passcode makes you a member, and a wrong one does not", async () => {
  const tab = await someone(naledi);
  const wrong = await tab.post("/join", { passcode: "let me in" });
  assert.equal(wrong.status, 403);
  assert.ok((await wrong.text()).includes("That is not the club passcode."));
  assert.equal((await userRow(naledi.email)).is_member, false);

  assert.equal((await tab.post("/join", { passcode: MEMBER_PASSCODE })).status, 302);
  assert.equal((await userRow(naledi.email)).is_member, true);
  assert.ok((await tab.page("/")).includes(">Member<"));
  assert.ok((await tab.page("/join")).includes("You are already a member."));
});

test("joining, the admin page and writing a message all need a login", async () => {
  const visitor = browser();
  for (const path of ["/join", "/admin", "/messages/new"]) {
    const response = await visitor.get(path);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get("location"), "/log-in");
  }
  assert.equal((await visitor.post("/join", { passcode: MEMBER_PASSCODE })).status, 302);
  assert.equal((await visitor.post("/messages/new", { title: "Hi", body: "From nobody" })).status, 302);
  assert.equal((await pool.query("SELECT 1 FROM messages")).rowCount, 0);
});

test("with no passcode set on the server, nobody can join, even with an empty guess", async () => {
  const closed = await start({ memberPasscode: "", adminPasscode: undefined });
  try {
    const tab = browser(`http://127.0.0.1:${closed.address().port}`);
    await tab.signUp(naledi);
    assert.equal((await tab.post("/join", { passcode: "" })).status, 403);
    assert.equal((await tab.post("/admin", {})).status, 403);
    const row = await userRow(naledi.email);
    assert.equal(row.is_member, false);
    assert.equal(row.is_admin, false);
  } finally {
    closed.close();
  }
});

// ---------- messages: who sees what ----------

test("a logged in user can post a message, and it is recorded as theirs", async () => {
  const tab = await someone(naledi);
  const response = await tab.post("/messages/new", { title: "  First post  ", body: "Hello from inside.", authorId: "999" });
  assert.equal(response.status, 302);
  const { rows } = await pool.query("SELECT * FROM messages");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "First post");
  assert.equal(rows[0].author_id, (await userRow(naledi.email)).id);
  assert.ok(rows[0].created_at instanceof Date);
});

test("a message needs a title and some text", async () => {
  const tab = await someone(naledi);
  const response = await tab.post("/messages/new", { title: "", body: "   " });
  assert.equal(response.status, 400);
  const html = await response.text();
  assert.ok(html.includes("Give the message a title."));
  assert.ok(html.includes("Write a message."));
});

test("visitors and non-members see the messages but not who wrote them or when", async () => {
  const author = await someone(naledi);
  await author.post("/messages/new", { title: "A secret", body: "I know who took the tongs." });

  for (const viewer of [browser(), author, await someone(thabo)]) {
    const html = await viewer.page("/");
    assert.ok(html.includes("A secret"));
    assert.ok(html.includes("I know who took the tongs."));
    assert.ok(html.includes("Author hidden. Members only."));
    assert.ok(!html.includes("Dlamini"));
    assert.ok(!html.includes("<time"));
  }
});

test("members see the author and the date", async () => {
  const author = await someone(naledi);
  await author.post("/messages/new", { title: "A secret", body: "I know who took the tongs." });

  const member = await someone(thabo, { member: true });
  const html = await member.page("/");
  assert.ok(html.includes("By <strong>Naledi Dlamini</strong>"));
  assert.match(html, /<time datetime="\d{4}-\d\d-\d\dT/);
  assert.ok(!html.includes("Author hidden"));
});

test("the link to create a message is only shown when logged in", async () => {
  assert.ok(!(await browser().page("/")).includes("Create a new message"));
  assert.ok((await (await someone(naledi)).page("/")).includes("Create a new message"));
});

// ---------- admins ----------

test("the admin passcode makes you an admin, who is also a member", async () => {
  const tab = await someone(naledi);
  assert.equal((await tab.post("/admin", { passcode: MEMBER_PASSCODE })).status, 403);
  assert.equal((await tab.post("/admin", { passcode: ADMIN_PASSCODE })).status, 302);
  const row = await userRow(naledi.email);
  assert.equal(row.is_admin, true);
  assert.equal(row.is_member, true);
});

test("only an admin sees the delete button", async () => {
  const author = await someone(naledi, { member: true });
  await author.post("/messages/new", { title: "Keep me", body: "Please." });
  assert.ok(!(await browser().page("/")).includes("/delete"));
  assert.ok(!(await author.page("/")).includes("/delete"));
  const admin = await someone(thabo, { admin: true });
  assert.ok((await admin.page("/")).includes('action="/messages/1/delete"'));
});

test("only an admin can delete, even if someone else sends the request by hand", async () => {
  const author = await someone(naledi, { member: true });
  await author.post("/messages/new", { title: "Keep me", body: "Please." });

  assert.equal((await browser().post("/messages/1/delete")).status, 403);
  assert.equal((await author.post("/messages/1/delete")).status, 403);
  assert.equal((await pool.query("SELECT 1 FROM messages")).rowCount, 1);

  const admin = await someone(thabo, { admin: true });
  assert.equal((await admin.post("/messages/1/delete")).status, 302);
  assert.equal((await pool.query("SELECT 1 FROM messages")).rowCount, 0);
  assert.equal((await admin.post("/messages/1/delete")).status, 404);
  assert.equal((await admin.post("/messages/abc/delete")).status, 404);
});

// ---------- safety ----------

test("HTML in a name or a message is shown as text", async () => {
  const tab = await someone({ ...naledi, firstName: "<b>Naledi</b>" }, { member: true });
  await tab.post("/messages/new", { title: "<script>alert(1)</script>", body: "<img src=x onerror=alert(1)>" });
  const html = await tab.page("/");
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("&lt;b&gt;Naledi&lt;/b&gt;"));
});

test("the password hash never reaches a page or the session", async () => {
  const tab = await someone(naledi, { admin: true });
  await tab.post("/messages/new", { title: "Hi", body: "There" });
  const hash = (await userRow(naledi.email)).password_hash;
  assert.ok(!(await tab.page("/")).includes(hash));
  const { rows } = await pool.query("SELECT sess FROM session");
  assert.ok(!JSON.stringify(rows).includes(hash));
  assert.deepEqual(rows[0].sess.passport, { user: 1 });
});

test("deleting a user deletes their messages", async () => {
  const tab = await someone(naledi);
  await tab.post("/messages/new", { title: "Hi", body: "There" });
  await pool.query("DELETE FROM users");
  assert.equal((await pool.query("SELECT 1 FROM messages")).rowCount, 0);
  assert.ok((await tab.page("/")).includes("Log in"));
});

test("no test caused a server error, and unknown pages are 404s", async () => {
  assert.equal((await browser().get("/nope")).status, 404);
  assert.equal(serverErrors.length, 0);
});
