import { FormEvent, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/useAuth';
import { supabase } from '@/utils/supabase/client';
import { StaffAuthLayout } from '@/components/admin-v2/StaffAuthLayout';

export function AdminLogin() {
  const navigate = useNavigate();
  const { session, isAdmin, isLoading, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState<'signin' | 'reset' | null>(null);
  const requestInFlight = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!isLoading && session?.user && isAdmin) navigate('/admin/dashboard', { replace: true });
  }, [isAdmin, isLoading, navigate, session?.user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (requestInFlight.current || isLoading) return;
    setMessage(null);
    const errors: typeof fieldErrors = {};
    if (!email.trim()) errors.email = 'Enter your work email address.';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (errors.email || errors.password) {
      (errors.email ? emailInput : passwordInput).current?.focus();
      return;
    }
    requestInFlight.current = true;
    setPending('signin');
    try {
      await signIn(email.trim(), password);
      navigate('/admin/dashboard', { replace: true });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : '';
      const text = detail.includes('Email not confirmed')
        ? 'Confirm your email before signing in. Ask your administrator to resend the invitation if needed.'
        : detail.includes('staff access') || detail.includes('Staff access')
          ? detail
          : /fetch|network|timeout/i.test(detail)
            ? 'Unable to connect. Check your connection and try again.'
            : 'Unable to sign in. Check your email and password, then try again.';
      setMessage({ kind: 'error', text });
    } finally {
      requestInFlight.current = false;
      setPending(null);
    }
  };

  const requestReset = async () => {
    if (requestInFlight.current || isLoading) return;
    setMessage(null);
    const normalizedEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setFieldErrors({ email: 'Enter your work email to reset your password.' });
      emailInput.current?.focus();
      return;
    }
    requestInFlight.current = true;
    setPending('reset');
    setFieldErrors({});
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${window.location.origin}/admin/reset-password`,
      });
      if (error) throw error;
      setMessage({ kind: 'success', text: 'If this address is eligible, a password-reset link is on its way. Check your inbox and spam folder.' });
    } catch {
      setMessage({ kind: 'error', text: 'We could not send a reset link. Please try again shortly.' });
    } finally {
      requestInFlight.current = false;
      setPending(null);
    }
  };

  const busy = Boolean(pending) || isLoading;
  return (
    <StaffAuthLayout title="Staff sign in" description="Use your Dream Avenue staff account.">
      <form noValidate onSubmit={handleSubmit} className="admin-login-form" aria-busy={busy}>
        <label className="admin-login-field" htmlFor="login-email">Work email
          <input ref={emailInput} id="login-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required readOnly={Boolean(pending)} value={email} onChange={(event) => { setEmail(event.target.value); setFieldErrors((errors) => ({ ...errors, email: undefined })); setMessage(null); }} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'login-email-error' : undefined} placeholder="you@example.com" />
          {fieldErrors.email && <small id="login-email-error">{fieldErrors.email}</small>}
        </label>
        <label className="admin-login-field" htmlFor="login-password">Password
          <span className="admin-login-password-wrap">
            <input ref={passwordInput} id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required readOnly={Boolean(pending)} value={password} onChange={(event) => { setPassword(event.target.value); setFieldErrors((errors) => ({ ...errors, password: undefined })); setMessage(null); }} aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? 'login-password-error' : undefined} placeholder="Enter your password" />
            <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={20} /> : <Eye size={20} />}</button>
          </span>
          {fieldErrors.password && <small id="login-password-error">{fieldErrors.password}</small>}
        </label>
        {message && <p className={`admin-login-message is-${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p>}
        <button type="submit" className="admin-login-submit" disabled={busy}>{pending === 'signin' ? 'Signing in…' : isLoading ? 'Checking session…' : 'Sign in'}</button>
      </form>
      <button className="admin-login-reset" type="button" disabled={busy} onClick={requestReset}>{pending === 'reset' ? 'Sending reset link…' : 'Forgot your password?'}</button>
    </StaffAuthLayout>
  );
}
