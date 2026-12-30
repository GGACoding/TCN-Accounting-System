# TCN Accounting System

Accounting and payroll for **TCN Interior Solution, Inc.**, built for an acoustic materials supplier: panels, damping felts and silence booths, with projects and suppliers such as Techpanel, BASWA acoustic and Soundbox.

No dependencies to install. It needs **Node.js 22.13 or newer** only. Data is kept in a SQLite file on the server's disk.

## Run it

```
node server.js          # then open http://localhost:3000
```

The first visit shows a setup page. The account you create becomes the administrator. Tick "sample business" to look around first, then clear it under Overview or Setup.

Environment variables: `PORT` (3000), `HOST` (127.0.0.1; use 0.0.0.0 when hosted), `DATA_DIR` (./data), `TRUST_PROXY=1` when behind a proxy such as Render, `SECURE_COOKIES=1` to force Secure cookies.

## What it does

- **Double-entry books** with a Philippine chart of accounts; every invoice, bill, payment, stock movement and payroll run posts its own balanced entry. Posted entries are never edited, only reversed or voided.
- **VAT**: 12% (changeable), prices with or without VAT, zero-rated and VAT-exempt lines, sales and purchases journals, quarterly VAT summary. Can be switched off if the business is not VAT-registered.
- **Withholding tax**: EWT withheld from suppliers on bills (schedule for the monthly return) and CWT / BIR 2307 withheld by customers on payments (creditable schedule).
- **Customer down payments** held as a liability and applied against invoices.
- **Inventory** with moving-average cost, stock cards, automatic cost of goods sold, opening stock and adjustments, brand field for Techpanel / BASWA / Soundbox.
- **Projects**: tag invoices, bills and entries; project profitability report.
- **Quotations and purchase orders**: no entries until converted into an invoice or bill. Quotations and orders can be edited, accepted or declined, and printed.
- **Credit notes and supplier credits**: per line, with optional return to stock; VAT and withholding tax reports net them automatically.
- **Reorder alerts**: set a reorder level per item; low stock shows on the Overview and the inventory page.
- **Cash flow statement**: grouped into operating, investing and financing, and checked against the cash and bank accounts.
- **Year or period comparison** of the income statement.
- **BIR working schedules**: monthly VAT and withholding summary, SLS and SLP listings (with CSV), SAWT, and printable working copies of 2307 for tax you withheld. These help you prepare the official forms; they are not the filed forms.
- **Project budget vs actual** and a printable client statement per project.
- **Close the books**: an administrator sets a closing date; nothing dated on or before it can be posted, voided or reversed.
- **Document numbering**: set the prefix and next number for invoices, bills, quotations, POs, delivery receipts and credit notes.
- **Accruals**: record an expense that belongs to this period but is paid later. It posts on its date, is reversed by one click when due (for example on 1 January), and can be settled when the bill arrives. Reminders for accruals ready to reverse and for payment due dates appear on the Overview.
- **Bulk depreciation**: one journal entry per month, with a line per asset (tag and name in the line memo) and one credit to accumulated depreciation.
- **Print 2307**: a button on paid bills with withholding, and per supplier per quarter from Contacts.
- **Foreign currency**: invoices and bills can be made in one of 20 currencies at a rate you enter. The books stay in pesos at that rate; the foreign amount is kept on the document. On payment you enter the foreign amount and that day's rate, and the exchange gain (4910) or loss (6910) is posted. Limits: no month-end revaluation of open items, and credit notes, quotes, purchase orders, recurring documents and imports are peso-only.
- **Loans and cash advances (Payroll > Loans and advances)**: record an SSS loan, a Pag-IBIG loan or a cash advance for an employee, with the amount and the deduction each pay. Every pay run deducts it automatically from the start date, shows it on the payslip and reduces the balance; the last deduction is only what is left. SSS and Pag-IBIG deductions are credited to the loan liability account until you remit them. A cash advance can post the cash going out against Employee advances. Voiding a run puts the balances back. You can skip the automatic deductions for one employee in a run, or stop a loan.
- **Quotation, Sales order, Job order, PO**: an accepted quotation can become a Sales order or a Job order (Sales tab), or open a purchase order form with the same lines for you to price. Each links back to the quotation. A Sales order or a completed Job order converts to the invoice, which closes the quotation. Nothing posts until the invoice. A quotation that has a sales or job order cannot also be invoiced directly, so nothing is billed twice. Progress billing remains on quotations only.
- **HR area and time clock**: after signing in, anyone with both Accounting and HR access picks which area to open (and can switch from the top bar). Payroll now lives in the HR area, together with:
  - **My time**: each person clocks in and out themselves (server clock, Asia/Manila by default), sees their own recent days, and requests leave. Employees with no Accounting access land here directly. Employees also see and print their own payslips here once a run is posted (they never see anyone else's).
  - **Time records** (HR): a cutoff overview for every employee with days worked, absences, late and undertime minutes, overtime and holiday pay; edit or add a day, import time records from CSV, export CSV.
  - **Location and face check**: in **Time settings**, HR can turn on location and/or a face photo when employees time in or out (off, asked but optional, or required), and can set the work site and an allowed distance. Each time in or out then keeps the place (with a map link) and the photo, and is marked "Outside site" when beyond the allowed distance. Phones ask for permission; camera and location work only on a secure (https) address. Photos and locations are visible to HR and to the employee only. Before turning this on, tell employees what is collected and why (Data Privacy Act of 2012).
  - **Employee photo and ID number**: the employee form has a photo and an ID number; the photo shows in the employee list and on the time records. Photos are stored in the database and included in the backup.
  - **Approvals** (HR): overtime is only paid once approved (or reduced); leave requests are approved or declined.
  - **Time settings**: shift start and end, break, grace period, rest days, minimum overtime, holidays; each employee can have their own shift.
  - **Fill from time records** on a new pay run sets absences, late minutes, overtime hours, holiday work and rest-day premium for every employee for the cutoff. Every box can still be changed before posting.
  - Limits: day shifts only, one in and out per day, no night differential, rest-day work is paid as a premium on the daily rate.
- **Sales role**: since v3.8 the Sales role is a Teams-only login (project tracker, projects and jobs, quotations, job orders). It has no Accounting tile and receives no ledger, invoices, suppliers or costs.
- **Multiple warehouses**: stock is held per warehouse. Sales and purchases say which one to use, and stock can be moved between them without changing the books or the cost.
- **Serial and batch numbers**: mark an item as serial-tracked (booths, pods) or batch-tracked (felts, panels). Receipts, sales, credit notes and transfers record the numbers, a serial can never be sold twice, and each number has a history.
- **Progress billing**: bill a service quotation in stages (for example 30% / 40% / 30%). The stages always add up to the quotation. Quotations with stocked items are invoiced normally so stock and cost of sales are recorded.
- **File attachments**: attach PDFs, pictures, Word, Excel, CSV or text files (3 MB each) to invoices, bills and quotations. They are included in the backup.
- **Payroll holiday calendar**: a starter list of the usual holidays, editable, with regular and special holiday pay entered in each run.
- **Leave ledger**: yearly leave credits per employee, paid and unpaid leave, balances and the cash value of unused days.
- **Year-end tax adjustment**: annual tax due against tax withheld per employee, with printable BIR Form 2316 data sheets.
- **Dashboard and alerts**: the Overview shows what needs attention (overdue invoices, bills due, low stock, projects over budget, BIR dates), a six month trend, customers to chase with a ready-to-send reminder message, and upcoming BIR due dates.
- **Projects**: tag any invoice, bill, quotation, purchase order, journal entry, stock issue or payroll run with a project. The Projects tab shows, for each project, everything linked to it (sales, purchases, other costs, stock issued with serials, files), revenue, cost, profit, margin, budget used, and a client statement.
- **Cost centers**: administrators add them in Setup. They can be set on every entry (and per journal line), and the "Profit by cost center" report reconciles to the income statement.
- **Print invoices and bills** (with a clear note that official BIR invoices must come from your registered system), **statements of account** per customer, and what you owe each supplier, from the Customers & suppliers page.
- **Sales receipt**: tick "Paid on the spot" on a new invoice or bill to record the sale or expense and its payment in one step.
- **Recurring**: make any invoice, bill or journal entry repeat (rent, retainers). Nothing posts by itself: due items show on the Overview and are created with one click.
- **Find**: one search across invoices, bills, quotations, journal entries, contacts, items and projects.
- **Change project or cost center** on a posted invoice, bill, quotation or journal entry without reversing it. Closed periods stay protected.
- **Reissue and replacement** (administrators): Reissue cancels an invoice or bill that has no payments and issues a replacement with a new number. The cancelled number stays on record and is never reused, both documents show the link, and the reason is saved. A cancelled document can also get a replacement later.
- **Double-issue protection**: the same supplier invoice number from the same supplier, or the same customer, date and total, is refused unless you tick "This is not a duplicate". A document can be replaced only once, and a quotation or PO can be converted only once.
- **Contacts**: mobile number and email, supporting documents (2303 and others), and a full transaction history per customer or supplier, and per item (purchases and sales).
- **Delivery receipts**: add photos of the signed receipt or delivery, shown on the list and printed on the receipt. Bills carry a PO number, and a bill made from a PO takes the PO number.
- **Import data** (administrators): bulk-load customers and suppliers, inventory items, chart of accounts and journal entries (such as opening balances) from CSV. Download a template, preview exactly what will be added, skipped or rejected (with row numbers), and import. All or nothing, duplicates are skipped. Employees can be imported too (name and rate required; people already on file are skipped); this one is for people with payroll access.
- **Fixed assets**: register equipment, vehicles and furniture, post straight-line depreciation at month end (one click, with undo for the latest month), sell or dispose with the gain or loss posted, and see a register that is checked against the ledger. Older assets can be entered with the months already depreciated.
- **VAT override** on invoices and bills: keep the automatic 12%, enter a different percentage, or type the exact VAT shown on the document. Credit notes follow the document's VAT.
- **Go-live checklist** in Setup (administrators), and `DEPLOY.md` with step-by-step Render instructions.
- **Delivery receipts**: record and print what was delivered against an invoice, with a signature block.
- **Landed cost**: add freight, duties and brokerage to the cost of the stock from a supplier bill.
- **Bank reconciliation**: tick lines against the statement, or match from a statement CSV, then lock them as cleared.
- **Item photos**: add a picture to any inventory item; it is shrunk in the browser, stored in the database and included in backups.
- **Interface**: grouped side menu (a Menu button on phones), quick actions on the Overview, and a light/dark button that remembers your choice.
- **Employee** (its own tile): everyone with an HR login sees My time (time in and out, this cutoff), My payslips, Leave requests, and My information, where they keep their mobile number, email, address, birth date, emergency contact and photo up to date. TIN and SSS, PhilHealth and Pag-IBIG numbers are shown read-only; HR corrects them. **HR and payroll** is now only for payroll managers: time records, approvals, payroll and time settings. HR can also see and edit the contact details on the employee record. My information also has **My files**: they can upload training certificates, their BIR 2316 and other files (PDF, pictures, Word, Excel, CSV or text, up to 3 MB each). Only that employee and payroll/HR users can open them. Files are stored in the database and included in backups.
- **Teams** (its own tile after sign-in, next to Accounting and HR and payroll) holds the **Project tracker**: plan the work behind each job. Tasks have an owner, start and due dates, status, priority, one level of subtasks and an optional "starts after" link. View them as a list, a board (To do, In progress, In review, Done) or a timeline (Gantt) with arrows between linked tasks. Each project shows its progress. The Sales role can use it, along with Staff and Administrators; Viewers can look but not change. Tasks are kept in the books database and are included in backups.
- **Reports**: trial balance, income statement with gross profit, balance sheet, VAT, withholding schedules, receivables and payables aging, stock valuation. All download as CSV. **Customer or supplier journal history** lists every entry tied to a contact, including hand-typed journal entries where you chose the optional Customer or supplier field. **Accountant pack (ZIP)** downloads every report as CSV, plus the journal lines and chart of accounts for the chosen period, in one file for your external accountant. **Customer or supplier journal history** lists every journal entry created from one contact's invoices or bills, payments, credit notes and accruals (and their reversals) for the dates you choose; it is also opened from the **Journal entries** button on a contact's history. Entries typed by hand in the journal are not tied to a contact.
- **Payroll**: employees (monthly or daily rate), semi-monthly or monthly runs, SSS, PhilHealth and Pag-IBIG, BIR withholding tax, overtime, late and absences, loans and advances, 13th month pay (tax-exempt up to ₱90,000), printable payslips, remittance summary, posting to the books and a pay step.

## People and access

Each person has their own login. Roles (v3.8): **Accounting**, **Admin**, **HR**, **Management**, **Sales** and **View-only**; see the v3.8 section. Each person also gets **Accounting**, **HR (own time)** and **HR manager** (payroll) checkboxes in Team, plus a link to their employee record for the time clock. **Payroll access** (HR manager) is a separate checkbox per person, because salaries are sensitive; admins always have it. People without it cannot see payroll data, and the server refuses their requests (not just the interface). Every entry shows who posted it, and Team shows a recent activity log.

## Deploying (about 30 users)

**Render**: create a Web Service from this folder or a Git repo with the Dockerfile. Choose the **Starter** plan (about $7 a month), not Free, add a **Disk** (1 GB is plenty) mounted at `/data`, and set `DATA_DIR=/data`. The Dockerfile already sets `HOST=0.0.0.0` and `TRUST_PROXY=1`. HTTPS is provided by Render.

**Docker anywhere**: `docker build -t tcn . && docker run -d -p 3000:3000 -v tcn-data:/data tcn`, behind HTTPS.

**Your own VPS**: run `node server.js` under systemd or pm2, put Caddy or nginx in front for HTTPS, set `TRUST_PROXY=1`.

Never run it on a platform whose disk is wiped on restart; that would lose the books.

## Data and backups

The database is `DATA_DIR/tcn-accounting.db` (WAL mode, fully synchronous writes). A consistent copy is written to `DATA_DIR/backups/` every day and the last 14 are kept. Admins can also download a full backup (books and payroll, as JSON) under Setup and restore from one; a backup that does not balance is refused. **Also copy backups off the server regularly**, since backups on the same disk do not protect against losing the disk. Backup files contain salaries; keep them private.

## Security notes

Passwords are hashed with scrypt; sessions use HttpOnly cookies; state-changing requests need a custom header (CSRF); repeated failed logins are throttled; all money is held in whole centavos. Use HTTPS in production. Uploaded files are content-checked (no disguised programs, macros or active PDFs) and attachments are download-only; pages escape all typed text; the first-run setup can be locked with `SETUP_CODE`. This is not an antivirus, so keep each PC's own antivirus on. See `SECURITY.md` for the full list, the limits, and the operator checklist.

## Please confirm with your accountant

- Rates in the system were reviewed in November 2026: SSS 15% (5% employee, 10% employer) on salary credits ₱5,000 to ₱35,000 plus EC; PhilHealth 5% on ₱10,000 to ₱100,000 shared equally; Pag-IBIG 2% each on up to ₱10,000; BIR withholding tables; 13th month exemption ₱90,000. These change. Check them each January and when an agency announces a new schedule.
- **Not included**: posting the year-end tax adjustment (the annualization and 2316 data sheets show the figures, but you settle the difference yourself, and pay from a previous employer is not added), income tax and MCIT computation, the filed forms themselves (2550Q, 1601-C, 0619-E, SAWT and so on). Holiday dates in the starter list must be checked against each year's proclamation. The reports give the figures to prepare them.
- Computerized books may need **BIR registration** (and permit to use loose-leaf or computerized accounting records). Invoices must still follow BIR rules (registered printed or electronic invoices).
- This tool is not a substitute for professional tax advice.

## Tests

`npm test` runs the accounting engine, payroll and API tests. `node smoke-client.js` and `node hr-ui-test.js` drive the interface in a browser; it needs Playwright, which is development-only.

## Trying it on a Windows PC (sample environment)

Install Node.js 22.13 or newer once, unzip this folder, and double-click `Start TCN Sample.bat`. It runs the system only on that computer (127.0.0.1), keeps its data in a `sample-data` folder, and opens the browser. The login screen shows six ready-made sample accounts (administrator, accountant, sales, hr, employee, viewer). Click one to fill it in, then Sign in. Delete `sample-data` to start again. Sample mode refuses to run unless it is limited to that computer, because the sample passwords are published here. This is for demonstrations; use the Render deployment (see `DEPLOY.md`) for real company data.

## Messages

The **Messages** button at the top of every screen opens a messenger for everyone who has a login. Pick a person for a direct message, or use groups. **Everyone** is a group that includes every login. Anyone can make a group (**New group**) and choose who is in it; the person who made it, or an administrator, can rename it, change its members or delete it. A number on the button shows unread messages, and new messages appear within a few seconds while the page is open.

To remind someone about a task, open the task in **Teams > Project tracker** and press **Remind <name>**. It opens a message to the owner with the task attached; they can tap the task to jump to the tracker.

Messages are kept in the same database as everything else (the last 3,000 per conversation). They are **not** part of the backup file, so keep using the automatic database backups on the server. Only the people in a conversation can read it; administrators cannot read other people's direct messages through the app.

## Install on a phone (app icon)

The system can be installed like an app, with no app store. It needs the secure (https) address, which the camera and location also need.

- **Android (Chrome):** open the address, tap the three dots, then **Install app** (or **Add to Home screen**).
- **iPhone (Safari):** open the address, tap **Share**, then **Add to Home Screen**.
- **Computer (Chrome or Edge):** click the install icon at the right end of the address bar.

It then opens full screen with the TCN icon. Data stays on the server; if the phone has no connection the app shows a "Can't reach the server" page and nothing is stored on the phone. Updates reach everyone the next time they open the app. Push notifications for new messages when the app is closed are not included.

## Giving someone Teams only

On **Team**, the **Add a person** form has **Can use Teams**. Untick **Can use Accounting** and tick Teams to make a login that sees the Teams tile and Messages, with no ledger, bills, payments, stock values, payroll or reports. For an existing person, use the **Teams** box in their Access column. People who have Accounting always have Teams, so their box is ticked and locked.

A Teams-only login can: add, move and delete tasks (and be chosen as a task owner); create and edit **projects**; create and edit **quotations** and **job orders** (including turning a quotation into a job order, marking quotations accepted or declined, and marking job orders completed or cancelled). These are the same records Accounting uses, so Accounting sees them straight away and converts job orders and quotations into invoices. Teams-only logins cannot create invoices, sales or purchase orders, convert anything into an invoice, or see supplier details and costs.


### BIR Form 2307 print (v2.6.3)
The printed certificate follows the BIR Form 2307 (January 2018 ENCS) layout on one page: period, payee and payor with TIN and zip boxes, income payments by rate and ATC for each month of the quarter, and the signature and Conforme blocks. Enter the ATC code on each bill that has tax withheld (the ATC field appears under Tax withheld from supplier); bills without one print a blank ATC cell. The BIR's alphanumeric tax code schedule page is not reproduced.

### Help text (v2.6.1)
Explanations are hidden by default. Click the **?** next to a page title to show or hide them; the choice is remembered in that browser.

### Employee records (v2.6)
- **Link yourself:** on the Team page every login, admins included, has an Employee record picker. Link yours to use Employee time clock, payslips and leave.
- **Employment type:** Full-time, Part-time, Probationary, Contractual, Project-based, Casual/seasonal, Contractor/freelancer. Filter chips on Payroll > Employees; the import file accepts an optional "Employment type" column. The type is a label and does not change payroll computations.
- **Delete an employee:** Edit employee > Delete employee. Only works when they have no pay runs, time records, leave or loans (otherwise set them Inactive). Their photo and files are removed and their login is unlinked.
- **Leave by type:** each employee gets allowed days for vacation, sick, service incentive and other paid leave. Employees see allowed, used and left per type under Employee > Leave requests. Older records keep one shared pool until you save them.


## Petty cash (v2.8)

- **Fund.** Petty cash is account 1010 (Petty Cash Fund). Accounting opens **Accounting > Petty cash** and uses *Replenish fund* to move money in from a cash or bank account. Do this first; claims cannot be approved if the fund is short.
- **Employees** open **Employee > Petty cash**, fill in the date, store, amount, what it was for and the expense type, tick *with VAT* if the receipt shows it, and attach a photo or PDF of the receipt (up to 3 MB; large photos are shrunk automatically). They can withdraw a claim while it is still waiting. The login must be linked to an employee record.
- **Accounting** sees the waiting claims on the same page, opens the receipt, then **Approve** (choose the expense account, date and project; input VAT is split out if ticked) or **Reject** (a reason is required). Approving posts Dr expense (and Input VAT) / Cr Petty Cash Fund. Rejected claims post nothing.
- Receipts are stored with the data and included in backups. An employee with petty cash claims cannot be deleted.
- There is no badge yet for waiting claims; the count shows on the Petty cash page.

## Fixes in v2.8.1

- **Teams pages stay in Teams.** Projects, Quotations and Job orders opened from the Teams tile no longer jump to the Accounting tile for people who have both. In Teams they use the simple project, quotation and job order screens. The data is the same as in Accounting, which keeps its own full pages.
- **Employee petty cash** no longer jumps to Accounting for people who have both tiles.
- **Time in and out** now says what it could not capture. If location or photo is switched on but the browser blocked it, the confirmation says so. My time also shows whether location and photo are asked for. Both need a secure (https) address and the person's permission in their browser. Switch them on under HR and payroll, Time settings.
- **Message alerts.** A new message shows a pop-up and plays a short sound while the app is open, wherever you are in it. On the Messages page, **Turn on alerts** adds browser and phone notifications when the app is in the background, and **Sound** switches the beep on or off. An installed app also shows the unread count on its icon where the phone allows it. Alerts arrive within about 10 seconds while the app is open and within about a minute in the background. They do not arrive once the app is fully closed.

## Push alerts and My to do (v2.9)
**Alerts when the app is closed.** On the Messages page each person taps **Turn on alerts** once per device. New messages, and tasks assigned to them, then arrive as phone or desktop notifications even when Simply… AS is not open. Tapping one opens the right conversation.
- Needs the site on **https** (Narra provides this). On iPhone the app must first be added to the Home Screen (Share → Add to Home Screen), iOS 16.4 or later.
- The server must be able to reach the browsers' push services (Google, Mozilla, Apple, Microsoft) over outbound https.
- The signing keys (VAPID) are created automatically the first time and kept in the database, so they survive redeploys as long as the data folder does. The VAPID subject is the app's own address, never anyone's email.
- Subscriptions the push service reports as gone are removed automatically. Signing out turns alerts off for that device.
- Implemented with Node's built-in crypto only (RFC 8291 encryption, RFC 8292 signing). `node push-test.js` checks it against a mock push service.

**My to do.** Tasks assigned to the signed-in person show on their Overview (Accounting), on My time (Employee) and at the top of the Sales page for sales logins. Overdue first, then due date. They can tap Start or the circle to mark done; that is the only task change a non-staff person can make (`myTaskStatus`), and only on their own tasks.

## Liquid Metal look (v3.0)
New look based on the TCN mark's red (`#b4302b`): red metal for the main buttons, the active menu item, the logo and the first Overview figure; silver rims on cards; steel-grey dark mode and silvery light mode; Sora headings and Inter text (figures stay in IBM Plex Mono so columns line up). Layout and features are unchanged. It is CSS only: the block at the end of `public/style.css` ("v3.0 Liquid Metal look") and the font link in `index.html`. To go back to the old look, delete that block and restore the IBM Plex font link. The dark/light switch in the header still works, and print layouts (2307, payslips) are unaffected.

### v3.1: Overview, Time in and To do follow the concept screens
- **Overview:** four big figures (Cash and bank in red metal, Customers owe you, You owe suppliers, VAT), Stock and Net income as a second row, then My to do beside a five-month Money in and out chart, then the existing alerts, a Recent documents table and the Collect and pay next / Latest entries lists.
- **Time in:** company time in large type, a round metal button that shows the next action (Time in, then Time out, then Done today), chips showing whether location and selfie are asked, and the other action as a small button below. The To do list moved below it.
- **Phone:** the Employee area has a tab bar along the bottom (My time, My payslips, Leave, Petty cash, My information) and To do items are cards with larger Start buttons.

### v3.2: one navigation pattern on phones
Every area (Accounting, HR, Employee, Teams) now uses the same bottom bar on a phone. Areas with five pages or fewer show them all (Employee, Teams, HR); Accounting shows Overview, Sales, Purchases and Journal plus **More**, which opens the full menu as a sheet above the bar. The old "Menu" button at the top is gone on phones. Desktop keeps the side menu. Code: `barRender()` in `app-main.js`, `#bbar` in `index.html`, the "Phone navigation" block in `style.css`.

## v3.3 License card

- A **License** tile appears on the tiles page for administrators and for the Management role (owners and auditors). Other roles do not see it.
- It opens an interactive 3D metal card for the Simply… AS perpetual license for TCN: move the pointer over it to catch the light, drag or tap it to turn it over, or use Flip card. Arrow keys also turn it. Built with CSS 3D only, no library.
- The license details (licensee, number, issue date, version, what it covers) are the `LICENSE` block at the top of `public/app-license.js`. Edit that block if any detail changes.
- New test: `license-ui-test.js`.

### v3.3.1: one chart style

- Every graph now uses the red metal and steel look: the Overview "Money in and out" and "Last six months" bars (one shared `pairBars` helper), the project progress bars, and the timeline bars. The timeline keeps a colour per status, with In progress in red metal.

### v3.3.2: liquid metal app icon

- The app icon (home screen, install prompt, notifications, browser tab) is now the red metal TCN mark instead of flat red. New files: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `favicon.svg`. The service worker cache name moved to `tcn-shell-v3` so the new icon is picked up.
- Phones that already installed the app may keep the old icon until it is removed and added again (see section 24 of the guide).

## v3.4 Offline copy (check out and check in)

For a desktop computer that must keep working without internet. Only **one copy of the books is live at a time**, so nothing is ever merged: the copy that comes back replaces the online data.

**Online (administrators): Setup, Offline copy**
1. **Take the books offline.** Makes one file with all books, payroll, logins, attachments, messages and the audit log. The online system becomes read-only (people can still sign in and look; phones cannot clock in or send claims until it is checked in). The file is also kept on the server in `offline/`, so it can be downloaded again.
2. **Check in the offline copy.** Choose the *return file* made by the offline copy. A review table shows what is online now against what is coming back. Confirming replaces the online data, keeps a safety copy of the old data in `offline/before-checkin-*.db`, and unlocks. Everyone except the administrator who did it signs in again.
3. **Cancel the session** unlocks without bringing anything back (for a lost or unneeded offline copy).

**Desktop copy**
1. Double-click `Start Offline Copy.bat` (needs Node 22.13+). It runs on this computer only (port 3100) and keeps its data in `offline-data/`. **Do not delete that folder until the return file has been checked in.**
2. First time: choose the file taken from the online system. The usual logins work.
3. Work as normal. When finished, an administrator opens Setup, Offline copy, **Return to the online system**. That makes the return file and makes the copy read-only so nothing changes after the file is made (**Reopen for editing** undoes this).

**Guards:** only one session at a time; a file from a different session, the original take-offline file, a damaged file, a file with no administrator, or books that do not balance are all refused before anything changes; check-in happens in one database transaction; the desktop copy has its own cookie name so it never clashes with another copy on the same computer.

**Fix in this version:** petty cash claims were kept only in memory and were lost whenever the server restarted. They are now saved with the other records (claims already lost cannot be recovered; approved claims are still in the journal).

Tests: `node test-offline.js` (server, 63 checks, also covers petty cash surviving a restart) and `offline-ui-test.js` (screens).

## v3.5 Management

A **Management** tile on the tiles page, for administrators and for owners or auditors (viewer logins with accounting access). Read only.

- **Overview:** cash and bank, what customers owe (and what is overdue), what we owe suppliers, net income year to date; the "Needs attention" list; **budget against actual** for every project that has a budget (bar turns amber at 90% and red over 100%, with an Over budget tag); profit and loss for this month, last month and year to date; money in and out for six months; receivables and payables by how late they are; team workload and project status; open quotations, sales, job and purchase orders; and the latest team activity.
- **Client activity:** a timeline of what the team has done, by client (customers and suppliers). Examples: "Task 'Hang panels' reassigned from Sales to HR Manager", "Purchase order PO-0002 created", "Payment received on Invoice SI-0003", with who did it, when, the project and the amount. Filter by client, by person and by type (money, orders, tasks, projects and contacts), search within the list, download as CSV, and page back through older activity.

**How the log is recorded.** The server compares each saved record before and after every change (invoices and bills and their payments and voids, quotations and orders and their status, tasks and who they are assigned to, projects, contacts, manual journal entries), so every screen is covered. A refused change is not logged. The log lives in the database (`activity` table), travels in the offline package, and is cleared and refilled when the books are started over, replaced by the example, or restored.

**Earlier work.** The first time this version starts, records that already exist are added as "earlier record" entries dated by the record (invoices, bills, payments, orders, journal entries, and tasks that have a date). The system never stored who created tasks and contacts, so those show no person. Everything done from now on carries the person and the time.

Tests: `node test-activity.js` (35 checks: access, seeding, who/what for tasks, payments, quotations and POs, filters, paging, restart, start over) and `mgmt-ui-test.js` (screens).

## v3.6 Customizable Management overview

On Management > Overview, choose **Customize** to pick which cards appear (for example, only Cash and bank) and put them in order with the arrows. Figures (cash, receivables, payables, net income) and cards (budget against actual, profit and loss, money in and out, aging, team, open orders, latest activity, alerts) can be mixed freely. The choice is saved on the server for each login (`/api/mgmt/layout`), so it follows the person to any device. "Show everything again" resets it. It is still read only, and it stays available while an offline session is out.

## v3.7 Module access inside a tile

On the Team page, under **Accounting**, **Teams** and (for owners/auditors) **Management**, choose **All modules** or **Only the ones I choose**, then tick the modules. For example, a person can have Accounting but see only Sales and Purchases. Limits are enforced on the server: the person's menus, the data sent to their browser (for instance, no bills, journal, bank or suppliers for a sales-only login) and the actions they can perform. Notes:
- Choosing "All modules" restores full access; nothing is stored for it.
- A login limited to some Accounting modules gets no Teams tile unless Teams modules are given.
- The Management overview adds up the whole books, so it needs all Accounting modules. Client activity can be given on its own.
- Administrators are never limited. Sales logins keep their existing fixed access.

## v3.8 The six roles

Roles are now ready-made bundles chosen on the Team page. The role sets the person's tiles; an Admin can still tick or untick tiles and narrow them to chosen modules afterwards (v3.7).

| Role | Tiles | Notes |
|---|---|---|
| Accounting | Accounting, Teams (Employee if linked) | Can post and edit. Cannot void or reverse, or use Setup, Team and Import data. |
| Admin | Everything | Never limited. At least one active Admin must exist. |
| HR | HR and payroll, Employee | Salaries, time records, approvals, payroll. No Accounting or Teams. |
| Management | Management, License, Accounting (read only), Teams (read only) | For owners and auditors. Cannot post. |
| Sales | Teams only | Project tracker, projects and jobs, quotations, job orders. |
| View-only | Accounting (read only), Teams (read only) | Modules can be narrowed. No Management or License. Untick Accounting for an employee-only login. |

Changing a person's role resets their tiles to the new role's bundle and clears any module limits. On first start after the upgrade, existing logins are moved across without losing access: Staff becomes Accounting; Viewer with Accounting becomes Management; Viewer or Staff with payroll and no Accounting becomes HR; Teams-only Staff and the old Sales login become Sales (Teams only); other Viewers become View-only. A safety backup of the database before upgrading is recommended.

## v3.9 Premium touches

- **Two-step sign-in (optional, per person)**: under Setup, "Two-step sign-in". The person adds the shown key to an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password), confirms with a 6-digit code, and from then on signing in needs the password and a fresh code. A code works once. Wrong codes count toward the same lockout as wrong passwords. If someone loses their phone, an Admin presses **Turn off 2-step** on the Team page and the person sets it up again. Recommended for Admin, HR and Management logins. The offline copy does not carry the setting, so sign-in there uses the password only.
- **Cash forecast, next 13 weeks** (Management overview card; add it with Customize): starts from today's cash and bank, adds unpaid customer invoices and subtracts unpaid supplier bills by due date (overdue ones are placed in the first week), plus repeating invoices and bills that are set up. It warns when cash would run short. Payroll, tax payments and anything not yet entered are not included.
- **Quick jump**: press Ctrl+K (Cmd+K on Mac), or "/" when not typing, type part of a page name and press Enter. Typing a name, number or project offers "Search everything" which opens Find.

