# Developer and operator handover

See [architecture, ingestion, recommendation, database and retention](internship-operations.md) and [performance report](internship-validation.md).

## Local setup

Use Node 22 or newer, npm workspaces and a dedicated MySQL 8 database with InnoDB. Local tests also ran against XAMPP MariaDB 10.4.32. In the repository root run `npm ci`, `npm run build`, then `npm start`. The backend runs JavaScript directly. Vite development uses `npm run dev` and proxies /api to port 3000. If that port is busy, use a free PORT and the built application on the same origin. The checked local instance is bound to 127.0.0.1 on port 3001. Keep secrets in an ignored .env or the deployment secret manager. Do not commit real credentials or copy the locally edited .env.example into an image.

- Database connection uses MYSQL_URL or DATABASE_URL, alternatively DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME. DB_SSL enables verified TLS. Supply DB_CA for a private CA. Ensure the server packet limit accommodates PDF uploads. Verify database and OS clocks use UTC. Set DB_POOL_SIZE per process.
- Use a unique high-entropy JWT_SECRET shared by replicas. Production requires this. SESSION_HOURS defaults to 12. ADMIN_LOGIN and ADMIN_PASSWORD bootstrap the first administrator only. Existing credentials are retained. ADMIN_EMAILS controls Google administrator assignment. Do not grant students administrator emails. ALLOWED_DOMAIN and GOOGLE_CLIENT_ID control college Google SSO. Register the exact browser origin with the college identity provider. COLLEGE_NAME controls branding.
- Registration with SMTP_URL and SMTP_FROM uses a six-digit code, ten-minute validity, five attempts and a one-minute resend wait. Require authenticated, encrypted mail delivery. The development fallback is Admin → Students → Issue registration code. Compare the college card and enrolled email in person before sharing the one-time code privately. Production requires explicit CDC_IN_PERSON_CODES=true for that fallback. Students choose a new password during registration. An old unchanged email-based password is refused. Use institutional recovery or verified SSO. Existing officers can scope an administrator through the users.internship_scope value using a controlled DBA change and session revocation. Empty scope grants full administrator access. The scope must exactly match users.department.
- PORT defaults to 3000. BIND_HOST can restrict listening to loopback. TRUST_PROXY must match the exact trusted proxy layout. Never expose the application port directly with forwarded headers trusted. DATA_DIR holds the existing guides, logos and development signing material. MAX_PDF_MB applies to guides. Internship PDFs have a separate 3 MiB limit.
- INTERNSHIP_WORKER=off disables inline collection. Run one standalone worker with `npm run worker` when disabled. INTERNSHIP_AUTO_PUBLISH=false requires manual moderation for new imports. Campus submissions and optional feeds are always reviewed. UNSTOP_AUTHORIZED=true and INTERNSHALA_AUTHORIZED=true require documented authorization before enabling the corresponding source. UNSTOP_ENABLED=false forces it off. APPROVED_INTERNSHIP_FEEDS is a JSON array of reviewed objects with key, url, employer, permission, optional location and category. No real feed permissions are bundled.
- VALKEY_URL enables shared cache and limiter storage. Use an isolated private database, authenticated encrypted connections across hosts and protect it from untrusted writers. API_IN_FLIGHT and API_WAIT_LIMIT control admission. The final 500-user benchmark used API_WAIT_LIMIT=512. The normal default is 384. CLAM_HOST and CLAM_PORT (3310) identify a private ClamAV service. Production uploads fail closed if scanning is unavailable. METRICS_TOKEN is a separate random monitoring bearer credential.

## API contracts

Prefix the following paths with /api. JSON writes require Content-Type application/json and X-Requested-With set to fetch. File writes require the same custom header and multipart field pdf. Send the same-origin cdc_session cookie. Public employer intake and registration do not require an existing session. User identity comes from the server-side account check. Errors use an error message and HTTP status. Expect 400 validation, 401 sign-in, 403 scope, 404 missing, 409 stale version, 410 closed, 429 limits and 503 temporary failure.

