# PSG iTech internship discovery

## What changed

The old worker had two dedicated city searches, a common polling interval and due-time ordering. Splitting location strings on commas mixed cities with states. Coimbatore broke ties, but a student without saved location preferences received no weighted proximity signal. The old admin reports could not distinguish regional supply and student outcomes.

The portal still uses React, Vite, Node.js, Express, MySQL-compatible storage, the existing SQL job queue, and optional shared Valkey through the Redis client. No paid dependency or external geocoding call was added.

## From employer to student

1. On startup the worker adds missing registry entries. Existing enablement and permissions survive. Production sources require approval and a permission reference before activation. Use **Admin → Internships → Sources**. Public endpoints can change their terms or availability. Confirm institutional use and redistribution rights.
2. The scheduler reads enabled, due, unleased jobs under a transaction. Weighted round robin saves credits across workers. Oldest due time and board name decide among jobs in the selected tier. Unavailable tiers yield turns. One company board has one queue entry, with pagination and detail lookups where required.
3. Adapters check source identity, India availability, relevance and deadlines using the fields each provider supplies. Registry priority affects when a board runs. Each resulting job is classified independently by work site. Existing fingerprints, source references and moderation govern publication.
4. The worker stores the raw listing, normalized sites, proximity, extracted tags and revision. The authenticated discovery endpoint loads eligible candidates from storage. Changing filters never polls employers. The student opens the original listing to confirm details and apply.
5. Application status, offer evidence, certificates, review decisions and history use the existing workflow. The portal cannot infer an off-site application or an offer without a report or integration.

| Discovery tier | Target turns when all due | Base interval | Default physical score |
|---|---:|---:|---:|
| Within 75 km | 40% | 15 min | 100 |
| Remaining Tamil Nadu | 30% | 25 min | 80 |
| Remaining southern states and Puducherry | 20% | 45 min | 60 |
| Rest of India | 10% | 90 min | 35 |

These shares count dispatches. They do not dictate result counts, requests per provider, or compute time. If few nearby jobs exist, broader jobs are already eligible. Partial scans retain unmatched records. Complete scans use the existing missed-record policy. A transient error leaves previous records in place with a warning. The worker backs off with jitter, honours provider retry delays and parks after eight failures. Empty complete scans and unchanged responses use 1.5 times the base interval. A three-minute renewable lease and token guard publication. Idle workers poll every ten seconds. Expiry sweeps run every minute. Passed deadlines are also excluded at read time. After six hours without observation imported records are flagged, and the feed excludes those older than 72 hours on its next refresh.

## Sources and coverage