## v3.10 Excel downloads

Reports and lists can now be downloaded as real Excel (.xlsx) workbooks, with numbers stored as numbers (they add up and sort), bold totals, a shaded header and sensible column widths. CSV stays available.

- **Reports**: "Download Excel" for the report on screen, and "Accountant pack (Excel)": one workbook with a Read me sheet, every report on its own sheet, the journal lines for the period (real dates and amounts) and the chart of accounts. The older CSV pack in a ZIP is still there.
- **Fixed assets** register, **Time summary** (HR) and **Client activity** (Management) each have "Download Excel" beside the CSV button.
- Built into the app with no extra software: an .xlsx is a ZIP of XML files, which the app already knows how to write. Opens in Excel, LibreOffice and Google Sheets.

## v3.11 HR depth

New HR pages: HR overview, People, Leave calendar, Policies. More under Time settings, Payroll and My information.

- **People file**: department, branch, who the person reports to, regularization and contract dates, bank account for the payroll bank file, shift, and night-differential exemption. Pay, position, type, status and date changes are logged in a History table (HR only). Reminders list probation reaching 6 months, contract ends, last days, birthdays and anniversaries.
- **Leaving the company**: record the reason and last day, tick the clearance checklist, see a final pay worksheet (salary since the last posted run, late, overtime, night pay, pro-rated 13th month, unused leave cash, loan balances, extra lines) and print it with a quitclaim line. The worksheet is not posted to the books and does not deduct tax or contributions; put the amounts in the last pay run or settle the tax through the year-end adjustment. Close the file to set the person inactive. Print a Certificate of Employment at any time.
- **Leave**: maternity (calendar days, not paid by the company by default), paternity, solo parent and bereavement with their own yearly allowance; carry-over of unused vacation days up to a limit; a month calendar of who is out. Half-day leave already existed.
- **Time**: named shifts (including overnight), night differential (default 10% for 10pm to 6am hours, optional per person), Office / Official business / Work from home when clocking in, and a printable daily time record.
- **Payroll outputs** (Payroll, Remittances): Excel bank file for a posted run, SSS / PhilHealth / Pag-IBIG contribution lists, 1601-C working figures and the 1604-C alphalist data. These are working lists, not the agencies' upload formats.
- **HR overview**: headcount, turnover, hires and exits, absences, cost by department, and files with missing details, with an Excel download.
- **Policies and checklists**: policy texts that each employee signs off in My information (a new version asks everyone again); editable onboarding and offboarding checklists.

