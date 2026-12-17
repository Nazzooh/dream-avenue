import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import logoImage from '../../assets/b9e63ce206aa68d0d57227942230badde2fa6a6b.png';

interface StaffAuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function StaffAuthLayout({ title, description, children, footer }: StaffAuthLayoutProps) {
  return (
    <main className="admin-login-shell">
      <section className="admin-login-panel" aria-labelledby="staff-auth-title">
        <div className="admin-login-brand">
          <img src={logoImage} alt="Dream Avenue" width="500" height="500" fetchPriority="high" />
        </div>
        <header>
          <h1 id="staff-auth-title">{title}</h1>
          <p>{description}</p>
        </header>
        {children}
        <footer className="admin-login-footer">
          {footer}
          <Link to="/">Back to website</Link>
        </footer>
      </section>
    </main>
  );
}
