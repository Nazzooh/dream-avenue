import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/utils/supabase/client';
import { StaffAuthLayout } from '@/components/admin-v2/StaffAuthLayout';

export function AdminResetPassword() {
  const navigate = useNavigate();
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirmation?: string }>({});
  const passwordInput = useRef<HTMLInputElement>(null);
  const confirmationInput = useRef<HTMLInputElement>(null);
  const requestInFlight = useRef(false);

  useEffect(() => {
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (active && event === 'PASSWORD_RECOVERY') {
        setRecoveryReady(true);
        setChecking(false);
      }
    });
    supabase.auth.getSession().then(({ data: { session }, error: sessionError }) => {
      if (!active) return;
      if (session && !sessionError) setRecoveryReady(true);
      setChecking(false);
    }).catch(() => { if (active) setChecking(false); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (requestInFlight.current) return;
    setError('');
    const errors: typeof fieldErrors = {};
    if (password.length < 12) errors.password = 'Use at least 12 characters for your new password.';
    if (password !== confirmPassword || !confirmPassword) errors.confirmation = 'Enter the same password in both fields.';
    setFieldErrors(errors);
    if (errors.password || errors.confirmation) {
      (errors.password ? passwordInput : confirmationInput).current?.focus();
      return;
    }
    requestInFlight.current = true;
    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setPassword('');
      setConfirmPassword('');
      setComplete(true);
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) setError('Your password was updated, but we could not end this session. Try signing out before signing in again.');
    } catch {
      setError('We could not update your password. The link may have expired. Check your connection or request a new link from sign in.');
    } finally {
      requestInFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <StaffAuthLayout
      title={complete ? 'Password updated' : 'Set a new password'}
      description={complete ? 'Your new password is ready to use.' : checking ? 'Checking your reset link…' : recoveryReady ? 'Choose a unique password with at least 12 characters.' : 'Open the link from your password-reset email to continue.'}
      footer={recoveryReady && !complete ? <Link to="/admin/login">Back to sign in</Link> : undefined}
    >
      {error && <p className="admin-login-message is-error" role="alert">{error}</p>}
      {complete ? (
        <>
          <p className="admin-login-message is-success" role="status">Your password has been updated.</p>
          <button type="button" className="admin-login-submit" disabled={saving} onClick={() => navigate('/admin/login', { replace: true })}>{saving ? 'Finishing…' : 'Return to sign in'}</button>
        </>
      ) : checking ? <p className="admin-login-session" role="status">Please wait while we check your session.</p> : recoveryReady ? (
        <form noValidate className="admin-login-form" onSubmit={submit} aria-busy={saving}>
          <label className="admin-login-field" htmlFor="reset-password">New password
            <input ref={passwordInput} id="reset-password" name="password" type="password" autoComplete="new-password" required minLength={12} readOnly={saving} value={password} onChange={(event) => { setPassword(event.target.value); setFieldErrors((errors) => ({ ...errors, password: undefined })); setError(''); }} aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? 'reset-password-error' : undefined} placeholder="At least 12 characters" />
            {fieldErrors.password && <small id="reset-password-error">{fieldErrors.password}</small>}
          </label>
          <label className="admin-login-field" htmlFor="reset-confirmation">Confirm new password
            <input ref={confirmationInput} id="reset-confirmation" name="confirmation" type="password" autoComplete="new-password" required readOnly={saving} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setFieldErrors((errors) => ({ ...errors, confirmation: undefined })); setError(''); }} aria-invalid={Boolean(fieldErrors.confirmation)} aria-describedby={fieldErrors.confirmation ? 'reset-confirmation-error' : undefined} placeholder="Repeat your password" />
            {fieldErrors.confirmation && <small id="reset-confirmation-error">{fieldErrors.confirmation}</small>}
          </label>
          <button type="submit" className="admin-login-submit" disabled={saving}>{saving ? 'Updating password…' : 'Update password'}</button>
        </form>
      ) : <Link className="admin-login-submit" to="/admin/login">Return to sign in</Link>}
    </StaffAuthLayout>
  );
}