Recruiting and performance reviews are intentionally not included.

## v3.11.1 Custom pay schedule

Payroll > Settings > Pay schedule now has "Twice a month, my own cut-off and pay days". Set the day each period ends (for example 10 and 25, or 15 and 31 for end of month) and the day each period is paid. The new run form then offers those two periods and fills the pay date, which can still be changed per run. Day numbers past the end of a short month use its last day. Tax, contributions and time records follow the same twice-a-month rules as the standard schedule.

## v3.12 Admin tile and Management-only logins

- **Admin tile** (administrators only): *Team access* moved here from the Accounting menu, with a "Who can see what" table and an Excel download of people and access. *Security and sign-ins* shows who is signed in now (device, address, last seen) with Sign out per device or for everyone else, recent sign-ins and failures, people without 2-step sign-in, database size, and an **automatic sign-out after N idle minutes** setting for all logins. *Activity log* filters everything done in the system by person, action and dates, with Excel download.
- **Management role** no longer needs the Accounting or HR tiles. A new Management login gets the Management tile (and License) only. The overview still reads the books on the server (read-only; it cannot post or change anything), so those figures remain visible to Management by design. An administrator can still tick Accounting for a Management person for read-only books. Existing Management logins keep what they already had.
- Backend: `/api/admin/security`, `/api/admin/idle`, `/api/admin/signout`, `/api/admin/audit` (admin only); sessions now record sign-in time, last seen, address and browser.