| Method and path | Contract |
|---|---|
| POST /auth/registration-code | College email, delivers a short-lived code through SMTP |
| POST /admin/student-code | Full admin, email and verified boolean after in-person check. Display once |
| POST /auth/register | Email, code, name, password, department and batch |
| POST /campus-openings | Company, contact, title, city, mode, duration, pay, amount for paid, departments[], eligibility, deadline YYYY-MM-DD, url, india=true, optional years, description, schedule, skills, category. Returns 202 |
| GET /internships and /internships/version | Compatibility snapshot and revision marker |
| GET /internships/discover | search, department, region, location, mode, category, schedule, skill, company, role, pay, minimum, sort, saved=1, limit and cursor. Returns jobs, facets, totalMatches, nextCursor, version, failed and lastSuccess |
| GET or PUT /internships/preferences | Department, year, minimum and arrays roles, skills, industries, locations, pay and modes |
| PUT or DELETE /internships/:id/save | Idempotent student bookmark |
| GET /internships/:id/open | Check stored visibility and redirect to the source. No automatic application |
| POST /internships/:id/apply or /confirm | Self-report application or offer |
| POST /internships/:id/status | stage, version and optional note. Refresh after 409 |
| GET /internships/mine or /internships/:id/history | Own snapshots or event and evidence history |
| POST /internships/:id/offer or /certificate | Upload private evidence |
| GET /internships/documents/:uid/:id/:kind | Owner or authorized officer downloads the latest version |
| POST /internships/:id/report | reason text |
| GET /admin/internships | Compatibility report |
| GET /admin/internships/applications | search, stage and cursor. Returns records and nextCursor |
| GET /admin/internships/students/:uid/:id/history | Scoped student timeline |
| GET /admin/internships/analytics or /export | Aggregates or streamed CSV. Export contains student data |
| GET /admin/internships/verifications or /verifications/:id/file | Oldest 100 pending requests or version-specific download |
| POST /admin/internships/verifications/:id/decision | decision verified or rejected, note required for rejection |
| GET /admin/internships/listings | Central review inventory |
| PUT /admin/internships/listings/:id | review pending, approved or removed |
| PUT /admin/internships/listings/:id/state | ACTIVE, CLOSED, ARCHIVED, UNVERIFIED or EDIT for submitted fields. Edits return to review |
| GET or PUT /admin/internships/sources | Coverage, health and runs, or update board, tier, enabled, permission, inherit and minutes |
| PUT /admin/internships/sources/geography | Central admin only. Send the settings object from GET sources. See [region settings](internship-geography.md). |
| POST /admin/internships/sources/sync | board, schedules a job with 202 |
| PUT /admin/internships/mappings | department and comma-separated keywords |
| GET /admin/internships/reports and PUT /admin/internships/reports/:id | Inspect or resolve a report |

## Deployment and recovery

1. Provision a private MySQL primary, storage, encrypted backups, SMTP or SSO, DNS, TLS and a scanner. Allow outbound requests only to approved public endpoints. Protect shared credentials and restrict source editing to the CDC team. Test backup recovery before initialization.
2. Prepare an operator-owned environment file and certificate directory outside Git. Set PORTAL_ENV_FILE to the file and PORTAL_TLS_DIR to a directory containing fullchain.pem and privkey.pem. The database address must be reachable from containers. Use port 3000 internally. Run `docker compose -f deployment/compose.yaml config -q` followed by `docker compose -f deployment/compose.yaml up -d --build` only during an authorized rollout.
3. Two API containers share a volume behind NGINX. The worker is separate. The sample Compose setup uses one host, one cache and a single proxy and depends on external MySQL. The app can degrade to local caching if Valkey disconnects. The initial Compose startup waits for Valkey. Restrict network membership. Enable managed certificate renewal, scanner signature updates and a firewall. Replicate volumes or use private shared storage before deploying across hosts. Load balancing within one host does not protect against host failure.
4. Check /health/live and /health/ready. Restrict /metrics and /health/worker to bearer-authorized monitoring on the internal network. Configure deployment/monitoring/prometheus.yml, mount the token at /run/secrets/portal_metrics, load alerts.yml and import dashboard.json in Grafana. Connect an approved Alertmanager receiver separately. Inspect source health and actual application and evidence workflows before admitting students.
5. Use daily encrypted consistent MySQL backups including BLOBs, database logs for point-in-time recovery and independent copies of DATA_DIR and managed secrets. Store off-host. On local Windows development the small-database script backend/scripts/local-snapshot.ps1 uses Windows DPAPI tied to the current user. Its RestoreFile option restores only to a new database on isolated port 33927. It requires XAMPP tools and never overwrites the primary. It is not a portable production backup.
6. For recovery stop writes, recover MySQL into a new instance, restore matching guide storage, run migration validation and reconcile user counts, application keys, history and evidence digests. Use a separate cache namespace. Reopen reads before writes after approval. Run restore drills and define recovery time and data loss objectives with college IT.

## Infrastructure and costs

No subscription API or paid AI model is required. Local checks used existing hardware and software. Hosting, energy, maintenance, storage, SMTP, monitoring and backup costs were not measured. A pilot can begin on a 4–8 core host with 8–16 GB RAM and SSD plus database and storage backups. For a larger deployment start by testing two 4–8 vCPU API instances, a 2–4 vCPU worker and a separate 8–16 vCPU database with 16–32 GB RAM. Size Valkey and upload storage from measured traffic. At 50,000 users, two maximum-size PDFs each consume about 293 GiB before previous versions, additional applications, database overhead and backups. Require performance evidence before buying or promising capacity.
