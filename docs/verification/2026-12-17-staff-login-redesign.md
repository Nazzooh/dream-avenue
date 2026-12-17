# Staff login redesign verification

## Changes

- Replaced the DA text placeholder with the existing Dream Avenue logo on login and recovery.
- Added a shared compact staff-auth layout; scoped styling and corrected public mobile footer padding leaking into the auth screen.
- Added persistent field/request feedback, first-invalid-field focus, password visibility and duplicate-submit protection.
- Staff sign-in now verifies access for the authenticated user before returning success; rejected users are signed out locally.
- Recovery uses the same layout, inline validation and a persistent completion state.

## Verified locally

- `npm.cmd test`: 26/26 pass, including eight isolated tests of the actual auth hook (authorized staff, invalid credentials, non-staff, unverified access, missing profile, wrong-user access, profile lookup failure, unconfirmed email).
- `npm.cmd run build -- --outDir .auth-preview`: exit 0, including PWA generation (58 precache entries).
- Login rendered in native Chrome at responsive widths 320, 375, 390, 768, 1024 and 1440. Logo and form remained within the visible page width. These are visual observations, not automated DOM overflow measurements.
- 200% browser zoom: text and error content reflowed, and vertical scrolling exposed the form controls.
- Empty submission displayed both field errors; malformed email displayed its field error.
- Password visibility toggled to “Hide password”.
- One synthetic invalid login showed “Signing in…” with the button disabled, then a persistent failure message and enabled retry.
- Recovery without a session displayed the branded return-to-sign-in state at mobile and desktop sizes.
- The final build's service-worker file was generated. An earlier missing-worker error occurred when the preview was opened before build post-processing completed.

## Limits

- Successful sign-in/permission outcomes are covered by isolated service mocks; no authorized staff credential was used in this pass.
- No reset email was sent and no real account password was changed. Valid-link, expired-link response, and successful password-update flows still require an end-to-end check with a designated test account.
- Device emulation and desktop zoom do not establish real mobile keyboard or password-manager autofill behavior.
- The latest footer-padding correction was included in the final successful build; the earlier multi-width screenshot pass exposed that issue.
- Browser automation was unavailable; native Chrome UI inspection was used instead.
- No production deployment is claimed by this report. Unrelated booking/calendar edits remain outside this change.
