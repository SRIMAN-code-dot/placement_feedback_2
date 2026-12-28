**Internship module update** — See [operations and verification](docs/internship-operations.md) for current installation, source permissions, security settings, schema changes, test results and deployment instructions. The original account setup below now requires college SSO or email verification. Set a strong ADMIN_PASSWORD on new databases and a shared JWT_SECRET in production.

# PSG iTech Placement & GATE Preparation Portal

A production-ready web platform built for **PSG iTech Career Development Centre (CDC)** so students can browse company-wise interview preparation guides and GATE study materials in an interactive, read-only browser PDF reader, while administrators manage folders, PDFs, and student access from a dedicated dashboard.

---

## Key Features

### Student Portal (`/`, `/gate`, `/about`, `/rules`)
- **College Email & Password Login + Google SSO (`@psgitech.ac.in`)**:
  - **Email & Password (Primary)**: Students sign in with their `@psgitech.ac.in` email and password. Unregistered students can click **Create account** right on the login page, fill in their college email, full name, department, and batch year; their initial password is their **college email address**, and they are prompted to change it immediately upon registration/first sign-in.
  - **Google SSO**: Students can also sign in with their college Google Workspace account (`email_verified` + `hd` domain check enforced server-side).
- **Two Curated Tracks**: Separate sidebar navigation for **Interview Prep** (company folders) and **GATE Materials** (subject/stream folders).
- **Folder Search, Filters & Quick-Find**: Filter by department/stream, year, sort order, or starred **Favourites** (synced in MySQL across devices), plus instant keyboard navigation (`/` and `Ctrl/⌘ + K`).
- **Interactive 3D Hero & Modern UI**: Three.js orbital document globe (drag-to-rotate with smooth return), Google Classroom-inspired color & geometric folder patterns, light/dark themes, and multi-PDF folder pickers.
- **High-DPI Browser PDF Reader (`/read/:id`)**:
  - Renders crisp canvas pages lazily with PDF.js (`pdfjs-dist`).
  - **OneNote-style study tools**: smooth **Pen**, textured **Pencil**, **Highlighter** swatches, stroke thickness slider, **Eraser**, **Undo**, and **Clear**.
  - Annotations are saved privately per student account in MySQL (`highlights` table) with offline `localStorage` fallback.

### Admin Dashboard (`/admin/*`)
- **Overview Analytics**: Live totals (companies, published PDFs, guide views, students), 14-day daily activity bar chart, recent student reads, and most-read guides leaderboard.
- **Company & GATE Folder Management**: Create, edit, and delete Placement & GATE folders with automatic distinct bright colors, optional custom logos, department/stream chips, and topic tags.
- **Multi-PDF Upload & Replacement**: Drag-and-drop PDF upload with progress bar, year/label metadata, live preview, replace, and delete.
- **Student Access Management**: Search, filter (`All` / `Active` / `Disabled`), enable/disable student accounts (with immediate JWT token revocation via `token_version`), or remove accounts.
- **Live Student Preview**: Switch seamlessly between Admin Dashboard and **Student View** to inspect published content.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, React Router v7, Vite 6 (served via Express middleware in dev and `frontend/dist` in prod), Three.js, PDF.js (`pdfjs-dist`) |
| **Backend** | Node.js 20+, Express 5, Helmet CSP, Multer, JWT (`jsonwebtoken`), `bcryptjs`, `google-auth-library`, `express-rate-limit` |
| **Database** | MySQL 8.0+ (`mysql2/promise`, InnoDB, foreign keys, `utf8mb4_unicode_ci`) |
| **Storage** | Private local/volume disk storage (`DATA_DIR/uploads/guides` & `DATA_DIR/uploads/logos`) |

---

## Project Structure