- [Youth4work](https://blogs.youth4work.com/jobsearch/search-jobs-api-mcp/) now has 31 city searches including the previous Coimbatore and Chennai searches. The 12 local targets include Sulur, Peelamedu, Saravanampatti, Singanallur, Mettupalayam, Pollachi, Tiruppur, Palladam, Annur, Avinashi and Karumathampatti alongside Coimbatore. Twelve TN and seven other southern searches complement national and discipline searches. Chennai keyword searches for [Agnikul](https://www.agnikul.in/careers/) and [IIT Madras](https://icandsr.iitm.ac.in/careers/current-openings) depend on Youth4work coverage. Neither institution supplies a direct feed here.
- Five additional [SmartRecruiters posting API](https://developers.smartrecruiters.com/docs/posting-api) boards had public Chennai postings during investigation. They are [Freshworks](https://careers.smartrecruiters.com/Freshworks), [NielsenIQ](https://careers.smartrecruiters.com/NielsenIQ), [Assystem](https://careers.smartrecruiters.com/ASSYSTEM), [Veolia](https://careers.smartrecruiters.com/Veolia) and [AXISCADES](https://careers.smartrecruiters.com/AXISCADESENGINEERINGTECHNOLOGIESLIMITED). The existing [Bosch Group](https://careers.smartrecruiters.com/BoschGroup) board has nearby priority. Postings demonstrate regional presence. Internship availability varies.
- Greenhouse, Lever and Ashby continue to supply individual employer boards. Approved RSS and Atom entries can carry a location. No new RSS endpoint was assumed. Internshala and Unstop remain permission-gated. LinkedIn, Naukri and AICTE remain outbound searches.
- Registry cards show provider and board, known locations and verified career links where available, interval, last success, active source references, consecutive failures and seven-day percentage of complete or unchanged runs. Multiple sources can reference one opening. Missing employer metadata remains unspecified.

## Geography and recommendations

The starting campus point (11.0662322, 77.0929009) is a documented campus lab in the [PSG iTech quarterly report](https://psgitech.ac.in/uploads/quarterlyreport/2025/Quarterly%20Report%20-%20July%20to%20September%202025.pdf). It can be changed by central administrators. The offline dataset adapts 1,104 places from [GeoNames India](https://download.geonames.org/export/dump/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The subset includes selected city and district records, ASCII spellings and aliases. Haversine distances use available work coordinates or approximate settlement centres, never travel time. Namesakes and missing localities can be ambiguous. Unknown distance remains blank. The unknown tier scores 15. A physical site in a neighbouring state can fall within the campus radius.

Employer year and department restrictions apply before ranking when the profile supplies those values. Profile preferences are self-reported. Department tags are inferred relevance and can overlap. Custom keyword mappings augment adapter output on subsequent refreshes. Missing eligibility still needs employer confirmation.

Default ordering groups preferred role matches first, then other positive professional evidence, then remaining eligible roles. Within each group the numerator is the weighted sum of the following factors, divided by configured applicable weight and scaled to 100.

| Factor | Weight | Meaning |
|---|---:|---|
| Role or industry | 30 | Preferred title or role family. Industry match alone receives half credit if a role was requested |
| Geography | 30 | Tier score divided by 100. Preferred cities or states replace physical defaults with match or no match |
| Skills | 20 | Fraction of preferred skills found |
| Department | 10 | Relevant department tag |
| Work mode and pay | 5 | Mean of stated preferences, including a monthly minimum if supplied |
| Freshness | 5 | Posted within seven days |

Remote India uses 100 for a preferred remote mode, 80 with no mode set and zero with other modes selected. Headquarters do not determine remote distance. Explicit remote filtering remains available. As a simple example, otherwise identical fully matched fresh roles with all factors configured score 100 nearby, 94 in Chennai and 88 in Bengaluru. Distance, date and ID settle default ties. Scores indicate relevance rather than selection probability.

## Filters, caching and reporting

- All India includes every eligible region. Tamil Nadu and South India filters are inclusive. The proximity choices are cumulative. City, state and radius must match the same physical site. The nearest matching site determines distance. Expanding the region requires a click and keeps other filters.
- Search, role, company, skill, inferred role type, industry, department, listed year, eligibility text, duration, schedule, work mode, pay, category, date and deadline filters combine. Options come from actual metadata. Sparse sources can leave options empty. Monthly bounds require an identifiable INR monthly range contained in the requested bounds. Unknown compensation stays undisclosed. Stipend sorting uses the monthly upper bound. Explicit sorting overrides default ordering.
- The server caches eligible groups, settings and rankings for 60 seconds with revision keys, local request coalescing and optional shared cache. Saved rankings stay local. The client requests 24 results by default, checks the version approximately every minute while visible, refreshes after five minutes and hides expired cards on a 15-second clock. A stale cursor prompts a refresh. Analytics cache for 15 seconds. Distances are persisted and recomputed on listing changes or campus geometry updates.
- Central officers can edit coordinates, radius, scores, weights, allocation, regional intervals, individual priority and custom interval, and department keywords. Settings are validated and audited. Use off-peak hours for campus changes because reclassification updates all listings in a transaction. Existing non-default intervals are treated as custom. Existing 30-minute defaults inherit the regional intervals.
- Analytics groups current active visible listings by nearest site. Department columns can overlap. Application outcomes use current listing geography and the officer's student scope. Reported offers and completions are timestamps, distinct from document verification. Missing listing matches use Unknown.
- Migration 002 adds geographical JSON, nearest city, state, country, distance and tier, configuration and scheduler state on the existing revision row, and source tier and interval controls. Composite indexes cover country/state/city, city/state/availability, tier/availability/lifecycle/distance and mode/pay/availability/lifecycle. Eligibility tags and browse indexes narrow database reads. Multi-site matching and ranking still scan cached eligible candidates on a result-cache miss. Large unique profiles, cold caches and frequent revision changes require separate capacity testing.

## Validation and limits

All 21 tests passed with disposable MariaDB and Chrome, including the existing failure, application, evidence and authorization tests. The populated fixture compared application, event and document records across migration replay and radius changes. The separate encrypted backup rehearsal retained 1 user and 64 listings, with zero application, event or document rows in that snapshot. Vite built successfully with a large-chunk warning. Production-mode Express served the built page with HTTP 200. Docker Desktop was unavailable for the image check.

A warm selection benchmark uses 1,000 synthetic matches, five warmups and 31 measurements without HTTP or result caching. The original median and p95 were 9.13 and 12.36 ms. After the change the repeatable script measured 5.22 and 9.93 ms. Another run reached 14.61 ms p95, so tail latency varied. Run `node test/load/regional-benchmark.js` to repeat.

Local k6 with 500 synthetic accounts, 250 listings, no shared cache and a peak of 50 virtual users recorded 1,737 HTTP requests, zero HTTP failures, 1,736 successful checks, 8.64 ms p95 and 35.01 ms p99. Peak API RSS was 145 MiB. This short mixed workload exercised cached discovery, application updates and admin analytics. It cannot establish 50,000-user capacity, provider uptime or coverage of every department.

## File map

- Under backend/src/services/internships, geography.js, india-cities.json and priorities.js supply classification, attribution and scheduling. adapters.js, feed-request.js, feeds.js, worker.js, india-sources.js, internship-feed.js, campus-jobs.js and unstop.js handle ingestion. model.js, discovery.js and internship-store.js handle indexing, scoring and delivery.
- backend/src/db/migrations/index.js and 002-geography.js install the additive migration. backend/src/routes/internship-management.js extends administration.
- frontend/src/pages/InternshipsPage.jsx, InternshipCard.jsx and InternshipTools.jsx extend the existing views.
- test/geography.test.js, test/internships.test.js, test/browser.js, test/load/run.js and test/load/regional-benchmark.js cover validation. The load runner now awaits the asynchronous app factory.
- This guide, internship-operations.md, internship-deployment.md and internship-faculty-briefing.html document the changes.
