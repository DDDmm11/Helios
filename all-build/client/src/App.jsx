import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import { getUser, logout } from './api';
import LoginPage from './pages/LoginPage';
import SubmitPage from './pages/SubmitPage';
import MyRequestsPage from './pages/MyRequestsPage';
import RequestDetailPage from './pages/RequestDetailPage';
import ApprovalPage from './pages/ApprovalPage';
import FinancePage from './pages/FinancePage';
import ReceiptScanPage from './pages/ReceiptScanPage';
import './styles.css';

function ProtectedRoute({ children, user }) {
  if (!user) return <Navigate to="/login" />;
  return children;
}

function NavBar({ user, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    onLogout();
    navigate('/login');
  };

  const isActive = (path) => location.pathname === path ? 'nav-link active' : 'nav-link';

  return (
    <nav className="navbar">
      <div className="nav-brand">
        <span className="nav-logo">☀️</span>
        <span className="nav-title">Helios</span>
      </div>
      <div className="nav-links">
        <Link to="/scan" className={isActive('/scan')}>Receipt Scanner</Link>
        <Link to="/submit" className={isActive('/submit')}>Submit Expense</Link>
        <Link to="/my-requests" className={isActive('/my-requests')}>My Requests</Link>
        {(user.role === 'Approver' || user.role === 'Admin') && (
          <Link to="/approvals" className={isActive('/approvals')}>Approvals</Link>
        )}
        {(user.role === 'Finance' || user.role === 'Admin') && (
          <Link to="/finance" className={isActive('/finance')}>Finance Review</Link>
        )}
      </div>
      <div className="nav-user">
        <span className="user-info">
          <span className="user-name">{user.display_name}</span>
          <span className="user-role">{user.role}</span>
        </span>
        <button onClick={handleLogout} className="btn btn-sm btn-outline">Logout</button>
      </div>
    </nav>
  );
}

export default function App() {
  const [user, setUser] = useState(getUser());

  const handleLogin = (userData) => {
    setUser(userData);
  };

  const handleLogout = () => {
    logout();
    setUser(null);
  };

  return (
    <BrowserRouter>
      {user && <NavBar user={user} onLogout={handleLogout} />}
      <main className="main-content">
        <Routes>
          <Route path="/login" element={
            user ? <Navigate to="/my-requests" /> : <LoginPage onLogin={handleLogin} />
          } />
          <Route path="/scan" element={
            <ProtectedRoute user={user}><ReceiptScanPage user={user} /></ProtectedRoute>
          } />
          <Route path="/submit" element={
            <ProtectedRoute user={user}><SubmitPage user={user} /></ProtectedRoute>
          } />
          <Route path="/my-requests" element={
            <ProtectedRoute user={user}><MyRequestsPage /></ProtectedRoute>
          } />
          <Route path="/request/:id" element={
            <ProtectedRoute user={user}><RequestDetailPage user={user} /></ProtectedRoute>
          } />
          <Route path="/approvals" element={
            <ProtectedRoute user={user}><ApprovalPage user={user} /></ProtectedRoute>
          } />
          <Route path="/finance" element={
            <ProtectedRoute user={user}><FinancePage user={user} /></ProtectedRoute>
          } />
          <Route path="*" element={<Navigate to={user ? "/my-requests" : "/login"} />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
