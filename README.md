# Apex Portal

A website with a 3 x 3 animated home page. The 9th button, **Apex Data Input**, opens a login page
(login name, password, department). After login you upload a Word (.docx) document, edit it online,
save it in the database and download it again as Word.

```
apex-portal/
  database/schema.sql      <- run in MySQL Workbench
  backend/                 <- Node.js + Express (API and web server)
    server.js  db.js  seed.js  .env.example  package.json
  frontend/                <- HTML, CSS, JavaScript (served by the backend)
    index.html (home)  login.html  dashboard.html  css/  js/
```

## How the rules you described are built in

| Rule | How it works |
|---|---|
| 9 buttons, 3 rows x 3 columns | `frontend/index.html` |
| 9th button opens login | Apex Data Input -> `login.html` |
| Login name + password + department | Department list comes from the database |
| Departments | MS/NS1, QA, PMG, D&E-CS, D&E-SS, Finance |
| Default user password `bel@123` | New users and "reset" get `bel@123` unless admin types another |
| Only **one** admin for all departments | One admin row; the admin can log in under any department, sees all departments' documents, and the admin account cannot be deleted |
| Admin sets passwords | Admin panel on the dashboard: add user, set password, reset to default, delete |
| Upload a Word document, editable | Upload `.docx` -> opens in an online editor -> Save -> Download `.docx` |
| Department separation | A normal user only sees and edits their own department's documents |

> Passwords are stored as bcrypt hashes in MySQL, never as plain text.

---

## Step-by-step: how to run

### 0. Install these once
1. **Node.js** (LTS version) from https://nodejs.org  - check with `node -v`
2. **MySQL Server + MySQL Workbench** from https://dev.mysql.com/downloads/
3. **VS Code** from https://code.visualstudio.com

(Python is **not** required for this project. Everything runs on Node.js.)

### 1. Create the database (MySQL Workbench)
1. Open MySQL Workbench and connect to your local server.
2. `File -> Open SQL Script...` and choose `database/schema.sql`.
3. Click the **lightning bolt** button to run it.
4. In the left panel click refresh. You should see the database `apex_portal` with tables
   `departments`, `users`, `documents`.

### 2. Configure the backend (VS Code)
1. `File -> Open Folder...` and open the `apex-portal` folder.
2. Open the terminal: `Terminal -> New Terminal`.
3. Run:
   ```bash
   cd backend
   npm install
   ```
4. Make a copy of `.env.example` named `.env` (in the `backend` folder) and fill it in:
   - `DB_PASSWORD` = your MySQL root password
   - `JWT_SECRET`  = any long random text
   - `ADMIN_PASSWORD` = the password **you** want for the admin (min 8 characters).
     If it contains `#`, put it in double quotes: `ADMIN_PASSWORD="My#Secret99"`

### 3. Create the admin and starter users
```bash
npm run seed
```
This creates:
- the **admin** (login name `admin` by default, password from your `.env`)
- one starter user per department, all with the default password **bel@123**:

| Department | Login name |
|---|---|
| MS/NS1 | `ms_ns1` |
| QA | `qa` |
| PMG | `pmg` |
| D&E-CS | `de_cs` |
| D&E-SS | `de_ss` |
| Finance | `finance` |

### 4. Start the website
```bash
npm start
```
Open **http://localhost:3000** in your browser.

### 5. Use it
1. Click **Apex Data Input** (button 9) -> login page.
2. Log in as a department user (for example `qa` / `bel@123` / `QA`).
3. Drag a `.docx` file onto the upload box and click **Upload**. The editor opens.
4. Edit, press **Save** (or Ctrl+S), then **Download .docx** to get the edited Word file.
5. Log in as `admin` to add users, set passwords and see every department's documents.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `ER_ACCESS_DENIED_ERROR` | Wrong `DB_USER` / `DB_PASSWORD` in `.env` |
| `ER_BAD_DB_ERROR` / unknown database | Step 1 not done. Run `schema.sql` again |
| `ECONNREFUSED 3306` | MySQL server is not running. Start it (Windows: Services -> MySQL) |
| `ER_NOT_SUPPORTED_AUTH_MODE` (older tools) | In Workbench run: `ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'yourpassword';` |
| Admin password does not work | Re-run `npm run seed -- --reset-admin` after fixing `.env`. The seed prints how many characters it read; if fewer than you typed, quote the password |
| Port 3000 busy | Change `PORT` in `.env` |
| "Cannot reach the server" on the login page | Open the site through `http://localhost:3000`, not by double-clicking the HTML file |

## Good to know
- **Formatting:** the editor keeps headings, bold/italic/underline, lists, tables, links and images.
  Complex Word features (headers/footers, text boxes, tracked changes, exact fonts and page layout) are
  simplified. **Original** always downloads the untouched file you uploaded.
- Only `.docx` is accepted (old `.doc` must be saved as `.docx` first). Max 10 MB.
- The other 8 buttons show a "not set up yet" message. Tell me what each should do and I can build them.
- For real use on a network, put the site behind HTTPS and use a strong `JWT_SECRET`.
- If someone forgets their password, the admin uses **Set password** (empty = back to `bel@123`).
