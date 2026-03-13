const express = require('express');
const router = express.Router();
const db = require('../db');

router.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare(
    'SELECT id, email, display_name, role, department, country, language FROM users WHERE email = ? AND password = ?'
  ).get(email, password);

  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  res.json({ user, token: `token-${user.id}` });
});

router.get('/me', (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated' });

  const userId = token.replace('token-', '');
  const user = db.prepare(
    'SELECT id, email, display_name, role, department, country, language FROM users WHERE id = ?'
  ).get(userId);

  if (!user) return res.status(401).json({ error: 'Invalid token' });
  res.json({ user });
});

module.exports = router;
