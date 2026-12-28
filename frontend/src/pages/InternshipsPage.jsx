import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import { indexRow } from '../utils/internship-filters';
import { InternshipCard } from './InternshipCard';
import { Management, Preferences, stages, readable } from './InternshipTools';
const base = '/api/internships',
  staff = '/api/admin/internships';
const expand = {
  Coimbatore: 'Tamil Nadu',
  'Coimbatore and nearby': 'Tamil Nadu',
  'Tamil Nadu': 'South India',
  'South India': 'All India',
};
const regions = Object.fromEntries(
  [
    'Coimbatore',
    'Coimbatore and nearby',
    'Within 25 km',
    'Within 50 km',
    'Within 75 km',
    'Within 100 km',
    'Tamil Nadu',
    'South India',
    'Remote in India',
  ].map((k) => [k, 0]),
);
const facets = {
  department: 'Department',
  region: 'Region',
  company: 'Company',
  role: 'Role',
  skill: 'Skill',
  pay: 'Pay',
  mode: 'Work mode',
  state: 'State or union territory',
  city: 'City',
  year: 'Graduation year listed',
  eligibility: 'Eligibility listed',
  industry: 'Industry',
  type: 'Role type',
  duration: 'Duration',
  posted: 'Recently posted',
  deadline: 'Application deadline',
  category: 'Category',
  schedule: 'Schedule',
};
const searches = {
  'Internshala · Coimbatore': 'https://internshala.com/internships/internship-in-coimbatore/',
  'LinkedIn · India': 'https://www.linkedin.com/jobs/search/?keywords=Internship&location=India&f_JT=I',
  'Naukri · Coimbatore': 'https://www.naukri.com/internship-jobs-in-coimbatore',
  AICTE: 'https://internship.aicte-india.org/internships',
  Unstop: 'https://unstop.com/internships',
  'Indeed · Coimbatore': 'https://in.indeed.com/jobs?q=internship&l=Coimbatore%2C+Tamil+Nadu',
};
export function InternshipsPage({ admin = false }) {
  const { user } = useAuth();
  const student = user.role === 'student';
  const full = admin && !user.internshipScope;
  const [tab, setTab] = useState(admin ? 'applications' : 'openings');
  const [data, setData] = useState(null),
    [profile, setProfile] = useState(null);
  const [filters, setFilters] = useState({}),
    [query, setQuery] = useState(''),
    [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const generation = useRef(0),
    last = useRef(null);
  const mine = tab === 'applications',
    management = ['analytics', 'reports', 'sources', 'verifications'].includes(tab);
  const tabs = admin
    ? {
        applications: 'Student applications',
        analytics: 'Analytics',
        verifications: 'Verify documents',
        ...(full ? { openings: 'Review listings', reports: 'Reports', sources: 'Sources' } : {}),
      }
    : {
        openings: 'Openings',
        ...(student ? { saved: 'Saved', applications: 'My applications', preferences: 'Preferences' } : {}),
      };
  function reset() {
    setFilters({});
    setQuery('');
    setSearch('');
  }
  function change(tab) {
    last.current = null;
    setData(null);
    setTab(tab);
    reset();
    setError('');
  }
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  const refresh = useCallback(
    async (cursor = '') => {
      if (management) return;
      const current = ++generation.current;
      setLoading(true);
      const params = new URLSearchParams({
        ...filters,
        search,
        ...(cursor ? { cursor } : {}),
        ...(tab === 'saved' ? { saved: 1 } : {}),
      });
      try {
        let response;
        if (tab === 'preferences') {
          const p = await api.get(base + '/preferences');
          if (current === generation.current) setProfile(p);
        } else if (admin && mine) response = await api.get(staff + '/applications?' + params);
        else if (admin) response = await api.get(staff + '/listings');
        else if (mine) response = { records: await api.get(base + '/mine') };
        else {
          const [list, records] = await Promise.all([
            api.get(base + '/discover?' + params),
            student ? api.get(base + '/mine') : [],
          ]);
          response = { ...list, records };
        }
        if (current !== generation.current) return;
        if (response) {
          last.current = { version: response.version, time: Date.now() };
          setData((old) =>
            cursor && old
              ? {
                  ...response,
                  ...(mine
                    ? { records: [...old.records, ...response.records] }
                    : { jobs: [...old.jobs, ...response.jobs] }),
                }
              : response,
          );
        }
        setError('');
      } catch (e) {
        if (current === generation.current) setError(e.message);
      } finally {
        if (current === generation.current) setLoading(false);
      }
    },
    [filters, search, admin, student, mine, tab, management],
  );
  useEffect(() => {
    refresh();
    let t;
    async function check() {
      if (management || tab === 'preferences' || document.hidden) return;
      const mark = last.current;
      if (!mark || Date.now() - mark.time >= 300000) return refresh();
      if (!mine)
        try {
          const result = await api.get(base + '/version');
          if (mark === last.current && result.version !== mark.version) refresh();
        } catch {
          if (mark === last.current) setError('Unable to check for updates. Retrying shortly.');
        }
    }
    if (!management && tab !== 'preferences') {
      t = setInterval(check, 55000 + Math.random() * 10000);
      document.addEventListener('visibilitychange', check);
    }
    return () => {
      generation.current++;
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh, mine, tab, management]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const records = data?.records || [];
  const byId = new Map(records.map((r) => [r.job.id, r]));
  const jobs = data?.jobs || [];
  let rows = mine
    ? records.map((r) => indexRow(r.job, r))
    : jobs.filter((j) => admin || !j.expires || j.expires > now).map((j) => indexRow(j, byId.get(j.id)));
  if ((mine && !admin) || (admin && !mine))
    rows = rows.filter(
      (r) =>
        search
          .toLowerCase()
          .split(/\s+/)
          .every((w) => r.content.includes(w)) &&
        (!filters.stage || r.record?.stage === filters.stage) &&
        (!filters.review || r.job.review === filters.review) &&
        (!filters.lifecycle || r.job.lifecycle === filters.lifecycle),
    );
  const set = (k, v) => {
    setFilters((old) => ({ ...old, [k]: v }));
    if ((!mine && !admin) || (mine && admin)) setData(null);
  };
  const choices = (key, label, options) => (
    <label key={key}>
      {label}
      <select
        className="input"
        aria-label={label}
        value={filters[key] || ''}
        onChange={(e) => set(key, e.target.value)}
      >
        <option value="">{key === 'region' ? 'All India' : 'All'}</option>
        {[...new Set([...Object.keys(options), filters[key]])]
          .filter(Boolean)
          .sort()
          .map((v) => (
            <option key={v} value={v}>
              {key === 'stage' ? readable(v) : v === 'Undisclosed' ? 'Compensation unspecified' : v}{' '}
              {options[v] != null ? '(' + options[v] + ')' : ''}
            </option>
          ))}
      </select>
    </label>
  );
  return (
    <main className="main">
      <section className="intern">
        <header className="in-head">
          <div>
            <div className="in-kicker">PSG iTech · Career Development Centre</div>
            <h1>{admin ? 'Internship management' : 'Internship opportunities'}</h1>
            {data?.lastSuccess && (
              <div className="in-health">
                Last successful source sync ·{' '}
                {new Date(Number(data.lastSuccess)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </div>
            )}
          </div>
          {!management && (
            <button className="btn outline" disabled={loading} onClick={() => refresh()}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
        </header>
        <nav aria-label="Internship views" className="in-row">
          {Object.entries(tabs).map(([k, v]) => (
            <button
              key={k}
              className={tab === k ? 'btn' : 'btn outline'}
              aria-pressed={tab === k}
              onClick={() => change(k)}
            >
              {v}
            </button>
          ))}
          <a href="/employers.html" target="_blank" rel="noreferrer">
            Submit an opening
          </a>
        </nav>
        {error && (
          <div role="alert" className="in-stale">
            {error}
          </div>
        )}
        {management ? (
          <Management key={tab} tab={tab} />
        ) : tab === 'preferences' ? (
          profile && (
            <Preferences
              data={profile}
              save={async () => {
                setProfile(null);
                change('openings');
              }}
            />
          )
        ) : (
          <>
            {!mine && !admin && (
              <>
                {data && (
                  <div className="in-stats">
                    <span>
                      <b>{data.openings}</b> in India
                    </span>
                    <span>
                      <b>{data.companies}</b> companies
                    </span>
                    <span>
                      <b>{data.local}</b> near campus
                    </span>
                  </div>
                )}
                <aside className="in-contact">
                  Openings can expire or be fraudulent. Verify the employer, eligibility and compensation on
                  the official website before sharing personal information. Never pay to apply.
                </aside>
                <p className="in-health">
                  Recommendations use your profile and preferences. A relevance score does not predict
                  selection. Confirm eligibility with the employer. Distances are straight-line estimates
                  using source coordinates or city centres.
                </p>
              </>
            )}
            {!!data?.failed?.length && (
              <details className="in-health">
                <summary>{data.failed.length} sources unavailable</summary>
                {data.failed.join(', ')}
              </details>
            )}
            <div className="in-controls">
              <div className="in-query">
                <input
                  className="input"
                  type="search"
                  aria-label="Search internships"
                  value={query}
                  placeholder={
                    admin && mine ? 'Student, department, role or company' : 'Role, company, skill or city'
                  }
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button className="btn outline" onClick={reset}>
                  Reset
                </button>
              </div>
              <div className="in-facets">
                {mine ? (
                  choices('stage', 'Status', Object.fromEntries(stages.map((k) => [k, null])))
                ) : admin ? (
                  <>
                    {choices('review', 'Review', {
                      pending: null,
                      approved: null,
                      automatic: null,
                      removed: null,
                    })}
                    {choices('lifecycle', 'Availability', {
                      ACTIVE: null,
                      CLOSED: null,
                      UNVERIFIED: null,
                      EXPIRED: null,
                      ARCHIVED: null,
                    })}
                  </>
                ) : (
                  <>
                    {Object.entries(facets)
                      .filter(([k]) => ['department', 'region', 'company', 'role', 'pay', 'mode'].includes(k))
                      .map(([k, label]) =>
                        choices(k, label, { ...(k === 'region' ? regions : {}), ...data?.facets?.[k] }),
                      )}
                    <details style={{ gridColumn: '1 / -1' }}>
                      <summary>More filters · location, eligibility, skills, stipend and dates</summary>
                      <div className="in-facets">
                        {Object.entries(facets)
                          .filter(
                            ([k]) => !['department', 'region', 'company', 'role', 'pay', 'mode'].includes(k),
                          )
                          .map(([k, label]) => choices(k, label, data?.facets?.[k] || {}))}
                        <label>
                          Minimum monthly INR
                          <input
                            type="number"
                            className="input"
                            min="0"
                            value={filters.minimum || ''}
                            onChange={(e) => set('minimum', e.target.value)}
                          />
                        </label>
                        <label>
                          Maximum monthly INR
                          <input
                            type="number"
                            min="0"
                            className="input"
                            value={filters.maximum || ''}
                            onChange={(e) => set('maximum', e.target.value)}
                          />
                        </label>
                      </div>
                    </details>
                    <label>
                      Sort by
                      <select
                        className="input"
                        value={filters.sort || ''}
                        onChange={(e) => set('sort', e.target.value)}
                      >
                        <option value="">Recommended for you</option>
                        <option value="nearest">Nearest to college</option>
                        <option value="role">Best role match</option>
                        <option value="company">Company name</option>
                        <option value="latest">Latest posted</option>
                        <option value="stipend">Highest stipend</option>
                        <option value="deadline">Application deadline approaching</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
            </div>
            <div className="in-summary" aria-live="polite">
              {loading
                ? 'Updating…'
                : (data?.totalMatches ?? rows.length) + (mine ? ' applications' : ' opportunities')}
              {admin && !mine && ' · ' + jobs.filter((j) => j.review === 'pending').length + ' pending'}
            </div>
            <div className="in-list" aria-busy={loading}>
              {rows.map((row) => (
                <InternshipCard
                  key={[tab, row.job.id, row.record?.user_id, row.record?.version].join('-')}
                  row={row}
                  student={student}
                  mine={mine}
                  admin={admin}
                  refresh={refresh}
                  showMine={() => change('applications')}
                />
              ))}
              {!rows.length && !loading && !error && (
                <div className="in-empty">
                  {mine
                    ? 'No matching applications.'
                    : tab === 'saved'
                      ? 'No matching bookmarks.'
                      : 'No current matches. Check your preferences or try a broader search.'}
                  <button className="btn outline" onClick={reset}>
                    Clear filters
                  </button>
                  {expand[filters.region] && (
                    <button
                      className="btn"
                      onClick={() =>
                        set('region', expand[filters.region] === 'All India' ? '' : expand[filters.region])
                      }
                    >
                      Expand region to {expand[filters.region]}
                    </button>
                  )}
                </div>
              )}
            </div>
            {data?.nextCursor && (
              <button className="btn outline" disabled={loading} onClick={() => refresh(data.nextCursor)}>
                Show more
              </button>
            )}
            {!admin && !mine && (
              <details className="in-sources">
                <summary>Search other platforms</summary>
                <p>These links open separate searches on external sites.</p>
                <div className="in-row">
                  {Object.entries(searches).map(([label, url]) => (
                    <a href={url} target="_blank" rel="noreferrer" key={label}>
                      {label} ↗
                    </a>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </section>
    </main>
  );
}
