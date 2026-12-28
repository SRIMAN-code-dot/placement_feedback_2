import { Timeline, readable } from './InternshipTools';
import { useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

const date = (value) =>
  new Date(
    typeof value === 'string' && /^\d{4}-\d\d-\d\d /.test(value) ? value.replace(' ', 'T') + 'Z' : value,
  ).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export function InternshipCard({ row, admin, mine, student, refresh, showMine }) {
  const { job, record, values } = row;
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const endpoint = '/api/internships/' + job.id;
  const documents = record && '/api/internships/documents/' + record.user_id + '/' + job.id + '/';
  const badge = record ? readable(record.stage) : admin ? job.review : job.pay;
  const initials = job.company
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  async function update(action) {
    setBusy(true);
    try {
      await action();
      toast('Saved.');
      await refresh();
    } catch (error) {
      toast(error.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  function upload(input, kind) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return toast('Choose a PDF up to 3 MB.', 'err');
    if (
      !window.confirm(
        'Share ' +
          file.name +
          ' with placement admins as your ' +
          kind +
          ' for ' +
          job.company +
          '? Previous versions stay in your history.',
      )
    )
      return;
    const body = new FormData();
    body.append('pdf', file);
    update(() => api.upload('POST', endpoint + '/' + kind, body));
  }

  return (
    <article className="in-card">
      <div className="in-row">
        <span className="in-logo">
          {job.logo && !broken ? (
            <img
              src={job.logo}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
            />
          ) : (
            initials
          )}
        </span>
        <strong>{job.company}</strong>
        <span className={record || ['Paid', 'approved'].includes(badge) ? 'in-tag positive' : 'in-tag'}>
          {badge}
        </span>
      </div>
      <h2>
        {job.title}
        {job.team && job.title.toLowerCase() === 'intern' && ' · ' + job.team}
      </h2>
      <div className="in-location">
        {[
          job.geo?.places
            ?.map((p) => [p.city, p.state].filter(Boolean).join(', '))
            .filter(Boolean)
            .join(' / ') || job.location,
          job.mode,
          job.geo?.km != null ? '≈ ' + Math.round(job.geo.km) + ' km from campus (nearest site)' : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {!!job.skills?.length && <small>Skills · {job.skills.slice(0, 6).join(' · ')}</small>}
      {job.verified && (
        <small>
          Last reviewed ·{' '}
          {new Date(Number(job.verified)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
        </small>
      )}
      {!mine && job.score != null && (
        <div className="in-match">
          <b>{job.score}% relevance</b> {job.reasons.join(' · ')}
        </div>
      )}
      {!mine && student && (
        <button
          className="btn outline"
          disabled={busy}
          onClick={() =>
            update(() => (job.saved ? api.del(endpoint + '/save') : api.put(endpoint + '/save')))
          }
        >
          {job.saved ? 'Remove bookmark' : 'Save opportunity'}
        </button>
      )}
      <dl className="in-facts">
        <div>
          <dt>Pay</dt>
          <dd>{job.stipend || (job.pay === 'Paid' ? 'Paid · amount not listed' : job.pay)}</dd>
        </div>
        <div>
          <dt>Apply by</dt>
          <dd>{job.expires ? date(job.expires) : 'Check listing'}</dd>
        </div>
        {(job.duration || job.schedule) && (
          <div>
            <dt>Commitment</dt>
            <dd>{[job.duration, job.schedule].filter(Boolean).join(' · ')}</dd>
          </div>
        )}
      </dl>
      {mine ? (
        <>
          {admin && (
            <p>{[record.name, record.login, record.department, record.batch].filter(Boolean).join(' · ')}</p>
          )}
          <div className="in-history">
            <span>Applied {date(record.applied_at)}</span>
            {record.confirmed_at && <span>Offer reported {date(record.confirmed_at)}</span>}
            {record.completed_at && <span>Completed {date(record.completed_at)}</span>}
          </div>
          {!!record.has_offer && <a href={documents + 'offer'}>Download offer letter</a>}
          {record.completed_at && record.has_certificate !== 0 && (
            <a href={documents + 'certificate'}>Download certificate</a>
          )}
          <Timeline record={record} admin={admin} update={update} busy={busy} />
          {student && !['REJECTED', 'WITHDRAWN'].includes(record.stage) && (
            <>
              <small>PDF up to 3 MB. Shared with placement admins.</small>
              {['offer', 'certificate'].map((kind) => (
                <label key={kind}>
                  {kind === 'offer' ? 'Offer letter · reports an offer' : 'Certificate · reports completion'}
                  <input
                    type="file"
                    disabled={busy}
                    accept="application/pdf"
                    onChange={(e) => upload(e.target, kind)}
                  />
                </label>
              ))}
              {!record.confirmed_at && (
                <button
                  className="btn outline"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Confirm you have received an offer from ' + job.company + '?'))
                      update(() => api.post(endpoint + '/confirm'));
                  }}
                >
                  Confirm offer without a file
                </button>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="in-eligible">
            <b>Eligibility</b>
            {job.eligibility || 'Check with the employer'}
          </div>
          <div className="in-row">
            {job.departments.map((d) => (
              <span key={d} className="in-tag">
                {d}
              </span>
            ))}
          </div>
          {admin && job.contact && (
            <div className="in-contact">
              Verify before approval · {job.contact} · {new URL(job.url).hostname}
            </div>
          )}
          <details className="in-more">
            <summary>{job.skills?.length ? 'Skills and listing details' : 'Listing details'}</summary>
            <p>{job.description || 'Full description on the employer site.'}</p>
            {job.years?.length > 0 && <p>Eligible years · {job.years.join(', ')}</p>}
            <p>
              Last synchronized · {date(job.lastSeen)} ·{' '}
              {job.verified ? 'Reviewed ' + date(job.verified) : 'No recorded manual verification'}
            </p>
            <p>{job.skills?.join(' · ')}</p>
            <p>
              {job.source}
              {job.published && ' · Posted ' + date(job.published)} · Last seen {date(job.lastSeen)}
            </p>
            {job.domain && (
              <a href={'https://' + job.domain} target="_blank" rel="noreferrer">
                {job.domain}
              </a>
            )}
            {job.history && <p>{job.history}</p>}
          </details>
          {student && (
            <button
              className="btn outline"
              onClick={() => {
                const reason = prompt('Describe the concern for placement staff');
                if (reason) update(() => api.post(endpoint + '/report', { reason }));
              }}
            >
              Report listing
            </button>
          )}
          {admin && (
            <div className="in-row">
              <small>{job.lifecycle}</small>
              {['ACTIVE', 'CLOSED', 'ARCHIVED']
                .filter((s) => s !== job.lifecycle)
                .map((state) => (
                  <button
                    className="btn outline"
                    key={state}
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Change this listing to ' + state + '?'))
                        update(() =>
                          api.put('/api/admin/internships/listings/' + job.id + '/state', { state }),
                        );
                    }}
                  >
                    {state === 'ACTIVE' ? 'Restore' : state === 'CLOSED' ? 'Close' : 'Archive'}
                  </button>
                ))}
              {job.source === 'Campus' && (
                <button
                  className="btn outline"
                  onClick={() => {
                    const title = prompt('Update role title', job.title);
                    if (!title) return;
                    const eligibility = prompt('Update eligibility', job.eligibility);
                    if (eligibility)
                      update(() =>
                        api.put('/api/admin/internships/listings/' + job.id + '/state', {
                          state: 'EDIT',
                          title,
                          eligibility,
                        }),
                      );
                  }}
                >
                  Edit
                </button>
              )}
            </div>
          )}
          {job.stale && (
            <small className="in-stale">
              Availability unverified. Confirm with the employer before applying.
            </small>
          )}
          <div className="in-row">
            <a className="btn" href={endpoint + '/open'} target="_blank" rel="noreferrer">
              {admin ? 'Inspect listing' : 'View and apply'} ↗
            </a>
            {admin &&
              Object.entries({ approved: 'Approve', removed: 'Remove', pending: 'Return to review' }).map(
                ([review, label]) =>
                  review !== job.review && (
                    <button
                      key={review}
                      className="btn outline"
                      disabled={busy}
                      onClick={() => {
                        if (review !== 'removed' || window.confirm('Remove this listing?')) {
                          update(() => api.put('/api/admin/internships/listings/' + job.id, { review }));
                        }
                      }}
                    >
                      {label}
                    </button>
                  ),
              )}
            {student &&
              (record ? (
                <button className="btn outline" onClick={showMine}>
                  My applications
                </button>
              ) : (
                <button
                  className="btn outline"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Already applied to ' +
                          job.company +
                          ' on the employer site? Share your status with placement admins?',
                      )
                    ) {
                      update(() => api.post(endpoint + '/apply'));
                    }
                  }}
                >
                  Mark applied
                </button>
              ))}
          </div>
        </>
      )}
    </article>
  );
}
