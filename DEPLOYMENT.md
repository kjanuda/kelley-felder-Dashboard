# KF Insight — GitHub → Supabase → Vercel
Public dashboard; private admin uploads. This application uses PostgreSQL directly via node-postgres. Supabase Auth/API keys are not needed for the existing app.

## 1. Back up and test
- Keep the real existing project's ignored .data/report-state.json and original source spreadsheets privately backed up. Do not overwrite that file with another project copy.
- Apply the stock-history update inside the existing project. Run npm.cmd ci, npm.cmd test, npm.cmd run build.
- Create a private GitHub repository. Never push .env.local, .data, raw CSV/Excel files, secrets, or any documentation containing private figures. Inspect git status --short and git diff --cached --stat before committing. If a sensitive file has already been tracked, stop and remove it from the index/history before pushing, and rotate exposed credentials.
- For a clean repository use git init, git add only approved source files, git commit, git branch -M main, git remote add origin YOUR_PRIVATE_REPOSITORY_URL, git push -u origin main. If already initialized/linked, use existing remote.

## 2. Provision Supabase
- https://supabase.com/dashboard : New project, choose organization, region near hosting region, strong database password, confirm billing/capacity.
- Connect → Transaction pooler (port 6543) URI for Vercel. Set it in DATABASE_URL; fill the password placeholder privately. Use SSL (sslmode=require or stronger as appropriate to the supplied URI). URL-encode special characters in the password.
- A Session pooler (port 5432) URI is also suitable for the one-time local data seed. The server database role must own the tables / be permitted to create them. Never use a public anon key for DATABASE_URL. Do not put database credentials into NEXT_PUBLIC_* variables.
- The application creates kf_reports and kf_stock_history automatically. RLS is enabled, and the anon/authenticated roles are denied access to both tables. The application's server-side PostgreSQL owner connection is used for reads/writes.

## 3. Seed existing local reports before publishing
- Keep your current .data/report-state.json in the main project folder.
- In .env.local add DATABASE_URL=YOUR_PRIVATE_SUPABASE_URI (for seed you may use session pooler). Keep existing ADMIN_PASSWORD and SESSION_SECRET, or use npm.cmd run setup if .env.local is missing.
- npm.cmd run seed
- This only copies local reports into an empty destination. Never run it against a populated production database to replace data.
- Available prior stock snapshots and current inventory will be archived with their own actual dates; older lost snapshots cannot be recreated from totals alone.
- Check the Supabase Table Editor: kf_reports, kf_stock_history. Do not make tables accessible by public REST policies.

## 4. Deploy on Vercel
- https://vercel.com/new → Import the private repository; framework Next.js; root directory containing package.json; Node.js 22.x.
- Use a business-appropriate Vercel plan; Hobby is restricted to personal/non-commercial use.
- Add server-only production environment variables: DATABASE_URL (Supabase transaction pooler URI), ADMIN_PASSWORD (16+ characters), SESSION_SECRET (32+ characters, high entropy). Never paste secrets into GitHub or chat.
- Deploy. Make the production deployment public only after it is approved to expose company dashboard data. The admin remains password protected, but the public reports API contains approved stock details and sales quantities.
- Test /, /stock, /inventory, /sales, /grn, /comparison, /admin, /api/reports, /api/stock-history.
- Confirm the stock-history index reports persistent:true and that the expected seeded snapshot dates are available. Upload a current Stock Report with Launch Date via Admin and publish; verify the date row in the database, dashboards, and history tab. Re-upload the same date and confirm it is replaced, not duplicated. Test a different date against a staging database before production.
- Use a separate staging database for Preview deployments. Production deploys should use the production DB. Never run tests against production.
- Subsequent Git pushes redeploy code, not report data. Upload through hosted /admin; local uploads update the live site only if explicitly connected to the same production DB.

## Stock archive design
- kf_reports contains the current versioned dashboard data and existing retention limits.
- kf_stock_history stores the actual inventory and ageing snapshot each date in PostgreSQL. New stock data and archive changes are atomic. Same date replaces only the relevant part; distinct dates are preserved. No automatic daily deletion.
- Daily snapshots and month-end/latest-available options are available on Stock report and Stock ageing History tabs, with actual dates. An absent true month-end is not fabricated. Historical stock analysis intentionally does not use today's rolling sales data.
- The archive grows with uploads; set Supabase storage/billing alerts and backup strategy. Keep original files privately. Raw Excel files are not stored in the database. Local storage still has only the original retention, so extended history requires PostgreSQL.
- Existing Sales/Purchase replacement rules remain: for daily/weekly data, include all rows from the beginning of each replaced month to the latest reported date, use preview, and publish. Do not upload delta-only files.
- Admin authentication is the existing shared admin key and signed session; this is not multi-user identity management. Protect credentials and consider additional rate limiting at hosting level.
