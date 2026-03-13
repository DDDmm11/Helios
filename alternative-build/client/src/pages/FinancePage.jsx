import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getFinanceQueue, financeReview, generateErpXml, exportCsv } from '../api';

export default function FinancePage({ user }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    getFinanceQueue().then(data => {
      setRequests(data);
      setLoading(false);
    });
  };

  useEffect(() => { load(); }, []);

  const handleFinanceReview = async (id) => {
    setActionId(id);
    setError('');
    try {
      await financeReview(id);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  };

  if (user.role !== 'Finance' && user.role !== 'Admin') {
    return <div className="alert alert-warning">You do not have permission to view finance review.</div>;
  }

  if (loading) return <div className="loading">Loading...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Finance Review</h1>
          <p className="page-subtitle">{requests.length} approved request{requests.length !== 1 ? 's' : ''} awaiting finance review</p>
        </div>
        <button className="btn btn-outline" onClick={exportCsv}>
          Export CSV
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {requests.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">📋</div>
            <h3>No pending reviews</h3>
            <p>All approved requests have been reviewed.</p>
          </div>
        </div>
      ) : (
        <div>
          {requests.map(r => (
            <div key={r.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => navigate(`/request/${r.id}`)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                    <span className="amount" style={{ fontSize: 20 }}>{r.currency} {parseFloat(r.amount).toFixed(2)}</span>
                    <span style={{ color: 'var(--gray-400)' }}>·</span>
                    <span style={{ color: 'var(--gray-600)' }}>{r.category}</span>
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--gray-500)' }}>
                    {r.submitter_name} · {r.submitter_department || 'N/A'} · {r.expense_date}
                  </div>
                  {r.approver_name && (
                    <div style={{ fontSize: 13, color: 'var(--gray-400)', marginTop: 4 }}>
                      Approved by {r.approver_name}
                    </div>
                  )}
                </div>
                <div className="btn-group">
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={(e) => { e.stopPropagation(); handleFinanceReview(r.id); }}
                    disabled={actionId === r.id}
                  >
                    {actionId === r.id ? 'Reviewing...' : 'Complete Review'}
                  </button>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={(e) => { e.stopPropagation(); navigate(`/request/${r.id}`); }}
                  >
                    View Details
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
