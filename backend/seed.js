// Creates the admin account and one starter user per department.
// Run:  npm run seed
// To change the admin password later:  npm run seed -- --reset-admin
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DEFAULT_PASSWORD = process.env.DEFAULT_USER_PASSWORD || 'bel@123';
const resetAdmin = process.argv.includes('--reset-admin');

// department name -> starter login name
const STARTER_USERS = {
  'MS/NS1': 'ms_ns1',
  'QA': 'qa',
  'PMG': 'pmg',
  'D&E-CS': 'de_cs',
  'D&E-SS': 'de_ss',
  'Finance': 'finance',
};

(async () => {
  try {
    if (ADMIN_PASSWORD.length < 8) {
      console.error('ERROR: set ADMIN_PASSWORD (at least 8 characters) in backend/.env first.');
      process.exit(1);
    }

    console.log(`Admin password from .env has ${ADMIN_PASSWORD.length} characters (if this is fewer than you typed, wrap it in "double quotes" in .env).`);

    // ----- admin (only one allowed) -----
    const [admins] = await db.query("SELECT id, username FROM users WHERE role = 'admin'");
    if (admins.length === 0) {
      const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await db.query(
        "INSERT INTO users (username, password_hash, role, department_id) VALUES (?, ?, 'admin', NULL)",
        [ADMIN_USERNAME, hash]
      );
      console.log(`Admin created  ->  login name: ${ADMIN_USERNAME}`);
    } else if (resetAdmin) {
      const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, admins[0].id]);
      console.log(`Admin password updated for "${admins[0].username}".`);
    } else {
      console.log(`Admin "${admins[0].username}" already exists (use --reset-admin to change the password).`);
    }

    // ----- starter users -----
    const [depts] = await db.query('SELECT id, name FROM departments');
    const defaultHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
    for (const d of depts) {
      const username = STARTER_USERS[d.name];
      if (!username) continue;
      const [exists] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
      if (exists.length) continue;
      await db.query(
        "INSERT INTO users (username, password_hash, role, department_id) VALUES (?, ?, 'user', ?)",
        [username, defaultHash, d.id]
      );
      console.log(`User created   ->  ${username}  (${d.name})  password: ${DEFAULT_PASSWORD}`);
    }
    console.log('Seed finished.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
