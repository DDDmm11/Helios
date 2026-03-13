const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'helios.db');

const fs = require('fs');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('Employee','Approver','Finance','Admin')),
    department TEXT DEFAULT 'General',
    country TEXT DEFAULT 'US',
    language TEXT DEFAULT 'en',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY,
    submitter_id TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    expense_date TEXT NOT NULL,
    category TEXT NOT NULL,
    expense_type TEXT,
    description TEXT,
    receipt_path TEXT,
    receipt_filename TEXT,
    status TEXT NOT NULL DEFAULT 'Submitted'
      CHECK(status IN ('Submitted','Approved','Rejected','Finance Review','Finance Reviewed','Paid')),
    approver_id TEXT,
    reviewed_at TEXT,
    rejection_comment TEXT,
    finance_reviewer_id TEXT,
    finance_reviewed_at TEXT,
    erp_xml_generated_at TEXT,
    payment_reference TEXT,
    submitted_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (submitter_id) REFERENCES users(id),
    FOREIGN KEY (approver_id) REFERENCES users(id),
    FOREIGN KEY (finance_reviewer_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS cash_advances (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    purpose TEXT,
    status TEXT NOT NULL DEFAULT 'Requested'
      CHECK(status IN ('Requested','Approved','Rejected','Offset','Returned')),
    approved_by TEXT,
    approved_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE INDEX IF NOT EXISTS idx_requests_submitter ON requests(submitter_id);
  CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);
  CREATE INDEX IF NOT EXISTS idx_requests_approver ON requests(approver_id);
`);

module.exports = db;
