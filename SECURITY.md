# TCN Accounting System: security

## What is protected

**Sign-in and sessions**
- Every person has their own login. Passwords are stored only as scrypt hashes, never in plain text.
- Weak passwords are refused: under 10 characters, on a common-password list, or containing the username.
- Sessions use an HttpOnly, SameSite=Strict cookie (Secure when you set `SECURE_COOKIES=1`). They expire after 14 days. Disabling a user ends their sessions.
- Wrong-password attempts are throttled per username (5 per 15 minutes) and per IP address (30 per 15 minutes). Failed sign-ins are written to the audit log.
- Changing your own password also needs the current password, and is throttled.
- Roles (viewer, staff, admin) and the separate payroll permission are enforced on the server, not just hidden in the screen.

**Web attacks**
- Anything typed into the system is escaped before display. A test injects script payloads into every text field of the sample data and checks all screens (`npm run test:xss`).
- Requests that change data must carry a custom header and a JSON content type, and any `Origin` must match this site. This stops other websites from acting on a signed-in session.
- Strict Content-Security-Policy (scripts only from this site), no framing, no MIME sniffing, no referrer, HSTS over HTTPS, and camera, microphone and location switched off.
- The data folder is never served. Dotfiles and `..` paths are blocked.
- Server timeouts and request size limits (6 MB for non-admins, 25 MB for admins) limit slow-connection and oversize abuse.
- CSV exports neutralize spreadsheet formulas (`=`, `+`, `-`, `@`) so an exported file cannot run commands when opened in Excel.

**Uploaded files (attachments, item photos, restored backups)**
- Allowed types only: PDF, JPG, PNG, WebP, Word, Excel, CSV and text.
- The file's actual content must match its stated type. A program renamed to `.pdf` is refused.
- Programs (Windows, Linux, Mac, scripts) are refused. Office files containing macros are refused. PDFs containing JavaScript, launch actions, embedded files or rich media are refused.
- Attachments are always served as downloads, never opened inside the app. Item photos are served with a sandbox policy.
- The same checks apply when a backup is restored.

**Data at rest**
- The data folder and backup files are readable only by the server's own account (permissions 0700 and 0600).
- Daily automatic backups, keeping 14. Backups do not contain passwords or password hashes.

## What this does not do (please read)

- **It is not an antivirus.** These are content checks that stop common disguised and active files. They cannot find every piece of malware. Staff open downloaded attachments on their own computers, so each computer needs up-to-date antivirus (Windows Security is fine) and OS updates.
- **Backups and the database are not encrypted.** They hold all of your books and payroll. Keep downloaded backups in a restricted folder, and never email them. Render encrypts the disk at the platform level, but anyone with your Render login can reach it.
- **Anyone with a valid password sees what their role allows.** Use one account per person, never shared accounts, and deactivate leavers the same day.
- Payroll and TIN data are personal data under the Data Privacy Act (RA 10173). Limit the payroll permission to the people who need it.

## Operator checklist (before real data goes in)

1. Set `SETUP_CODE` on Render to a secret only you know. Without it, whoever opens the URL first can create the administrator account. The setup screen then asks for the code.
2. Use HTTPS (Render does by default). The Secure cookie flag and HSTS switch on automatically behind Render's HTTPS, and `TRUST_PROXY=1` is already set in the Dockerfile.
3. Create the administrator with a long passphrase. Give each person their own account with the lowest role that works.
4. Restrict the payroll permission to HR/finance.
5. Review the audit log monthly. Watch for `loginFailed` lines.
6. Download a backup weekly and store it away from the server, in a protected place.
7. Keep Node updated: redeploy when Render offers a new Node 22 patch.
8. Turn on two-factor sign-in for your Render and GitHub accounts, because they control the server.
9. Make sure everyone's PC has antivirus and OS updates.

## Reporting a problem

Tell the administrator. If you suspect a password leaked, reset it from Settings and check the audit log.

## Sales role

The Sales role is enforced on the server. A Sales user's session receives a reduced copy of the data (customers, items without costs, quotations, projects, revenue accounts) and can only run the quotation and project actions. Payroll, backups, user management and attachments other than those on quotations are refused. This is tested in `test-api.js`.

## HR area

A login with HR but not Accounting access never receives the books: the server sends an empty copy (plus accounts and cost centers only for payroll managers) and refuses every action that is not `hr.*` or `payroll.*`. Employees clocking in get only their own records, with salary figures blanked; punch times come from the server clock, not the browser. Overtime counts for pay only after an HR manager approves it.


## Photos and location
Employee photos and time in/out selfies are small JPEGs kept in their own table, not in the records. They are served only to people with HR access and, for their own photos, to the employee, through `/api/pic/<id>` (ids are validated; other ids return 404). Locations are saved only with the time record. The browser asks each person for camera and location permission; the server sets `Permissions-Policy` to allow them for this site only. Deleting a time record or removing an employee photo deletes the picture.

## Two-step sign-in (v3.9)
Optional per login. Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30 seconds, one step of clock drift allowed). Each code can be used once. Secrets are stored in their own table (`user_2fa`) and are not part of the JSON backup or the offline copy, so a restore does not switch anyone's two-step off and an Admin reset is the only recovery.
