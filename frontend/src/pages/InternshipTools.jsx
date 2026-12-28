import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export const stages = [
  'APPLIED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'OFFER_RECEIVED',
  'OFFER_ACCEPTED',
  'INTERNSHIP_ONGOING',
  'COMPLETED',
  'REJECTED',
  'WITHDRAWN',
];
export const readable = (s) =>
  s
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const adminBase = '/api/admin/internships';
const stamp = (t) =>
  t ? new Date(Number(t)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Never';

export function Preferences({ data, save }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    for (const key of ['skills', 'roles', 'industries', 'locations', 'pay', 'modes'])
      values[key] = values[key]
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    try {
      await save(await api.put('/api/internships/preferences', values));
      toast('Preferences saved.');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }
  const p = data.prefs;
  return (
    <form className="in-controls" onSubmit={submit}>
      <h2>Internship preferences</h2>
      <p>Use commas for multiple interests. Your academic profile stays unchanged.</p>
      <div className="in-facets">
        <label>
          Department
          <select name="department" className="input" defaultValue={p.department}>
            <option value="">Unspecified</option>
            {[...new Set([...data.departments, p.department])].filter(Boolean).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Graduation year
          <input className="input" name="year" type="number" min="2000" max="2099" defaultValue={p.year} />
        </label>
        {Object.entries({
          roles: 'Roles',
          skills: 'Skills',
          industries: 'Industries',
          locations: 'Preferred cities or states',
          modes: 'Modes (Remote, Hybrid, On-site)',
          pay: 'Pay (Paid, Unpaid)',
        }).map(([key, label]) => (
          <label key={key}>
            {label}
            <input className="input" name={key} defaultValue={p[key].join(', ')} />
          </label>
        ))}
        <label>
          Minimum monthly INR
          <input className="input" type="number" min="0" name="minimum" defaultValue={p.minimum} />
        </label>
      </div>
      <button disabled={busy} className="btn">
        Save preferences
      </button>
    </form>
  );
}

export function Timeline({ record, admin, update, busy }) {
  const [history, setHistory] = useState(null);
  const { toast } = useToast();
  const endpoint = '/api/internships/' + record.job.id;
  const index = stages.indexOf(record.stage);
  const allowed =
    index >= 7 ? [] : [...stages.slice(index + 1, 8), ...(index < 5 ? ['REJECTED'] : []), 'WITHDRAWN'];
  async function load() {
    try {
      setHistory(
        await api.get(
          (admin ? adminBase + '/students/' + record.user_id + '/' + record.job.id : endpoint) + '/history',
        ),
      );
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  return (
    <>
      {!admin && !!allowed.length && (
        <form
          className="in-progress"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            if (window.confirm('Report ' + readable(data.stage) + ' to placement staff?'))
              update(() => api.post(endpoint + '/status', { ...data, version: record.version }));
          }}
        >
          <label>
            Report progress
            <select className="input" name="stage">
              {allowed.map((v) => (
                <option key={v} value={v}>
                  {readable(v)}
                </option>
              ))}
            </select>
          </label>
          <input
            name="note"
            className="input"
            aria-label="Progress note"
            placeholder="Optional note for CDC"
            maxLength={400}
          />
          <button className="btn outline" disabled={busy}>
            Update status
          </button>
        </form>
      )}
      <details
        className="in-more"
        onToggle={(e) => {
          if (e.currentTarget.open) load();
        }}
      >
        <summary>History and verification</summary>
        {history?.events.map((event, i) => (
          <p key={i}>
            <b>{readable(event.stage)}</b> · {event.evidence.replaceAll('_', ' ')} · {event.created} UTC
            <br />
            {event.note}
          </p>
        ))}
        {history?.documents.map((d) => (
          <p key={d.id}>
            {d.kind} · {d.decision} {d.reason}
          </p>
        ))}
      </details>
    </>
  );
}

const tiers = ['Nearby', 'Rest of Tamil Nadu', 'Rest of South India', 'Rest of India'];
function Geography({ settings, run }) {
  const fields = {
    lat: 'Campus latitude',
    lon: 'Campus longitude',
    radius: 'Nearby radius (km)',
    weights: 'Weights (%) · role, location, skills, department, mode/pay, freshness',
    scores: 'Location scores · nearby, TN, South, national, unknown',
    effort: 'Discovery (%) · nearby, TN, South, national',
    intervals: 'Minutes · nearby, TN, South, national',
  };
  return (
    <details className="in-sources">
      <summary>Campus and regional priorities</summary>
      <form
        className="in-controls"
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          for (const key of Object.keys(fields))
            values[key] = Array.isArray(settings[key])
              ? values[key].split(',').map((x) => (x.trim() ? Number(x) : null))
              : Number(values[key]);
          run(() => api.put(adminBase + '/sources/geography', values));
        }}
      >
        <p>
          Enter comma-separated values in the order shown. Weights and discovery shares must each total 100.
          Radius or coordinate changes recalculate distances.
        </p>
        <div className="in-facets">
          {Object.entries(fields).map(([k, v]) => (
            <label key={k}>
              {v}
              <input className="input" required name={k} defaultValue={String(settings[k])} />
            </label>
          ))}
        </div>
        <button className="btn">Save regional settings</button>
      </form>
    </details>
  );
}
function GeographyReport({ rows }) {
  const departments = [...new Set(rows.flatMap((r) => Object.keys(r.departments)))].sort();
  return (
    <article className="in-card" style={{ overflowX: 'auto' }}>
      <h2>Regional coverage and outcomes</h2>
      <p>
        Each opening counts once at its nearest site. Department columns overlap. Outcomes use current listing
        geography and include student reports.
      </p>
      <table>
        <thead>
          <tr>
            {['Region', 'Active', 'Applications', 'Offers', 'Completed', ...departments].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={r.label}>
              <th scope="row">{tiers[n] || r.label}</th>
              <td>{r.active}</td>
              <td>{r.applications}</td>
              <td>{r.offers}</td>
              <td>{r.completed}</td>
              {departments.map((k) => (
                <td key={k}>{r.departments[k] || 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
function Source({ row, run }) {
  return (
    <form
      className="in-card"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        run(() =>
          api.put(adminBase + '/sources', {
            board: row.board,
            enabled: d.has('enabled'),
            tier: Number(d.get('tier')),
            inherit: d.has('inherit'),
            minutes: Number(d.get('minutes')),
            permission: d.get('permission'),
          }),
        );
      }}
    >
      <strong>{row.board}</strong>
      <span>
        {row.company} · {row.locations} · {row.active} active
      </span>
      {row.career && (
        <a href={row.career} target="_blank" rel="noreferrer">
          Official careers
        </a>
      )}
      <label>
        Discovery priority
        <select className="input" name="tier" defaultValue={row.geo_tier}>
          {tiers.map((v, k) => (
            <option key={v} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input name="inherit" type="checkbox" defaultChecked={!row.custom_interval} /> Use regional interval
      </label>
      <span>
        {row.health} · {row.failures} consecutive failures ·{' '}
        {row.reliability == null ? 'No runs this week' : row.reliability + '% complete in 7 days'}
      </span>
      <small>Last success · {stamp(row.last_ok)} IST</small>
      <label>
        <input name="enabled" type="checkbox" defaultChecked={!!row.enabled} /> Enabled
      </label>
      <label>
        Custom interval in minutes
        <input
          name="minutes"
          type="number"
          min="10"
          max="1440"
          className="input"
          defaultValue={row.minutes}
        />
      </label>
      <label>
        Permission reference
        <input className="input" name="permission" defaultValue={row.permission} maxLength={240} />
      </label>
      <div className="in-row">
        <button className="btn">Save</button>
        <button
          type="button"
          disabled={!row.enabled}
          className="btn outline"
          onClick={() => run(() => api.post(adminBase + '/sources/sync', { board: row.board }))}
        >
          Queue sync
        </button>
      </div>
    </form>
  );
}

export function Management({ tab }) {
  const [data, setData] = useState(null),
    [error, setError] = useState('');
  const { toast } = useToast();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    api
      .get(adminBase + '/' + tab)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [tab, revision]);
  async function run(action) {
    try {
      await action();
      toast('Saved.');
      setRevision((v) => v + 1);
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  return (
    <>
      <div className="in-row">
        <button className="btn outline" onClick={() => setRevision((v) => v + 1)}>
          Reload {tab}
        </button>
        <a href={adminBase + '/export'}>Export applications CSV</a>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : tab === 'analytics' ? (
        <>
          <GeographyReport rows={data.geography} />
          <div className="in-facets">
            {Object.entries({
              active: 'Active listings',
              recent: 'Discovered in 7 days',
              expired: 'Expired',
              students: 'Unique applicants',
              applications: 'Applications',
              pending: 'Pending review',
              conversion: 'Reported offer rate',
            }).map(([k, label]) => (
              <div className="in-card" key={k}>
                <small>{label}</small>
                <h2>
                  {data.summary[k] ?? '—'}
                  {k === 'conversion' && data.summary[k] !== null ? '%' : ''}
                </h2>
              </div>
            ))}
          </div>
          <p className="in-health">
            Listing totals are college-wide. Application figures include student reports. Offer rate counts
            explicit offer reports per application. Tables show up to 100 groups.
          </p>
          <div className="in-list">
            {Object.entries({
              stages: 'Current progress',
              milestones: 'Reported milestones',
              departments: 'Department',
              companies: 'Company',
              pay: 'Compensation',
            }).map(([key, label]) => (
              <article key={key} className="in-card">
                <h2>{label}</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Group</th>
                      <th>Students</th>
                      <th>Applications</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data[key].map((r) => (
                      <tr key={r.label}>
                        <td>{readable(r.label || 'Unknown')}</td>
                        <td>{r.students}</td>
                        <td>{r.applications}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>
            ))}
          </div>
        </>
      ) : tab === 'sources' ? (
        <>
          <Geography key={JSON.stringify(data.settings)} settings={data.settings} run={run} />
          <form
            className="in-controls"
            onSubmit={(e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              run(() => api.put(adminBase + '/mappings', d));
            }}
          >
            <h2>Department matching</h2>
            <input
              className="input"
              name="department"
              placeholder="Department code"
              aria-label="Department code"
              required
            />
            <input
              className="input"
              name="keywords"
              placeholder="Role keywords, separated by commas"
              aria-label="Role keywords"
              required
            />
            <button className="btn">Replace custom keywords</button>
          </form>
          <details className="in-sources">
            <summary>Recent synchronization runs</summary>
            {data.runs.map((r) => (
              <p key={r.id}>
                {stamp(r.started)} · {r.board} · {r.outcome} · {r.found} results {r.detail}
              </p>
            ))}
          </details>
          <div className="in-list">
            {data.sources.map((r) => (
              <Source key={JSON.stringify(r)} row={r} run={run} />
            ))}
          </div>
        </>
      ) : !data.length ? (
        <p>No pending items.</p>
      ) : (
        <div className="in-list">
          {data.map((row) => (
            <article key={row.id} className="in-card">
              {tab === 'reports' ? (
                <>
                  <strong>
                    {row.employer} · {row.title}
                  </strong>
                  <p>{row.reason}</p>
                  <a href={'/api/internships/' + row.job_id + '/open'} target="_blank" rel="noreferrer">
                    Inspect destination
                  </a>
                  <button
                    className="btn"
                    onClick={() => run(() => api.put(adminBase + '/reports/' + row.id))}
                  >
                    Resolve report
                  </button>
                </>
              ) : (
                <>
                  <strong>
                    {row.name} · {row.department}
                  </strong>
                  <p>
                    {row.login} · {row.company}
                  </p>
                  <a href={adminBase + '/verifications/' + row.id + '/file'}>
                    Download {row.kind} for review
                  </a>
                  <div className="in-row">
                    {['verified', 'rejected'].map((decision) => (
                      <button
                        className="btn outline"
                        key={decision}
                        onClick={() => {
                          const note = window.prompt(
                            decision === 'verified'
                              ? 'Verify this evidence? Add an optional note.'
                              : 'Reason for rejecting this document',
                          );
                          if (note !== null)
                            run(() =>
                              api.post(adminBase + '/verifications/' + row.id + '/decision', {
                                decision,
                                note,
                              }),
                            );
                        }}
                      >
                        {decision === 'verified' ? 'Verify' : 'Reject'}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
