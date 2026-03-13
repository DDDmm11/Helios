const express = require('express');
const router = express.Router();
const db = require('../db');

function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const userId = token.replace('token-', '');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(401).json({ error: 'Invalid token' });
  req.user = user;
  next();
}

router.get('/', authenticate, (req, res) => {
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only admins can list users' });
  }
  const users = db.prepare(
    'SELECT id, email, display_name, role, department, country, language FROM users ORDER BY display_name'
  ).all();
  res.json(users);
});

module.exports = router;
