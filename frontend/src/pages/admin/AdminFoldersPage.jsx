import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { colorStyle, shapeIndexMap } from '../../utils/format';
import { BannerShapes } from '../../components/common/BannerShapes';
import { Icon } from '../../components/common/Icon';
import { TagRow } from '../../components/common/TagChips';
import { CompanyFormModal } from '../../components/admin/CompanyFormModal';

export function AdminFoldersPage({ allCompanies, category = 'placement', onRefresh }) {
  const navigate = useNavigate();
  const isGate = category === 'gate';

  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const companies = useMemo(
    () => allCompanies.filter((c) => (c.category || 'placement') === category),
    [allCompanies, category]
  );
  const shapeMap = useMemo(() => shapeIndexMap(allCompanies), [allCompanies]);

  const liveCount = companies.filter((c) => c.guides.length > 0).length;
  const draftCount = companies.length - liveCount;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return companies.filter((c) => {
      if (statusFilter === 'live' && !c.guides.length) return false;
      if (statusFilter === 'draft' && c.guides.length) return false;
      if (!term) return true;
      return [c.name, c.role, ...c.departments, ...c.topics].join(' ').toLowerCase().includes(term);
    });
  }, [companies, statusFilter, query]);

  return (
    <main className="main">
      <div className="page-head">
        <div>
          <h1>{isGate ? 'GATE materials pool' : 'Companies & guides'}</h1>
          <p>
            {isGate
              ? 'Organise GATE subject folders, notes, and question banks. Students access them under GATE Prep.'
              : 'Folders per company with one or more preparation PDFs. Changes are live for students immediately.'}
          </p>
        </div>
        <div className="adm-head-acts">
          <button className="btn accent" type="button" onClick={() => setFormOpen(true)}>
            <Icon name="plus" />
            {isGate ? 'New GATE folder' : 'New company'}
          </button>
        </div>
      </div>

      <div className="adm-toolbar">
        <div className="adm-tabs">
          {[
            ['all', isGate ? 'All GATE folders' : 'All companies', companies.length],
            ['live', 'Published', liveCount],
            ['draft', 'Needs PDF', draftCount],
          ].map(([key, label, cnt]) => (
            <button
              key={key}
              type="button"
              className={`adm-tab ${statusFilter === key ? 'active' : ''}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
              <span>{cnt}</span>
            </button>
          ))}
        </div>

        <div className="adm-search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            value={query}
            placeholder={isGate ? 'Search GATE subject, stream or topic…' : 'Search by company, role or topic…'}
            aria-label={isGate ? 'Search GATE materials' : 'Search companies'}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="folders">
        <button
          className="folder add"
          type="button"
          aria-label={isGate ? 'Add GATE folder' : 'Add new company'}
          onClick={() => setFormOpen(true)}
        >
          <span className="tab" />
          <div className="body">
            <div>
              <div className="add-ic" style={{ margin: '0 auto 10px' }}>+</div>
              <div style={{ fontWeight: 600, fontSize: '14.5px' }}>
                {isGate ? 'New GATE folder' : 'New company'}
              </div>
              <div className="small" style={{ marginTop: '3px', opacity: 0.8 }}>
                {isGate ? 'Create a GATE subject or paper folder' : 'Click here to create a folder'}
              </div>
            </div>
          </div>
        </button>

        {filtered.map((c) => {
          const chips = [...c.departments.map((d) => [d, '']), ...c.topics.map((tp) => [tp, 'topic'])];
          return (
            <Link
              key={c.id}
              className="folder"
              to={`/admin/company/${c.id}`}
              style={colorStyle(c.color, { textDecoration: 'none', color: 'inherit' })}
            >
              <span className="tab" />
              <div className="body">
                <BannerShapes seed={shapeMap.get(c.id) ?? 0} />

                <div className="folder-top">
                  {c.logo ? (
                    <div className="folder-logo img">
                      <img src={c.logo} alt="" />
                    </div>
                  ) : (
                    <div className="folder-logo" style={colorStyle(c.color)}>
                      {c.name[0]?.toUpperCase()}
                    </div>
                  )}
                  {c.guides.length ? (
                    <span className="badge">Live</span>
                  ) : (
                    <span className="badge warn">Draft</span>
                  )}
                </div>

                <div className="folder-content">
                  <h4>
                    <span className="folder-title">{c.name}</span>
                  </h4>
                  <div className="role">
                    {c.role || (isGate ? 'No subject description' : 'No role description')}
                  </div>
                  <TagRow items={chips} className="folder-tags single-line" />
                  {c.guides.length ? (
                    <span className="btn block folder-cta">
                      <Icon name="folder" />
                      Manage ({c.guides.length} {c.guides.length === 1 ? 'PDF' : 'PDFs'})
                    </span>
                  ) : (
                    <span className="btn block outline folder-cta">
                      <Icon name="upload" />
                      No PDF yet · Manage
                    </span>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {formOpen && (
        <CompanyFormModal
          allCompanies={allCompanies}
          defaultCategory={category}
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
