import { useState } from 'react';
import { colorStyle, fmtDate, isNew } from '../../utils/format';
import { BannerShapes } from '../common/BannerShapes';
import { Icon } from '../common/Icon';
import { TagRow } from '../common/TagChips';

export function CompanyCard({
  company,
  shapeIndex = 0,
  selectedYear = 'All',
  isSaved = false,
  onToggleSave,
  onOpenFolder,
  onOpenGuide,
  cardRef,
}) {
  const [unstarred, setUnstarred] = useState(false);

  const guide =
    (selectedYear !== 'All' && company.guides.find((x) => String(x.year) === selectedYear)) ||
    company.guides[0] ||
    null;

  const chips = [
    ...(guide?.batchLabel ? [[guide.batchLabel, '']] : []),
    ...company.topics.map((tp) => [tp, 'topic']),
  ];
  const years = [...new Set(company.guides.map((x) => x.year))];

  return (
    <article ref={cardRef} className="card" style={colorStyle(company.color)}>
      <span className="tab" />
      <div className="card-body">
        <BannerShapes seed={shapeIndex} />

        <div className="card-top">
          {company.logo ? (
            <div className="logo img">
              <img src={company.logo} alt={`${company.name} logo`} loading="lazy" />
            </div>
          ) : (
            <div className="logo">{company.name[0]?.toUpperCase() || '?'}</div>
          )}

          <div className="card-top-right">
            {guide && isNew(guide.updatedAt) && <span className="badge-new">NEW</span>}
            <button
              type="button"
              className={`save ${isSaved ? 'on' : ''} ${unstarred ? 'unstarred' : ''}`}
              aria-pressed={isSaved}
              aria-label={`Favourite ${company.name}`}
              title={isSaved ? 'Remove from favourites' : 'Add to favourites'}
              onPointerLeave={() => setUnstarred(false)}
              onBlur={() => setUnstarred(false)}
              onClick={() => {
                setUnstarred(isSaved);
                onToggleSave(company.id);
              }}
            >
              <Icon name="star" />
            </button>
          </div>
        </div>

        <div className="card-head-text">
          <h3>
            <span className="folder-title">{company.name}</span>
          </h3>
          <div className="role">{company.role || '—'}</div>
        </div>

        <div className="years">
          {company.guides.length ? (
            <>
              {years.map((y) => (
                <span key={y} className="yr-chip">{String(y)}</span>
              ))}
              {company.guides.length > 1 ? (
                <button type="button" className="yr-count" onClick={() => onOpenFolder(company)}>
                  {company.guides.length} PDFs
                </button>
              ) : (
                <button type="button" className="yr-count" onClick={() => onOpenGuide(guide.id)}>
                  1 PDF
                </button>
              )}
            </>
          ) : (
            <span className="yr-none">No PDF yet</span>
          )}
        </div>

        <TagRow items={chips} />

        <div className="card-actions">
          {company.guides.length > 1 ? (
            <button type="button" className="btn block" onClick={() => onOpenFolder(company)}>
              <Icon name="folder" />
              Read guide ({company.guides.length} PDFs)
            </button>
          ) : guide ? (
            <button type="button" className="btn block" onClick={() => onOpenGuide(guide.id)}>
              <Icon name="book" />
              Read guide
            </button>
          ) : (
            <button type="button" className="btn block outline" disabled>
              No guide PDF yet
            </button>
          )}
        </div>

        <div className="updated">
          {guide ? `Updated ${fmtDate(guide.updatedAt)}` : 'Upload a PDF in Admin to publish to students'}
        </div>
      </div>
    </article>
  );
}
