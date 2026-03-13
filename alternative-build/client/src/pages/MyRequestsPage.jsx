import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMyRequests } from '../api';

function StatusBadge({ status }) {
  const cls = {
    'Submitted': 'badge-submitted',
    'Approved': 'badge-approved',
    'Rejected': 'badge-rejected',
    'Finance Review': 'badge-finance-review',
    'Finance Reviewed': 'badge-finance-reviewed',
    'Paid': 'badge-paid',
  }[status] || 'badge-submitted';

  return <span className={`badge ${cls}`}>{status}</span>;
}

export default function MyRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');
  const navigate = useNavigate();

  useEffect(() => {
    getMyRequests().then(data => {
      setRequests(data);
      setLoading(false);
    });
  }, []);

  const statuses = ['All', 'Submitted', 'Approved', 'Rejected', 'Finance Reviewed', 'Paid'];
  const filtered = filter === 'All' ? requests : requests.filter(r => r.status === filter);

  if (loading) return <div className="loading">Loading...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Requests</h1>
          <p className="page-subtitle">{requests.length} total request{requests.length !== 1 ? 's' : ''}</p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/submit')}>
          + New Expense
        </button>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {statuses.map(s => (
          <button
            key={s}
            className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setFilter(s)}
          >
            {s}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">📄</div>
            <h3>No requests found</h3>
            <p>{filter === 'All' ? 'Submit your first expense to get started.' : `No ${filter.toLowerCase()} requests.`}</p>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id} onClick={() => navigate(`/request/${r.id}`)}>
                    <td>{r.expense_date}</td>
                    <td>{r.category}</td>
                    <td className="amount">{r.currency} {parseFloat(r.amount).toFixed(2)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>{new Date(r.submitted_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export { StatusBadge };