```text
e:\feedback_psg\
├── backend/
│   ├── package.json
│   ├── scripts/
│   │   └── seed-demo.js            # Optional demo data + sample PDFs generator
│   └── src/
│       ├── app.js                  # Express app, Helmet CSP, CSRF check, API & React SPA fallback
│       ├── server.js               # Startup entrypoint (DB init + graceful shutdown)
│       ├── config/
│       │   └── env.js              # Environment loader (.env + MySQL + storage paths)
│       ├── db/
│       │   ├── pool.js             # MySQL2 connection pool & transaction helper
│       │   ├── init.js             # Auto-creates schema/tables & initial admin account
│       │   └── schema.sql          # Standalone SQL script for MySQL Workbench
│       ├── middleware/
│       │   ├── auth.js             # HTTP-only JWT cookie + token_version revocation
│       │   ├── csrf.js             # X-Requested-With custom header CSRF guard
│       │   ├── errorHandler.js     # Centralized HttpError & 404/500 responses
│       │   ├── rateLimit.js        # Sign-in rate limiting
│       │   └── upload.js           # Multer disk storage + magic-byte validation (%PDF-, PNG/JPG/WebP)
│       ├── routes/
│       │   ├── health.routes.js    # GET /api/health
│       │   ├── auth.routes.js      # Google SSO, Admin login, logout, session & password change
│       │   ├── catalog.routes.js   # Folders, private logo/PDF streaming, favorites & highlights
│       │   └── admin.routes.js     # Admin CRUD for folders, guides, students, and analytics
│       ├── services/
│       │   └── companyService.js   # Company/guide queries & slug helpers
│       └── utils/
│           ├── palette.js          # Auto-assigned 64-color bright palette
│           ├── storage.js          # Safe upload path helpers & cleanup
│           └── validators.js       # Input & annotation sanitization
├── frontend/
│   ├── package.json
│   ├── vite.config.js              # Vite React config & manual vendor chunks
│   ├── index.html
│   ├── public/
│   │   ├── theme-init.js           # Pre-paint dark/light theme initializer (CSP-safe)
│   │   ├── fonts/                  # Local Inter variable woff2 fonts
│   │   └── img/logo.png            # PSG iTech branding logo
│   └── src/
│       ├── main.jsx                # React root + BrowserRouter + providers
│       ├── App.jsx                 # Protected routes + PDF reader overlay controller
│       ├── api/client.js           # Fetch & XHR upload client
│       ├── context/                # AuthContext, ThemeContext, ToastContext
│       ├── utils/format.js         # Date/size formatting, color contrast, shape mapping
│       ├── components/
│       │   ├── common/             # Brand, Icon, Modal, Sidebar, SceneCanvas, BannerShapes, TagChips, PasswordModal
│       │   ├── student/            # CompanyCard, SearchDock, FolderPickerModal, QuickFindPalette
│       │   ├── admin/              # CompanyFormModal, GuideUploadModal
│       │   ├── reader/             # PdfReaderOverlay (PDF.js canvas + Pen/Pencil/Highlighter)
│       │   └── info/               # AboutView, RulesView
│       ├── pages/
│       │   ├── LoginPage.jsx
│       │   ├── StudentPage.jsx
│       │   └── admin/              # AdminLayout, AdminOverviewPage, AdminFoldersPage, AdminFolderDetailPage, AdminStudentsPage
│       └── styles/app.css          # Theme tokens, layout, folder animations, reader & responsive CSS
├── data/                           # Persistent upload & session secret storage (gitignored)
├── .env.example                    # Environment variable template
├── Dockerfile                      # Multi-stage production Docker build
└── package.json                    # Root npm workspace scripts
```

---

## Database Setup (MySQL & MySQL Workbench)

### Tables
The database (`placement_guides`) uses 6 normalized InnoDB tables defined in [`backend/src/db/schema.sql`](backend/src/db/schema.sql):
1. **`users`**: Stores admin credentials and `@psgitech.ac.in` Google SSO student profiles (`active`, `token_version` for instant session revocation).
2. **`companies`**: Stores both Placement (`category='placement'`) and GATE (`category='gate'`) folders, auto-assigned color, logo filename, departments, and topics.
3. **`guides`**: Stores multiple PDFs per folder (`company_id` FK -> `companies.id ON DELETE CASCADE`), year, label, stored UUID filename, size, and update timestamp.
4. **`favorites`**: Composite primary key `(user_id, company_id)` syncing student starred folders across devices.
5. **`activity`**: Logs student guide views (`guide_id`, `user_id`, `kind`, `at`) powering the Admin Overview analytics.
6. **`highlights`**: Stores per-student private PDF highlighter & OneNote ink strokes (`PRIMARY KEY (user_id, guide_id)`).

