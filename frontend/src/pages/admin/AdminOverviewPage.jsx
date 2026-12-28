import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { colorStyle, fmtDateTime, fmtSize } from '../../utils/format';
import { CountUp } from '../../components/common/Brand';
import { Icon } from '../../components/common/Icon';
import { CompanyFormModal } from '../../components/admin/CompanyFormModal';

export function AdminOverviewPage({ allCompanies, onRefresh }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/api/admin/stats')
      .then((res) => { if (!cancelled) setStats(res); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [allCompanies]);

  if (error) {
    return (
      <main className="main">
        <div className="form-error">{error}</div>
      </main>
    );
  }

  if (!stats) {
    return (
      <main className="main">
        <p className="muted">Loading…</p>
      </main>
    );
  }

  const t = stats.totals;
  const maxDaily = Math.max(1, ...(stats.daily || []).map((d) => d.n));
  const maxTop = Math.max(1, ...(stats.top || []).map((x) => x.hits));

  return (
    <main className="main">
      <div className="page-head">
        <h1>Overview</h1>
        <div className="adm-head-acts">
          <button className="btn accent" type="button" onClick={() => setFormOpen(true)}>
            <Icon name="plus" />
            New company
          </button>
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Companies</span>
          <CountUp value={t.companies} />
        </div>
        <div className="tile">
          <span className="tile-label">Published PDFs</span>
          <CountUp value={t.guides} />
        </div>
        <div className="tile">
          <span className="tile-label">Guide views</span>
          <CountUp value={t.views} />
        </div>
        <div className="tile">
          <span className="tile-label">Students</span>
          <CountUp value={t.students} />
        </div>
      </div>

      <div className="cols-eq">
        <div className="panel">
          <h3>
            Companies
            <Link className="small" to="/admin/companies">View all →</Link>
          </h3>
          {allCompanies.length ? (
            <div className="pub-list">
              {allCompanies.slice(0, 6).map((c) => (
                <Link key={c.id} className="pub-item" to={`/admin/company/${c.id}`}>
                  {c.logo ? (
                    <div className="mini-logo img"><img src={c.logo} alt="" /></div>
                  ) : (
                    <div className="mini-logo" style={colorStyle(c.color)}>{c.name[0]?.toUpperCase()}</div>
                  )}
                  <div className="info">
                    <b>{c.name}</b>
                    <span>{c.role || '—'}</span>
                  </div>
                  {c.guides.length ? (
                    <span className="badge">{c.guides[0].year}</span>
                  ) : (
                    <span className="badge warn">No PDF</span>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">No companies yet.</p>
          )}
        </div>

        <div className="panel">
          <h3>
            Activity
            <span className="muted tiny">{fmtSize(t.storage)}</span>
          </h3>
          {stats.daily?.length > 0 && (
            <div className="bars" style={{ marginBottom: '14px' }}>
              {stats.daily.map((d) => (
                <div key={d.day} title={`${d.n} on ${d.day}`}>
                  <i style={{ height: `${(d.n / maxDaily) * 100}%` }} />
                  {d.day.slice(5)}
                </div>
              ))}
            </div>
          )}
          {stats.recent?.length ? (
            <div className="feed">
              {stats.recent.map((r, i) => (
                <div key={i}>
                  <span>
                    <b>{r.student || 'Student'}</b> · {r.company} {r.year}
                  </span>
                  <span className="muted tiny">{fmtDateTime(r.at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">No student activity yet.</p>
          )}
        </div>

        {stats.top?.length > 0 && (
          <div className="panel" style={{ gridColumn: '1 / -1' }}>
            <h3>Most read guides</h3>
            <div className="rank">
              {stats.top.map((x, idx) => (
                <Link
                  key={`${x.company}-${x.year}-${idx}`}
                  className="row"
                  to={x.companyId ? `/admin/company/${x.companyId}` : '/admin/companies'}
                >
                  <span className="num">{idx + 1}</span>
                  <span>
                    <b>{x.company}</b> <span className="muted small">{x.year}</span>
                  </span>
                  <b>{x.hits}</b>
                  <div className="meter">
                    <i style={{ width: `${Math.max(4, (x.hits / maxTop) * 100)}%` }} />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {formOpen && (
        <CompanyFormModal
          allCompanies={allCompanies}
          onClose={() => setFormOpen(false)}
          onSaved={async (created, isNew) => {
            setFormOpen(false);
            await onRefresh();
            if (isNew && created?.id) navigate(`/admin/company/${created.id}`);
          }}
        />
      )}
    </main>
  );
}
