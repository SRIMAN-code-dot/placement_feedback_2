import { useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Icon } from './Icon';
import { Modal } from './Modal';

function PasswordField({ label, hint, value, onChange, placeholder, autoComplete, minLength, required }) {
  const [show, setShow] = useState(false);
  return (
    <label className="field">
      {label}
      {hint && <span className="hint">{hint}</span>}
      <div className="pw">
        <input
          className="input"
          type={show ? 'text' : 'password'}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
          value={value}
          onChange={onChange}
          required={required}
        />
        <button
          type="button"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow((prev) => !prev)}
        >
          <Icon name={show ? 'eyeoff' : 'eye'} />
        </button>
      </div>
    </label>
  );
}

export function PasswordModal() {
  const { user, config, pwModalOpen, setPwModalOpen, updateUser } = useAuth();
  const { toast } = useToast();
  const domain = config?.domain || 'psgitech.ac.in';
  const [current, setCurrent] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!pwModalOpen || !user) return null;
  const forced = Boolean(user.mustChange);
  const needsCurrent = user.hasPassword !== false;

  const resetAndClose = () => {
    setCurrent('');
    setNextPw('');
    setConfirmPw('');
    setError('');
    setPwModalOpen(false);
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    setError('');
    if (nextPw !== confirmPw) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/api/auth/change-password', { current, next: nextPw });
      updateUser(res.user);
      toast('Password updated.');
      resetAndClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={forced ? 'Set a new password' : needsCurrent ? 'Change password' : 'Set a password'}
      locked={forced || busy}
      onClose={resetAndClose}
      footer={
        <>
          {!forced && (
            <button className="btn outline" type="button" disabled={busy} onClick={resetAndClose}>
              Cancel
            </button>
          )}
          <button className="btn" type="button" disabled={busy} onClick={handleSubmit}>
            {busy ? 'Updating…' : 'Update password'}
          </button>
        </>
      }
    >
      <form className="info-stack" onSubmit={handleSubmit}>
        {forced && (
          <p className="muted small">
            {user.role === 'student'
              ? `Your initial password is your registered college email (e.g. xxxxxx@${domain}). Please set your own password before continuing.`
              : 'For your security, please choose your own password before continuing.'}
          </p>
        )}
        {needsCurrent && (
          <PasswordField
            label={
              forced
                ? user.role === 'student'
                  ? 'Initial password (your college email)'
                  : 'Temporary password'
                : 'Current password'
            }
            placeholder={forced && user.role === 'student' ? `xxxxxx@${domain}` : undefined}
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        )}
        <PasswordField
          label="New password"
          hint="min. 8 characters"
          autoComplete="new-password"
          minLength={8}
          value={nextPw}
          onChange={(e) => setNextPw(e.target.value)}
          required
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          required
        />
        {error && <div className="form-error">{error}</div>}
      </form>
    </Modal>
  );
}
