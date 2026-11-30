# Putting the TCN Accounting System online (Render)

This guide takes you from the zip file to a running system your team can log in to. Plan on about an hour the first time. Prices and screen names on Render change now and then, so check its pricing page.

## 1. Put the code on GitHub

1. Create a free GitHub account and a **private** repository, for example `tcn-accounting`.
2. Unzip `tcn-accounting-system.zip` and upload everything in the `tcn-accounting` folder to that repository (GitHub's "Add file > Upload files" works). Do not upload a `data` folder.

## 2. Create the service on Render

1. Sign up at render.com and choose **New > Web Service**, then connect your GitHub repository.
2. Language: **Docker** (the included Dockerfile does the rest).
3. Instance type: **Starter** (about US$7 a month). Do not use the Free plan: it sleeps, and it cannot keep a disk, so your books would be erased.
4. Open **Advanced** and add a **Disk**: name `data`, mount path `/data`, size 1 GB.
5. Add two environment variables: `DATA_DIR` = `/data`, and `SETUP_CODE` = a secret code only you know (the first-run setup screen asks for it, so no stranger can claim the administrator account). Read `SECURITY.md` before real data goes in. (`HOST` and `TRUST_PROXY` are already set in the Dockerfile.)
6. Set the **Health check path** to `/api/session`.
7. Create the service and wait for the first deploy to finish. Render gives you an address such as `https://tcn-accounting.onrender.com`, with HTTPS included.

## 3. First sign-in

1. Open the address. The first screen asks for your business name and the first administrator. This is the account that can manage everything, so use a strong password and keep it in a password manager.
2. Open **Setup**. At the top is the **Go-live checklist**: it shows what is ready and what still needs doing. The server checks (disk, HTTPS, backups) appear after a moment.
3. Fill in the registered name, TIN and address, and confirm the VAT setting with your accountant.
4. If you want to look around first, choose "Start over" in Setup to clear the sample data before real entries.

## 4. Add your team

1. Open **Team** and create one account per person (about 30 is fine). Everyone gets their own username and password, so the audit log shows who did what.
2. Roles:
   - **Viewer**: can look but not change anything.
   - **Staff**: can create invoices, bills, quotations, stock moves and reconcile the bank.
   - **Administrator**: everything, including closing the books, numbering, warehouses, backups and users.
3. **Payroll access** is a separate switch. Give it only to the people who may see salaries.
4. Make a trusted second person an administrator so a lost password does not lock you out.

## 5. Load your real data

1. Business setup: chart of accounts is already Philippine-style. Bring in your existing customers, suppliers, items and any extra accounts in one go under Import data (CSV from Excel; download the template, fill it in, and the preview shows any problems before anything is saved). Or add them one by one. Items (set the reorder level, and serial or batch tracking for booths and felts).
2. Cost centers and projects: add your cost centers (for example Sales, Installation, Administration, Warehouse) in Setup, and register current projects under Projects.
3. Opening balances: post one journal entry dated the day before you begin, covering bank, equipment, loans and equity (you can load it from a CSV under Import data, type Journal entries). Receivables, payables, VAT and stock are kept by invoices, bills and stock records, so enter open invoices and bills with their original dates and record opening stock under Inventory. Your accountant can prepare the figures from your last closing.
4. Fixed assets: add existing equipment and vehicles under Fixed assets, choosing "Already recorded" and the month they are already depreciated through, so they match your opening balances.
5. Payroll: add employees with their rates and leave credits, review the holiday calendar and payroll rates under Payroll > Settings.

## 6. Backups (this is what protects your books)

- The server saves a database copy about once a day and keeps the latest 14. They sit on the same disk, so they protect you from mistakes, not from losing the disk.
- **Download a backup yourself at least once a month**: Setup > Backup, "Download backup". Keep it in Google Drive or on a USB drive. The checklist turns green when you have done this.
- To restore: Setup > "Restore from file", choose the backup file. This replaces everything, so test it first on a spare service if you can.

## 7. Updating the system later

Upload the new version's files to the same GitHub repository. Render redeploys automatically and your data stays on the disk. While it redeploys, the system is unavailable for a minute or two, so do it outside office hours.

## 8. Your own address (optional)

In Render, open the service > Settings > Custom Domains and add, for example, `accounting.tcn.com.ph`. Render shows the DNS record to add where your domain is managed.

## 9. A simple monthly routine

1. Record all invoices, bills, payments and payroll for the month.
2. Reconcile each bank account (Bank reconciliation).
3. Check the Overview for overdue invoices, bills and the BIR dates.
4. Run the VAT and withholding summary and the SLS/SLP lists for your accountant.
5. When the month is reviewed and filed, **close the books** through the last day of the month (Setup).
6. Download a backup.

## Please remember

- The system helps you prepare BIR figures. It does not file anything. Confirm rates, forms and due dates with your accountant, and review the payroll rates and the holiday list every year.
- Ask your accountant whether your computerized books need to be registered with the BIR.
