import React, { useState } from 'react';
import { login } from '../api';

export default function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login(email, password);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <div style={{ fontSize: 48, marginBottom: 8 }}>☀️</div>
          <h1>Helios</h1>
          <p>Expense Reimbursement System</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email</label>
            <input
              type="email"
              className="form-input"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="form-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="credentials-hint">
          <h4>Demo Accounts</h4>
          <div className="credential-item">
            <span>Employee</span>
            <code>alice@company.com</code>
          </div>
          <div className="credential-item">
            <span>Approver</span>
            <code>carol@company.com</code>
          </div>
          <div className="credential-item">
            <span>Finance</span>
            <code>dave@company.com</code>
          </div>
          <div className="credential-item">
            <span>Admin</span>
            <code>admin@company.com</code>
          </div>
          <div className="credential-item" style={{ marginTop: 4 }}>
            <span>Password (all)</span>
            <code>pass123</code>
          </div>
        </div>
      </div>
    </div>
  );
}
