# PSG iTech internship service

This guide supersedes the original portal setup notes for internships, registration and account removal. The feature shares the portal identity, design, MySQL connection pool and Express API. It adds an independently runnable worker. No paid AI or scraping service is required.

## Components and failure boundaries

```mermaid
flowchart LR
 Browser[React student and CDC pages] --> Proxy[HTTPS NGINX]
 Proxy --> API[Express API replicas]
 API --> Auth[JWT cookie plus database account check]
 API --> DB[(MySQL primary)]
 API --> Local[Bounded process cache]
 Local -.optional.-> Shared[(Valkey)]
 API --> Scanner[Private ClamAV]
 Worker[Node worker] --> Sources[Approved job boards and feeds]
 Worker --> DB
 DB --> Backup[Encrypted backup and recovery logs]
 Monitor[Prometheus and Grafana] --> API
```

- React 19, Router 7 and Vite 6 reuse the existing sidebar, authentication provider, toast system and CSS. The API client sends same-origin credentials and the portal header on writes. The app fetches cards from the portal only. Company logos can still be remote images under the content security policy.
- Express 5, Node 22 in Docker, mysql2 and InnoDB keep application state in one transactional store. The API does not reserve a database connection per signed-in student. Each process defaults to 12 connections, a 128-entry pool queue, 24 concurrent API requests and 384 waiting requests. Excess requests receive 503 with Retry-After. Size all processes together against database capacity.
- The worker runs alongside the API locally or through `npm run worker`. It takes a row lock to claim one due board, then releases the connection during network access. A 180-second lease renews every 45 seconds. A replacement worker can reclaim an expired lease. A fencing token blocks results from a superseded worker. A failed transaction rolls back. The next claim records the interrupted run.
- External sources are independent. A failed source cannot cause another source's inventory to close. If MySQL fails, authenticated reads and writes cannot safely continue. The API returns an error, keeps the session cookie on account lookup outages and does not fabricate a success. Protect MySQL, storage, ingress and network links with separate fault domains before promising availability.

## Source policy and ingestion

Greenhouse, Lever and Ashby expose individual company boards. SmartRecruiters adds public employer postings. Youth4work supports India searches, including Coimbatore and Chennai. Company identifiers and approved employer origins live in `internship-feed.js` and `india-sources.js`. The catalog in `adapters.js` seeds the database. A new ATS board requires review of its key, domain and provider terms before adding it to the catalog. Officers control approved entries, intervals and retry actions under Sources. Local development seeds public boards for evaluation. Fresh production installs seed disabled boards. Never promote development source approvals into production. Examine restored source permissions before network access.

