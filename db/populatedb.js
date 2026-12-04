#! /usr/bin/env node
// Creates the tables and adds a few made up members and messages. Run it
// once for each database:
//
//   node db/populatedb.js <database-url>
const { Client } = require("pg");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const SCHEMA = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

// Made up people. Nobody can log in as them: each gets a random password
// that is hashed and then thrown away.
const PEOPLE = [
  { first: "Lerato", last: "Mokoena", email: "lerato@example.com" },
  { first: "Pieter", last: "van Wyk", email: "pieter@example.com" },
  { first: "Aisha", last: "Patel", email: "aisha@example.com" },
];

const MESSAGES = [
  { email: "lerato@example.com", title: "The fire is lit", body: "Somebody left the good wood by the back door. Thank you, whoever you are." },
  { email: "pieter@example.com", title: "A confession", body: "I am the one who finished the koeksisters at the last meeting." },
  { email: "aisha@example.com", title: "Meeting moved", body: "Thursday, not Wednesday. Same place. Bring a chair." },
];

async function connect(connectionString, work) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

const createTables = (connectionString) => connect(connectionString, (client) => client.query(SCHEMA));

const populate = (connectionString) =>
  connect(connectionString, async (client) => {
    await client.query(SCHEMA);
    for (const person of PEOPLE) {
      const hash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
      await client.query(
        `INSERT INTO users (first_name, last_name, email, password_hash, is_member)
         VALUES ($1, $2, $3, $4, true) ON CONFLICT DO NOTHING`,
        [person.first, person.last, person.email, hash],
      );
    }
    for (const message of MESSAGES) {
      await client.query(
        `INSERT INTO messages (title, body, author_id)
         SELECT $1, $2, id FROM users WHERE lower(email) = $3`,
        [message.title, message.body, message.email],
      );
    }
  });

if (require.main === module) {
  const connectionString = process.argv[2] ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("usage: node db/populatedb.js <database-url>");
    process.exit(1);
  }
  console.log("seeding...");
  populate(connectionString).then(
    () => console.log("done"),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}

module.exports = { createTables, populate };