### Inspecting / Initializing in MySQL Workbench
1. Open **MySQL Workbench** and connect to your MySQL 8.0+ server (e.g. `127.0.0.1:3306` locally, or your college server host).
2. You can either:
   - Let the backend initialize tables automatically on first start (`initDb()`), **or**
   - Open [`backend/src/db/schema.sql`](backend/src/db/schema.sql) in MySQL Workbench (**File → Open SQL Script**) and execute it (**⚡** icon) to inspect the schema and ER diagram immediately.
3. Refresh the **Schemas** panel in MySQL Workbench to browse `placement_guides` tables and run `SELECT` queries.

---

## Google SSO Setup (`@psgitech.ac.in`)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services → OAuth consent screen**:
   - Choose **Internal** if using your `@psgitech.ac.in` Google Workspace organization (recommended so Google itself restricts access to college accounts), or **External** during testing.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorised JavaScript origins**:
     - `http://localhost:3000` (local dev & production preview)
     - `https://your-college-domain` (production deployment)
4. Copy the generated Client ID into `GOOGLE_CLIENT_ID` in `.env`.
5. *(Optional)* Add any CDC staff emails to `ADMIN_EMAILS` in `.env` (comma-separated) if they should also gain Admin access via Google SSO; otherwise, admins sign in via the **Admin** tab using `ADMIN_LOGIN` and `ADMIN_PASSWORD`.

---

## Local Development Setup

### Prerequisites
- **Node.js 20+** (`node -v`)
- **MySQL 8.0+** running locally or accessible remotely

### Steps
1. **Install dependencies** (installs root, `backend`, and `frontend` workspaces):
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill in your MySQL credentials, `ADMIN_PASSWORD`, and `GOOGLE_CLIENT_ID`:
   ```bash
   cp .env.example .env
   ```
3. *(Optional)* **Seed sample folders & demo PDFs** (only inserts if `companies` table is empty):
   ```bash
   npm run demo
   ```
4. **Run in Development Mode** (starts unified Express + Vite HMR server on a single port):
   ```bash
   npm run dev
   ```
   Open **<http://localhost:3000>** in your browser (both frontend HMR and `/api/*` run on port `3000`).

---

## Production Build & Deployment

### Option A: Single Node Process (Express serves React build + API)
1. Build the React app into `frontend/dist`:
   ```bash
   npm run build
   ```
2. Set `NODE_ENV=production` in `.env` (and `TRUST_PROXY=1` when deployed behind Nginx / Cloudflare / Render / college reverse proxy).
3. Start the production server:
   ```bash
   npm start
   ```
   Express serves the compiled React SPA and `/api/*` routes together on `http://localhost:3000` (or `PORT`).

### Option B: Docker
```bash
docker build -t psgitech-guides .
docker run -d -p 3000:3000 -v guides-data:/data --env-file .env --name placement-guides psgitech-guides
```

---

## File Storage & Security Notes

- **Private File Storage**: Uploaded PDFs (`DATA_DIR/uploads/guides`) and logos (`DATA_DIR/uploads/logos`) are **never** exposed as public static directories. They are saved with random hex filenames, verified using file **magic bytes** (`%PDF-`, PNG, JPG, WebP), and streamed only to authenticated requests via `/api/guides/:id/file` and `/api/companies/:id/logo`.
- **Persistent Disk**: Always mount or back up `DATA_DIR` (alongside your MySQL database) so uploaded PDFs, logos, and `.session-secret` persist across server restarts or redeployments.
- **Session & CSRF Protection**: Sessions use `HttpOnly`, `SameSite=Lax` JWT cookies with server-side `token_version` invalidation (disabling a student or changing a password invalidates existing tokens immediately), rate-limited auth endpoints, strict Helmet CSP headers, and `X-Requested-With: fetch` verification on all mutating `/api` requests.
