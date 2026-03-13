import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getRequest, approveRequest, rejectRequest, financeReview, generateErpXml, markAsPaid } from '../api';
import { StatusBadge } from './MyRequestsPage';

export default function RequestDetailPage({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectComment, setRejectComment] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadRequest = () => {
    getRequest(id).then(data => {
      setRequest(data);
      setLoading(false);
    });
  };

  useEffect(() => { loadRequest(); }, [id]);

  const handleApprove = async () => {
    setActionLoading(true);
    setError('');
    try {
      await approveRequest(id);
      setSuccess('Request approved!');
      loadRequest();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!rejectComment.trim()) {
      setError('Please provide a rejection reason');
      return;
    }
    setActionLoading(true);
    setError('');
    try {
      await rejectRequest(id, rejectComment);
      setSuccess('Request rejected');
      setShowRejectModal(false);
      loadRequest();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleFinanceReview = async () => {
    setActionLoading(true);
    setError('');
    try {
      await financeReview(id);
      setSuccess('Finance review completed!');
      loadRequest();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleGenerateXml = async () => {
    try {
      await generateErpXml(id);
      setSuccess('XML downloaded!');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleMarkPaid = async () => {
    setActionLoading(true);
    setError('');
    try {
      await markAsPaid(id, paymentRef);
      setSuccess('Marked as paid!');
      setShowPayModal(false);
      loadRequest();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) return <div className="loading">Loading...</div>;
  if (!request) return <div className="alert alert-error">Request not found</div>;

  const isImage = request.receipt_path && /\.(jpg|jpeg|png)$/i.test(request.receipt_path);

  const canApprove = (user.role === 'Approver' || user.role === 'Admin') && request.status === 'Submitted';
  const canFinanceReview = (user.role === 'Finance' || user.role === 'Admin') && request.status === 'Approved';
  const canGenerateXml = (user.role === 'Finance' || user.role === 'Admin') && request.status === 'Finance Reviewed';
  const canMarkPaid = (user.role === 'Finance' || user.role === 'Admin') && request.status === 'Finance Reviewed';

  return (
    <div>
      <button className="btn btn-outline btn-sm" onClick={() => navigate(-1)} style={{ marginBottom: 16 }}>
        ← Back
      </button>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {request.status === 'Rejected' && request.rejection_comment && (
        <div className="rejection-banner">
          <strong>Rejected</strong>
          <p style={{ marginTop: 4 }}>{request.rejection_comment}</p>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Expense Detail</h2>
          <StatusBadge status={request.status} />
        </div>

        <div className="detail-grid">
          <div className="detail-item">
            <div className="detail-label">Amount</div>
            <div className="detail-value amount" style={{ fontSize: 24 }}>
              {request.currency} {parseFloat(request.amount).toFixed(2)}
            </div>
          </div>
          <div className="detail-item">
            <div className="detail-label">Expense Date</div>
            <div className="detail-value">{request.expense_date}</div>
          </div>
          <div className="detail-item">
            <div className="detail-label">Category</div>
            <div className="detail-value">{request.category}</div>
          </div>
          <div className="detail-item">
            <div className="detail-label">Submitter</div>
            <div className="detail-value">{request.submitter_name}</div>
          </div>
          {request.submitter_department && (
            <div className="detail-item">
              <div className="detail-label">Department</div>
              <div className="detail-value">{request.submitter_department}</div>
            </div>
          )}
          {request.description && (
            <div className="detail-item">
              <div className="detail-label">Description</div>
              <div className="detail-value">{request.description}</div>
            </div>
          )}
          <div className="detail-item">
            <div className="detail-label">Submitted At</div>
            <div className="detail-value">{new Date(request.submitted_at).toLocaleString()}</div>
          </div>
          {request.approver_name && (
            <div className="detail-item">
              <div className="detail-label">Approved By</div>
              <div className="detail-value">{request.approver_name}</div>
            </div>
          )}
          {request.finance_reviewer_name && (
            <div className="detail-item">
              <div className="detail-label">Finance Reviewer</div>
              <div className="detail-value">{request.finance_reviewer_name}</div>
            </div>
          )}
          {request.payment_reference && (
            <div className="detail-item">
              <div className="detail-label">Payment Reference</div>
              <div className="detail-value">{request.payment_reference}</div>
            </div>
          )}
        </div>
      </div>

      {request.receipt_path && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Receipt</h3>
          {isImage ? (
            <img src={`/uploads/${request.receipt_path}`} alt="Receipt" className="receipt-preview" />
          ) : (
            <a href={`/uploads/${request.receipt_path}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
              Open Receipt (PDF)
            </a>
          )}
          {request.receipt_filename && (
            <p className="form-hint" style={{ marginTop: 8 }}>{request.receipt_filename}</p>
          )}
        </div>
      )}

      {/* Status Timeline */}
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 8 }}>Status Timeline</h3>
        <div className="timeline">
          <div className={`timeline-item completed`}>
            <div className="timeline-title">Submitted</div>
            <div className="timeline-meta">{new Date(request.submitted_at).toLocaleString()} by {request.submitter_name}</div>
          </div>
          {request.status === 'Rejected' ? (
            <div className="timeline-item rejected">
              <div className="timeline-title">Rejected</div>
              <div className="timeline-meta">{request.reviewed_at ? new Date(request.reviewed_at).toLocaleString() : ''} by {request.approver_name || 'Unknown'}</div>
            </div>
          ) : (
            <>
              <div className={`timeline-item ${['Approved','Finance Review','Finance Reviewed','Paid'].includes(request.status) ? 'completed' : 'pending'}`}>
                <div className="timeline-title">Manager Approval</div>
                <div className="timeline-meta">
                  {request.approver_name ? `${new Date(request.reviewed_at).toLocaleString()} by ${request.approver_name}` : 'Pending'}
                </div>
              </div>
              <div className={`timeline-item ${['Finance Reviewed','Paid'].includes(request.status) ? 'completed' : 'pending'}`}>
                <div className="timeline-title">Finance Review</div>
                <div className="timeline-meta">
                  {request.finance_reviewer_name ? `${new Date(request.finance_reviewed_at).toLocaleString()} by ${request.finance_reviewer_name}` : 'Pending'}
                </div>
              </div>
              <div className={`timeline-item ${request.status === 'Paid' ? 'completed' : 'pending'}`}>
                <div className="timeline-title">Paid</div>
                <div className="timeline-meta">
                  {request.status === 'Paid' ? (request.payment_reference || 'Completed') : 'Pending'}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Actions */}
      {(canApprove || canFinanceReview || canGenerateXml || canMarkPaid) && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 16 }}>Actions</h3>
          <div className="detail-actions" style={{ border: 'none', margin: 0, padding: 0 }}>
            {canApprove && (
              <>
                <button className="btn btn-success" onClick={handleApprove} disabled={actionLoading}>
                  Approve
                </button>
                <button className="btn btn-danger" onClick={() => setShowRejectModal(true)} disabled={actionLoading}>
                  Reject
                </button>
              </>
            )}
            {canFinanceReview && (
              <button className="btn btn-primary" onClick={handleFinanceReview} disabled={actionLoading}>
                Complete Finance Review
              </button>
            )}
            {canGenerateXml && (
              <button className="btn btn-outline" onClick={handleGenerateXml}>
                Download ERP XML
              </button>
            )}
            {canMarkPaid && (
              <button className="btn btn-success" onClick={() => setShowPayModal(true)} disabled={actionLoading}>
                Mark as Paid
              </button>
            )}
          </div>
        </div>
      )}

      {/* Reject Modal */}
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
              <button className="btn btn-danger" onClick={handleReject} disabled={actionLoading}>
                {actionLoading ? 'Rejecting...' : 'Reject'}
              </button>
              <button className="btn btn-outline" onClick={() => setShowRejectModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pay Modal */}
      {showPayModal && (
        <div className="modal-overlay" onClick={() => setShowPayModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h3>Mark as Paid</h3>
            <div className="form-group">
              <label className="form-label">Payment Reference (optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. TXN-2024-001234"
                value={paymentRef}
                onChange={e => setPaymentRef(e.target.value)}
              />
            </div>
            <div className="btn-group">
              <button className="btn btn-success" onClick={handleMarkPaid} disabled={actionLoading}>
                {actionLoading ? 'Processing...' : 'Confirm Payment'}
              </button>
              <button className="btn btn-outline" onClick={() => setShowPayModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