## v3.13 Controls (batch 1)

- **Spending approvals** (Accounting > Approvals): an administrator sets an amount (for example 50,000). Bills, supplier payments and purchase orders at or over it are held instead of posted, and the approvers (administrators plus any Accounting people the admin picks) get an alert. Approving posts it exactly as entered, in the requester's name; rejecting posts nothing and tells the requester why. People can see their own requests. Approvers and administrators are never held, and nobody can approve their own request.
- **Bank reconciliation**: the statement CSV import now reads the description column, and statement rows that match nothing in the books are listed with an account picker so bank charges and interest can be recorded straight from the statement. The account choice is remembered on that browser for similar descriptions.
- **Tax calendar** (Accounting > Tax calendar): 1601-C, 0619-E, 1601-EQ, 2550Q or 2551Q, 1702-Q, 2307 handout, annual alphalists and annual income tax, plus SSS, PhilHealth and Pag-IBIG remittance dates. Weekend dates move to Monday; holidays are not known, so confirm with the CPA. Administrators and Accounting get a push alert three days before each date.
- **Off-server backup nudge**: the Admin > Security page shows when a backup was last downloaded with a download button, and administrators get an alert if a week passes without one.
- The employee tile's "Petty cash" page is now "Reimbursement claim".

## v3.19: a calmer Management overview
- **Starts simple**: new logins see the plain-language summary, four headline figures (whole pesos) and what needs attention. Everything else is one click away.
- **Cards fold up**: each detailed card (profit and loss, forecast, who owes what, budgets, orders, team, activity) shows one plain sentence and opens with **Show details**.
- **Customize this page**: pick a ready-made page (Simple, Money, Projects and people, Everything), then use Up, Down and Hide right under each card. **Add a card** lists the hidden cards at the bottom, each with a one-line description. New headline figures: Sales this month and Profit this month.
- People who had already saved their own layout keep it.

