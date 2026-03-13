import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { getCategories, submitRequest } from '../api';

export default function SubmitPage({ user }) {
  const location = useLocation();
  const prefill = location.state?.prefill;
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    amount: prefill?.amount || '',
    currency: prefill?.currency || 'USD',
    expense_date: prefill?.expense_date || new Date().toISOString().split('T')[0],
    category: prefill?.category || '',
    description: prefill?.description || '',
  });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [prefilled, setPrefilled] = useState(!!prefill);
  const fileRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    getCategories().then(setCategories);
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleFileChange = (e) => {
    const f = e.target.files[0];
    if (f) {
      const ext = f.name.split('.').pop().toLowerCase();
      if (!['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
        setError('Only JPEG, PNG, and PDF files are allowed');
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        setError('File must be smaller than 10 MB');
        return;
      }
      setFile(f);
      setError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.amount || parseFloat(form.amount) <= 0) {
      setError('Please enter a valid amount');
      return;
    }
    if (!form.category) {
      setError('Please select a category');
      return;
    }
    if (!file) {
      setError('Please attach a receipt');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('amount', form.amount);
      formData.append('currency', form.currency);
      formData.append('expense_date', form.expense_date);
      formData.append('category', form.category);
      formData.append('description', form.description);
      formData.append('receipt', file);

      await submitRequest(formData);
      setSuccess('Expense submitted successfully!');
      setForm({
        amount: '',
        currency: 'USD',
        expense_date: new Date().toISOString().split('T')[0],
        category: '',
        description: '',
      });
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      setTimeout(() => navigate('/my-requests'), 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const currencies = ['USD', 'EUR', 'GBP', 'CNY', 'JPY', 'CHF', 'AUD', 'CAD'];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Submit Expense</h1>
          <p className="page-subtitle">Fill in the details and attach your receipt</p>
        </div>
      </div>

      {prefilled && (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          Form pre-filled from receipt scan. Please review and attach the receipt file below.
        </div>
      )}

      <div className="card">
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Amount *</label>
              <input
                type="number"
                name="amount"
                className="form-input"
                placeholder="0.00"
                step="0.01"
                min="0.01"
                value={form.amount}
                onChange={handleChange}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Currency</label>
              <select name="currency" className="form-select" value={form.currency} onChange={handleChange}>
                {currencies.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Expense Date *</label>
              <input
                type="date"
                name="expense_date"
                className="form-input"
                value={form.expense_date}
                onChange={handleChange}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Category *</label>
              <select name="category" className="form-select" value={form.category} onChange={handleChange} required>
                <option value="">Select a category</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Description (optional)</label>
            <textarea
              name="description"
              className="form-textarea"
              placeholder="Brief description of the expense..."
              value={form.description}
              onChange={handleChange}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Receipt *</label>
            <div
              className="file-input-wrapper"
              onClick={() => fileRef.current?.click()}
            >
              <input
                type="file"
                ref={fileRef}
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={handleFileChange}
              />
              <div className="file-input-label">
                {file ? (
                  <span><strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)</span>
                ) : (
                  <span>Click to upload or <strong>drag and drop</strong><br />JPEG, PNG, or PDF (max 10 MB)</span>
                )}
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Submitting...' : 'Submit Expense'}
          </button>
        </form>
      </div>
    </div>
  );
}