Unstop and Internshala default to disabled. They require an authorization flag AND source approval. No employer login, CAPTCHA bypass or automated LinkedIn or Naukri collection is used. External search links do not contribute to feed totals. Public access does not guarantee republication rights, continuous availability or permanent pricing. Check [Greenhouse](https://docs.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api), [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api), [SmartRecruiters](https://developers.smartrecruiters.com/docs/posting-api) and [Youth4work](https://blogs.youth4work.com/knowledgebase/free-jobs-api-india/) before enabling them. Youth4work documents 60 requests per minute per IP. Run a single worker per egress IP initially. Request pacing is per process, so additional workers need an aggregate provider budget at the egress gateway.

An optional authorized RSS or Atom feed requires a fixed operator-configured HTTPS URL, key, employer, permission reference and optional India location and category. The feed must supply a validThrough date, India location evidence and a same-origin application link. Feed submissions require moderation. No government or research organization has been presumed to grant permission. Webhooks and employer application outcomes require a separate authorized employer connection. No such credentials are in this project.

The adapter contract accepts a registered board, config, checkpoint and mappings and returns jobs, optional partial/unchanged flags and a checkpoint. Greenhouse and Ashby support conditional requests when validators are supplied. Lever uses skip/limit, SmartRecruiters uses offsets and Youth4work resumes bounded page batches. Timeouts are nine seconds per request, with three attempts, jitter and Retry-After handling. Requests reject literal IP destinations, non-HTTPS URLs, redirects, non-public DNS addresses and oversized responses. Apply an outbound allowlist and block private and metadata networks outside the application too.

Regional intervals default to 15, 25, 45 and 90 minutes. Central officers can set 10–1440 minutes. See [regional operations](internship-geography.md). Unchanged responses extend the interval, failures back off and eight consecutive failures park a job until manual retry. Scheduling includes jitter. The worker checks for due work every ten seconds when idle. Deadline handling runs once per minute and discovery also excludes passed deadlines. Unexpectedly short provider responses and schema changes require monitoring. Disable a suspect source and inspect the last 50 runs before re-enabling.

Use source identifier hashes for exact repeats. Normalized company, title, location and canonical destination distinguish requisitions, with known tracking parameters removed. Equivalent records share a canonical ID and source references. Cross-domain near matches stay separate. Old application snapshots remain intact. A complete scan missing an opening hides it as UNVERIFIED, a second miss closes it. Partial scans do not retire unseen records. A failed source marks stored results stale. Six hours without observation makes an imported record unverified, with a 72-hour limit on discovery. Manual closure and archive survive worker updates. Campus submissions require approval and a deadline. No stored opening is a guarantee that an employer is still accepting applications.

## Discovery and recommendations

Explicit eligible departments and graduation years are distinct from inferred relevance. Missing values stay unknown. The department preference defaults to the student profile. Students can change preferences without changing the registrar record. Treat these preferences as self-reported. Indexed eligibility tags narrow the candidate group. Skills, aliases, locations, title and department terms support filtering. Options count records satisfying other selections. Within professional match groups the default score uses role or industry 30, geography 30, skill overlap 20, department 10, mode and pay 5, and recent posting 5. Unconfigured factors are omitted from the denominator. No score is shown for freshness alone. The score is relevance, never selection probability. Salary periods are not converted to guessed monthly pay.

The dashboard requests 24 rows by default, capped at 60. Cursor signatures bind the ranking to revision, filters and preferences. A changed result set returns 409. Refresh from the first page. Results are ranked in Node over a cached candidate group, not a full database text-search index. Very large inventories or many unique preferences will require profiling and possibly precomputed groups. Admin application pages use a student and listing keyset. The old list endpoints remain for compatibility and can still be expensive. Do not expose unbounded reports to student accounts.

Shared candidate sets and rankings use local and optional Valkey caching for 60 seconds. Concurrent misses coalesce in each API instance. Rankings use revision keys. Personal saves are overlaid after matching. Documents, student records and admin histories are never stored in the shared feed cache. Analytics cache entries last 15 seconds with separate application and feed revisions. The browser checks the revision at jittered 55–65 second intervals while visible, refreshes after five minutes and rechecks when visible again. The revision is cached up to ten seconds per layer. Session lifetime defaults to twelve hours. Cache failure falls back to process memory and bounded database access. Rate limits also fall back to per-instance protection. Distributed invalidation and login revocation should be monitored separately.

## Application and evidence lifecycle

```mermaid
flowchart LR
 Bookmark[Saved independently] --> Applied
 Applied --> Review[Under review]
 Review --> Shortlisted
 Shortlisted --> Interview[Interview scheduled]
 Interview --> Offer[Offer received]
 Offer --> Accepted
 Accepted --> Ongoing
 Ongoing --> Completed
 Applied --> Offer
 Applied --> Rejected
 Applied --> Withdrawn
```

Opening the destination does not apply. Only the student can report progress. Forward skips are permitted. Completed, rejected and withdrawn states are terminal. Rejection applies before acceptance. Updates lock the application, check its version, update the current state and append an event in one transaction. Student reports never imply employer confirmation. The dashboard distinguishes unique students and applications. Offer conversion uses distinct explicit OFFER_RECEIVED events divided by total applications. A skipped offer stage is not inferred. The current and milestone tables answer different questions.

Offer and certificate uploads record the student's report. PDF size is capped at 3 MiB. Marker checks and pdf-lib parsing reject encrypted, unreadable or active documents. Production requires ClamAV. The scanner checks the buffer before private storage and pending officer review. Scanner outages reject uploads. Previous files remain versioned. A replacement supersedes a pending version. Officers download the exact document ID, verify or reject with a reason. Review and audit records are appended. Evidence is stored as private MySQL BLOBs, served as attachments under authorization. Protect database volumes and backups with encryption. Consider dedicated encrypted object storage before very large document volumes. Approve retention and deletion policy with the institution before rollout.

## Data model and migration

```mermaid
erDiagram
 USERS ||--o| INTERNSHIP_PREFERENCES : configures
 USERS ||--o{ INTERNSHIP_SAVED : bookmarks
 USERS ||--o{ INTERNSHIP_APPLICATIONS : reports
 INTERNSHIP_LISTINGS ||--o{ INTERNSHIP_SAVED : saved
 INTERNSHIP_LISTINGS ||--o{ INTERNSHIP_TAGS : indexed
 INTERNSHIP_LISTINGS ||--o{ INTERNSHIP_SOURCE_REFS : identifies
 INTERNSHIP_SOURCES ||--o{ INTERNSHIP_SOURCE_REFS : supplies
 INTERNSHIP_SOURCES ||--|| INTERNSHIP_JOBS : schedules
 INTERNSHIP_SOURCES ||--o{ INTERNSHIP_SYNC_RUNS : records
 INTERNSHIP_APPLICATIONS ||--o{ INTERNSHIP_EVENTS : progress
 INTERNSHIP_APPLICATIONS ||--o{ INTERNSHIP_DOCUMENTS : versions
 USERS ||--o{ INTERNSHIP_AUDIT : acts
 INTERNSHIP_LISTINGS ||--o{ INTERNSHIP_REPORTS : flagged
```

The diagram includes logical relationships. Historical applications retain the original listing even if the source vanishes. Source checkpoints live in internship_sources, verification decisions in internship_documents, and normalized eligibility and skills in internship_tags. No duplicate student table is created. internship_role_mappings stores custom keywords. internship_revision holds transactional revision counters. registration_codes stores expiring verification digests.

Run a backup and test restore before startup. Startup executes db/init.js and versioned migrations under db/migrations. Migration 001 obtains a database lock, detects existing key collations, adds fields and indexes, backfills in batches, imports legacy files and creates history with legacy_unknown evidence. The portal_migrations marker prevents a replay. DDL can lock tables. Schedule maintenance and use one initialization process before starting replicas. Existing evidence copied into versioned storage temporarily increases database size. Do not allow direct DELETE on users through operational accounts. The old cascading relationship is retained for compatibility, while the admin endpoint now deactivates and revokes sessions. Verify aggregate counts, evidence checksums and scoped access before rollout. For rollback, pause writes and workers, restore into a separate database and switch back only after validation. Never overwrite newer student records without a reconciliation plan.

## Handover

[Deployment and API](internship-deployment.md) · [Tests and performance](internship-validation.md) · [File inventory](internship-changes.md) · [Faculty briefing](internship-faculty-briefing.html)