## v3.18
- **"How are we doing?"**: a plain-language card at the top of the Management overview (sales against last month, profit so far, cash and whether it will run short, who owes us, what is due to suppliers, quotes waiting, low stock, projects over budget). No reports to read. It can be hidden or moved with the other cards.
- **Monday push**: on Mondays admins and management get the top points as a push notice.

## v3.17
- **Cash forecast now counts payroll and taxes**: Accounting or Admin sets the monthly payroll cash and pay days under the forecast (Management overview). Withholding tax (10th) and VAT (25th) are estimated from what the books say is owed. These are estimates, not filings.
- **Pay bills** (Accounting): tick several supplier bills, choose the account and date, and pay them all at once. Each is recorded as its own payment; bills above the approval limit still wait for an approver.

## v3.16 (batch 4)
- **Change history**: documents, orders, contacts and items show a "Change history" button listing who changed which field, from what to what. It records edits made from this version on (creation and payments are already in the Activity log).
- **New-device sign-in alert**: when someone signs in from a browser or system not seen before for that login, every other admin gets a push notice and it appears in Admin, Security, sign-in history. A person's very first sign-in is not flagged.
- Bulk employee import already exists (HR, import employees from CSV), so nothing new was added there.

## v3.15 (batch 3)
- **Stock count** (Stock and assets): type the counted quantity per item, see the differences, and post them in one go to an inventory loss/gain account. Count sheet downloads as Excel. Serial or batch items are skipped (use stock in/out with numbers).
- **Quotation terms**: admin sets standard terms and a validity period on the Quotations page; they print on every quotation. **Record who accepted**: date, name and how, shown on the quote and its print.
- **Year-end close**: checklist per year. The stock count and "close the books" steps tick themselves; the rest are ticked by staff and remember who and when.
- Landed cost already existed on supplier bills (Purchases), so it was not added again.
- Not in this batch: per-record change history, bulk employee import, new-device sign-in alert.

## v3.14 Collections and budgets (batch 2)

- **Follow-ups** (Accounting > Follow-ups): customers with invoices past due, worst first, with total overdue, oldest age and the last follow-up. Open one for a drafted reminder (friendly or firm, editable), Copy or Open in email, the statement of account, and a form to record the call or message and any promised payment date. A promise date in the past shows in red. Excel download.
- **Budget by account** (Accounting > Budget by account): a yearly budget for every revenue and expense account, spread evenly over the months, compared with what was posted through any month, with variance and percent used. "Copy last year's actuals" fills the boxes to start from. Excel download.
- **Files on journal entries**: journal entries now have the Files button that bills, invoices and orders already had.
- **More Excel buttons**: Contacts, Inventory and the payroll register (all posted runs, one row per employee).
