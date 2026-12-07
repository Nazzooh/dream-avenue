# Dream Avenue account emails

Status (2026-12-07): invitation, recovery, confirmation, email-change, password-changed, and email-changed templates are installed in hosted Supabase. The Auth Site URL is `https://admin.dream-avenue.in`, and the exact `/admin/reset-password` callback is allowed. Password-changed and email-address-changed security notifications are enabled. Hosted templates use the published `/apple-touch-icon.png` venue mark; a separate email-only logo asset is unnecessary for this release.

The built-in Supabase email sender is still active and Supabase warns it is rate-limited and not intended for production. Configure a verified custom SMTP provider before production mail use. Inbox-client rendering and invite/reset end-to-end tests remain outstanding.

## Template selection

| Dashboard template | File | Subject | Use |
| --- | --- | --- | --- |
| Invite user | invite.html | You’re invited to Dream Avenue | Active staff invitation flow |
| Reset password | recovery.html | Reset your Dream Avenue password | Active password recovery flow |
| Confirm sign up | confirmation.html | Confirm your Dream Avenue email | Defensive fallback; do not enable public signup to use this |
| Change email address | email_change.html | Confirm your new Dream Avenue email | Prepare for administrator-assisted account changes |
| Password changed | password_changed.html | Your Dream Avenue password changed | Enable security notification |
| Email address changed | email_changed.html | Your Dream Avenue email changed | Enable security notification |

Magic link/OTP and reauthentication are not invoked by the current application. Do not enable new authentication methods just to use an email template. Secure password-change reauthentication requires an application flow before enforcement.

Phone changes, identity linking/unlinking, and MFA-factor added/removed notifications should be reviewed against live provider settings. Phone auth, identity linking, and MFA flows were not found in the application source. Enabling an alert is not the same as enabling the underlying login method. Prefer identity/MFA change alerts if those methods are already enabled in the project.

## Design

Cream #FAF8F5, ink #1B221B, olive #537517, gold #DFCAAB, border #E8E3DA. Authentic venue logo, restrained Georgia editorial heading (reliable email fallback), Arial body, 560px maximum width, 16px text, responsive padding, and a 52px action target. No marketing offers, tracking pixels, fabricated sender address, or invented expiration duration.

## Before publishing

1. Sign into the hosted Supabase dashboard and inspect existing configuration before editing.
2. Configure a verified custom SMTP sender and its SPF/DKIM/DMARC records. The screenshot shows the built-in test email service. Do not claim production mail is ready without this.
3. Keep the hosted templates' logo URL on the published apple-touch icon unless a dedicated email logo is added and verified in a real inbox.
4. Preserve the Auth Site URL `https://admin.dream-avenue.in` and exact callback `https://admin.dream-avenue.in/admin/reset-password`, plus any approved preview callbacks.
5. Deploy the staff-directory redirect change and verify invite-token handling; invite acceptance must reach the password-setup screen, not the homepage.
6. Keep each hosted template aligned with its matching HTML file. Keep `{{ .ConfirmationURL }}` intact; never substitute a plain dashboard link for an Auth verification link.
7. Password-changed and email-address-changed notifications are enabled. Keep secure email-change verification enabled; do not enable phone, magic-link, OAuth, or MFA features merely to use their templates.
8. Render at 320px and desktop, test with images disabled and Gmail/Outlook light/dark modes. Browser previews are not proof of email-client compatibility.
9. After custom SMTP is verified, send approved test messages, test single-use/expired links, and have the recipient complete password entry themselves. Never commit real tokens or email confirmation URLs.

No hosted settings or SMTP credentials are stored in these files.
