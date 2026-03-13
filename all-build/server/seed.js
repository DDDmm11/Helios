const db = require('./db');
const { v4: uuidv4 } = require('uuid');

const users = [
  { id: uuidv4(), email: 'alice@company.com', password: 'pass123', display_name: 'Alice Chen', role: 'Employee', department: 'Marketing', country: 'CN' },
  { id: uuidv4(), email: 'bob@company.com', password: 'pass123', display_name: 'Bob Smith', role: 'Employee', department: 'IT', country: 'US' },
  { id: uuidv4(), email: 'carol@company.com', password: 'pass123', display_name: 'Carol Manager', role: 'Approver', department: 'Management', country: 'US' },
  { id: uuidv4(), email: 'dave@company.com', password: 'pass123', display_name: 'Dave Finance', role: 'Finance', department: 'Finance', country: 'FR' },
  { id: uuidv4(), email: 'admin@company.com', password: 'pass123', display_name: 'System Admin', role: 'Admin', department: 'IT', country: 'US' },
];

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (id, email, password, display_name, role, department, country)
  VALUES (@id, @email, @password, @display_name, @role, @department, @country)
`);

const insertMany = db.transaction((items) => {
  for (const item of items) insertUser.run(item);
});

insertMany(users);
console.log('Seeded', users.length, 'users');
console.log('Credentials: any user email above with password "pass123"');
