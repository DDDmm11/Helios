const BASE = '/api';

function getToken() {
  return localStorage.getItem('helios_token');
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function login(email, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Login failed');
  }
  const data = await res.json();
  localStorage.setItem('helios_token', data.token);
  localStorage.setItem('helios_user', JSON.stringify(data.user));
  return data;
}

export function logout() {
  localStorage.removeItem('helios_token');
  localStorage.removeItem('helios_user');
}

export function getUser() {
  const u = localStorage.getItem('helios_user');
  return u ? JSON.parse(u) : null;
}

export async function getCategories() {
  const res = await fetch(`${BASE}/requests/categories`);
  return res.json();
}

export async function submitRequest(formData) {
  const res = await fetch(`${BASE}/requests`, {
    method: 'POST',
    headers: { ...authHeaders() },
    body: formData
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Submit failed');
  }
  return res.json();
}

export async function getMyRequests() {
  const res = await fetch(`${BASE}/requests/my`, { headers: authHeaders() });
  return res.json();
}

export async function getPendingRequests() {
  const res = await fetch(`${BASE}/requests/pending`, { headers: authHeaders() });
  return res.json();
}

export async function getFinanceQueue() {
  const res = await fetch(`${BASE}/requests/finance-queue`, { headers: authHeaders() });
  return res.json();
}

export async function getRequest(id) {
  const res = await fetch(`${BASE}/requests/${id}`, { headers: authHeaders() });
  return res.json();
}

export async function approveRequest(id) {
  const res = await fetch(`${BASE}/requests/${id}/approve`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' }
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Approve failed');
  }
  return res.json();
}

export async function rejectRequest(id, comment) {
  const res = await fetch(`${BASE}/requests/${id}/reject`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ comment })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Reject failed');
  }
  return res.json();
}

export async function financeReview(id) {
  const res = await fetch(`${BASE}/requests/${id}/finance-review`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' }
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Finance review failed');
  }
  return res.json();
}

export async function generateErpXml(id) {
  const res = await fetch(`${BASE}/requests/${id}/erp-xml`, {
    headers: authHeaders()
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'XML generation failed' }));
    throw new Error(err.error || 'XML generation failed');
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `erp-journal-${id}.xml`;
  a.click();
  window.URL.revokeObjectURL(url);
}

export async function markAsPaid(id, paymentReference) {
  const res = await fetch(`${BASE}/requests/${id}/mark-paid`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ payment_reference: paymentReference })
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Mark paid failed');
  }
  return res.json();
}

export async function exportCsv() {
  const res = await fetch(`${BASE}/requests/export/csv`, { headers: authHeaders() });
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'expense-export.csv';
  a.click();
  window.URL.revokeObjectURL(url);
}

export async function ocrReceipt(imageBase64) {
  const res = await fetch(`${BASE}/ocr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: imageBase64 })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'OCR failed' }));
    throw new Error(err.error || 'OCR request failed');
  }
  return res.json();
}
