import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getPendingRequests, approveRequest, rejectRequest } from '../api';

export default function ApprovalPage({ user }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectId, setRejectId] = useState(null);
  const [rejectComment, setRejectComment] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    getPendingRequests().then(data => {
      setRequests(data);
      setLoading(false);
    });
  };

  useEffect(() => { load(); }, []);

  const handleApprove = async (id) => {
    setActionId(id);
    setError('');
    try {
      await approveRequest(id);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectComment.trim()) {
      setError('Please provide a rejection reason');
      return;
    }
    setActionId(rejectId);
    try {
      await rejectRequest(rejectId, rejectComment);
      setShowRejectModal(false);
      setRejectComment('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  };

  if (user.role !== 'Approver' && user.role !== 'Admin') {
    return <div className="alert alert-warning">You do not have permission to view approvals.</div>;
  }

  if (loading) return <div className="loading">Loading...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pending Approvals</h1>
          <p className="page-subtitle">{requests.length} request{requests.length !== 1 ? 's' : ''} awaiting your review</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {requests.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">✅</div>
            <h3>All caught up!</h3>
            <p>No pending requests to review.</p>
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
                  {r.description && (
                    <div style={{ fontSize: 13, color: 'var(--gray-400)', marginTop: 4 }}>{r.description}</div>
                  )}
                </div>
                <div className="btn-group">
                  <button
                    className="btn btn-success btn-sm"
                    onClick={(e) => { e.stopPropagation(); handleApprove(r.id); }}
                    disabled={actionId === r.id}
                  >
                    Approve
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={(e) => { e.stopPropagation(); setRejectId(r.id); setShowRejectModal(true); }}
                    disabled={actionId === r.id}
                  >
                    Reject
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showRejectModal && (
        <div className="modal-overlay" onClick={() => setShowRejectModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Reject Request</h3>
            <p style={{ marginBottom: 16, color: 'var(--gray-500)', fontSize: 14 }}>
              Please provide a reason for rejecting this expense request.
            </p>
            <div className="form-group">
              <textarea
                className="form-textarea"
                placeholder="Rejection reason..."
                value={rejectComment}
                onChange={e => setRejectComment(e.target.value)}
                required
              />
            </div>
            <div className="btn-group">
              <button className="btn btn-danger" onClick={handleReject} disabled={!!actionId}>
                {actionId ? 'Rejecting...' : 'Reject'}
              </button>
              <button className="btn btn-outline" onClick={() => setShowRejectModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
