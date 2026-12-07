import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/utils/supabase/client';
import '../../styles/admin-login-pastel.css';
import '../../styles/admin-login-layout.css';
import venueLogo from '../../assets/b9e63ce206aa68d0d57227942230badde2fa6a6b.png';

export function AdminResetPassword() {
  const navigate = useNavigate();
  const initialHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const initialQuery = new URLSearchParams(window.location.search);
  const initialFlow = initialHash.get('type') || initialQuery.get('type');
  const callbackRequested = initialFlow === 'recovery' || initialFlow === 'invite' || initialQuery.has('code');
  const [credentialSetupReady, setCredentialSetupReady] = useState(false);
  const [flowKind, setFlowKind] = useState<'invite' | 'recovery'>(initialFlow === 'invite' ? 'invite' : 'recovery');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setFlowKind('recovery');
        setCredentialSetupReady(true);
      } else if (event === 'SIGNED_IN' && callbackRequested) {
        setCredentialSetupReady(true);
      }
    });
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (alive && !error && session && callbackRequested) setCredentialSetupReady(true);
    });
    const authError = initialHash.get('error_description') || initialQuery.get('error_description');
    if (authError) toast.error('This account link is invalid or expired. Request a new invitation or password reset.');
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 12) return toast.error('Use at least 12 characters for your new password.');
    if (password !== confirmPassword) return toast.error('The password confirmation does not match.');
    setSaving(true);
    try { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; toast.success('Password set securely. You can now sign in.'); await supabase.auth.signOut({ scope: 'local' }); navigate('/admin/login', { replace: true }); } catch { toast.error('This account link is invalid or has expired. Request a new invitation or password reset.'); } finally { setSaving(false); }
  };

  const isInvitation = flowKind === 'invite';
  return <main className="admin-login-shell"><section className="admin-login-intro"><p className="admin-login-kicker">Dream Avenue Event Hall</p><h1>{isInvitation ? 'Welcome to the team.' : 'Restore secure access.'}</h1><p>{isInvitation ? 'Create a password to finish setting up your staff account.' : 'Your new password protects booking records and internal operations.'}</p></section><section className="admin-login-panel"><div className="admin-login-brand"><img src={venueLogo} alt="Dream Avenue" width="72" height="48" style={{ objectFit: 'contain' }} /><strong>Admin workspace</strong></div><header><p className="admin-login-kicker">{isInvitation ? 'Staff invitation' : 'Password recovery'}</p><h2>{isInvitation ? 'Set your password' : 'Create a new password'}</h2><p>{credentialSetupReady ? 'Choose a long, unique password for your staff account.' : `Open this page from the ${isInvitation ? 'invitation' : 'password-reset'} email to continue.`}</p></header>{credentialSetupReady ? <form className="admin-login-form" onSubmit={submit}><label className="admin-login-field">New password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 12 characters" /></label><label className="admin-login-field">Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Repeat your password" /></label><button className="admin-login-submit" disabled={saving}>{saving ? 'Updating password…' : <><CheckCircle2 size={18}/>Set password</>}</button></form> : <Link className="admin-login-submit" to="/admin/login"><Lock size={18}/>Return to sign in</Link>}<p className="admin-login-assurance"><ShieldCheck size={16}/>{isInvitation ? 'Your invitation link is single-use and time-limited.' : 'Password-reset links are single-use and time-limited.'}</p></section></main>;
}
