const express = require('express');
const router = express.Router();
const db = require('../db');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(__dirname, '..', '..', 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.pdf'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and PDF files are allowed'));
    }
  }
});

function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const userId = token.replace('token-', '');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(401).json({ error: 'Invalid token' });
  req.user = user;
  next();
}

const CATEGORIES = [
  'Travel', 'Meals & Entertainment', 'Office Supplies', 'Transportation',
  'Accommodation', 'Communication', 'Training', 'Software & Subscriptions',
  'Equipment', 'Client Entertainment', 'Miscellaneous'
];

router.get('/categories', (_req, res) => {
  res.json(CATEGORIES);
});

// Submit a new reimbursement request
router.post('/', authenticate, upload.single('receipt'), (req, res) => {
  const { amount, currency, expense_date, category, description, expense_type } = req.body;

  if (!amount || !expense_date || !category) {
    return res.status(400).json({ error: 'Amount, date, and category are required' });
  }

  if (isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
    return res.status(400).json({ error: 'Amount must be a positive number' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'Receipt is required' });
  }

  if (!CATEGORIES.includes(category)) {
    return res.status(400).json({ error: 'Invalid category' });
  }

  const id = uuidv4();
  db.prepare(`
    INSERT INTO requests (id, submitter_id, amount, currency, expense_date, category, expense_type, description, receipt_path, receipt_filename)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, parseFloat(amount), currency || 'USD', expense_date, category, expense_type || null, description || null, req.file.filename, req.file.originalname);

  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
  res.status(201).json(request);
});

// Get current user's requests
router.get('/my', authenticate, (req, res) => {
  const requests = db.prepare(`
    SELECT r.*, u.display_name as submitter_name
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    WHERE r.submitter_id = ?
    ORDER BY r.submitted_at DESC
  `).all(req.user.id);
  res.json(requests);
});

// Get pending requests for approver
router.get('/pending', authenticate, (req, res) => {
  if (req.user.role !== 'Approver' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only approvers can view pending requests' });
  }
  const requests = db.prepare(`
    SELECT r.*, u.display_name as submitter_name, u.department as submitter_department
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    WHERE r.status = 'Submitted'
    ORDER BY r.submitted_at DESC
  `).all();
  res.json(requests);
});

// Get finance review queue
router.get('/finance-queue', authenticate, (req, res) => {
  if (req.user.role !== 'Finance' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only finance team can view this queue' });
  }
  const requests = db.prepare(`
    SELECT r.*, u.display_name as submitter_name, u.department as submitter_department,
           a.display_name as approver_name
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    LEFT JOIN users a ON r.approver_id = a.id
    WHERE r.status = 'Approved'
    ORDER BY r.reviewed_at DESC
  `).all();
  res.json(requests);
});

// Get all requests (admin)
router.get('/all', authenticate, (req, res) => {
  if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only admins can view all requests' });
  }
  const requests = db.prepare(`
    SELECT r.*, u.display_name as submitter_name
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    ORDER BY r.submitted_at DESC
  `).all();
  res.json(requests);
});

// Get single request
router.get('/:id', authenticate, (req, res) => {
  const request = db.prepare(`
    SELECT r.*, u.display_name as submitter_name, u.department as submitter_department, u.email as submitter_email,
           a.display_name as approver_name,
           f.display_name as finance_reviewer_name
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    LEFT JOIN users a ON r.approver_id = a.id
    LEFT JOIN users f ON r.finance_reviewer_id = f.id
    WHERE r.id = ?
  `).get(req.params.id);

  if (!request) return res.status(404).json({ error: 'Request not found' });
  res.json(request);
});

// Approve a request
router.post('/:id/approve', authenticate, (req, res) => {
  if (req.user.role !== 'Approver' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only approvers can approve requests' });
  }

  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.status !== 'Submitted') {
    return res.status(400).json({ error: 'Can only approve submitted requests' });
  }

  db.prepare(`
    UPDATE requests SET status = 'Approved', approver_id = ?, reviewed_at = datetime('now') WHERE id = ?
  `).run(req.user.id, req.params.id);

  res.json({ message: 'Request approved', id: req.params.id });
});

// Reject a request
router.post('/:id/reject', authenticate, (req, res) => {
  if (req.user.role !== 'Approver' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only approvers can reject requests' });
  }

  const { comment } = req.body;
  if (!comment) {
    return res.status(400).json({ error: 'Rejection comment is required' });
  }

  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.status !== 'Submitted') {
    return res.status(400).json({ error: 'Can only reject submitted requests' });
  }

  db.prepare(`
    UPDATE requests SET status = 'Rejected', approver_id = ?, reviewed_at = datetime('now'), rejection_comment = ? WHERE id = ?
  `).run(req.user.id, req.body.comment, req.params.id);

  res.json({ message: 'Request rejected', id: req.params.id });
});

// Finance review
router.post('/:id/finance-review', authenticate, (req, res) => {
  if (req.user.role !== 'Finance' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only finance team can review' });
  }

  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.status !== 'Approved') {
    return res.status(400).json({ error: 'Can only finance-review approved requests' });
  }

  db.prepare(`
    UPDATE requests SET status = 'Finance Reviewed', finance_reviewer_id = ?, finance_reviewed_at = datetime('now') WHERE id = ?
  `).run(req.user.id, req.params.id);

  res.json({ message: 'Finance review completed', id: req.params.id });
});

// Generate ERP XML
router.get('/:id/erp-xml', authenticate, (req, res) => {
  if (req.user.role !== 'Finance' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only finance team can generate XML' });
  }

  const request = db.prepare(`
    SELECT r.*, u.display_name as submitter_name, u.email as submitter_email,
           u.department as submitter_department
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    WHERE r.id = ?
  `).get(req.params.id);

  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.status !== 'Finance Reviewed') {
    return res.status(400).json({ error: 'Can only generate XML for finance-reviewed requests' });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ERPJournalEntry>
  <Header>
    <DocumentId>${request.id}</DocumentId>
    <DocumentDate>${new Date().toISOString().split('T')[0]}</DocumentDate>
    <PostingDate>${request.expense_date}</PostingDate>
    <Currency>${request.currency}</Currency>
    <Description>Expense Reimbursement - ${request.submitter_name}</Description>
  </Header>
  <LineItems>
    <LineItem>
      <LineNumber>1</LineNumber>
      <AccountCode>${getCategoryAccountCode(request.category)}</AccountCode>
      <CostCenter>${request.submitter_department}</CostCenter>
      <DebitAmount>${request.amount.toFixed(2)}</DebitAmount>
      <CreditAmount>0.00</CreditAmount>
      <Description>${request.category} - ${request.description || 'No description'}</Description>
    </LineItem>
    <LineItem>
      <LineNumber>2</LineNumber>
      <AccountCode>2100</AccountCode>
      <CostCenter>Finance</CostCenter>
      <DebitAmount>0.00</DebitAmount>
      <CreditAmount>${request.amount.toFixed(2)}</CreditAmount>
      <Description>Accounts Payable - Employee Reimbursement</Description>
    </LineItem>
  </LineItems>
  <SubmitterInfo>
    <EmployeeName>${request.submitter_name}</EmployeeName>
    <EmployeeEmail>${request.submitter_email}</EmployeeEmail>
    <Department>${request.submitter_department}</Department>
  </SubmitterInfo>
</ERPJournalEntry>`;

  db.prepare(`
    UPDATE requests SET erp_xml_generated_at = datetime('now') WHERE id = ?
  `).run(req.params.id);

  res.set('Content-Type', 'application/xml');
  res.set('Content-Disposition', `attachment; filename="erp-journal-${request.id}.xml"`);
  res.send(xml);
});

function getCategoryAccountCode(category) {
  const mapping = {
    'Travel': '6100',
    'Meals & Entertainment': '6200',
    'Office Supplies': '6300',
    'Transportation': '6400',
    'Accommodation': '6500',
    'Communication': '6600',
    'Training': '6700',
    'Software & Subscriptions': '6800',
    'Equipment': '6900',
    'Client Entertainment': '7000',
    'Miscellaneous': '7100'
  };
  return mapping[category] || '7100';
}

// Mark as paid
router.post('/:id/mark-paid', authenticate, (req, res) => {
  if (req.user.role !== 'Finance' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only finance/admin can mark as paid' });
  }

  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.status !== 'Finance Reviewed') {
    return res.status(400).json({ error: 'Can only mark finance-reviewed requests as paid' });
  }

  const { payment_reference } = req.body;
  db.prepare(`
    UPDATE requests SET status = 'Paid', payment_reference = ? WHERE id = ?
  `).run(payment_reference || null, req.params.id);

  res.json({ message: 'Request marked as paid', id: req.params.id });
});

// CSV Export
router.get('/export/csv', authenticate, (req, res) => {
  if (req.user.role !== 'Finance' && req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Only finance/admin can export' });
  }

  const requests = db.prepare(`
    SELECT r.*, u.display_name as submitter_name, u.email as submitter_email
    FROM requests r
    JOIN users u ON r.submitter_id = u.id
    ORDER BY r.submitted_at DESC
  `).all();

  const header = 'ID,Submitter,Email,Amount,Currency,Date,Category,Status,Submitted At,Description\n';
  const rows = requests.map(r =>
    `"${r.id}","${r.submitter_name}","${r.submitter_email}",${r.amount},"${r.currency}","${r.expense_date}","${r.category}","${r.status}","${r.submitted_at}","${(r.description || '').replace(/"/g, '""')}"`
  ).join('\n');

  res.set('Content-Type', 'text/csv');
  res.set('Content-Disposition', 'attachment; filename="expense-export.csv"');
  res.send(header + rows);
});

module.exports = router;
