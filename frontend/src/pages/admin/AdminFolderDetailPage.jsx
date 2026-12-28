import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { colorStyle, fmtDate, fmtSize, shapeIndexMap } from '../../utils/format';
import { BannerShapes } from '../../components/common/BannerShapes';
import { Icon } from '../../components/common/Icon';
import { ConfirmModal } from '../../components/common/Modal';
import { CompanyFormModal } from '../../components/admin/CompanyFormModal';
import { GuideUploadModal } from '../../components/admin/GuideUploadModal';

export function AdminFolderDetailPage({ allCompanies, onRefresh, onOpenGuide }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const company = useMemo(
    () => allCompanies.find((x) => x.id === Number(id)) || null,
    [allCompanies, id]
  );
  const shapeIdx = useMemo(
    () => (company ? shapeIndexMap(allCompanies).get(company.id) ?? 0 : 0),
    [allCompanies, company]
  );

  const [editOpen, setEditOpen] = useState(false);
  const [uploadState, setUploadState] = useState(null); // null | { guide }
  const [deleteFolderOpen, setDeleteFolderOpen] = useState(false);
  const [deleteGuideTarget, setDeleteGuideTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!company) {
    return (
      <main className="main">
        <p>
          Folder not found. <Link to="/admin/companies">Back to folders</Link>
        </p>
      </main>
    );
  }

  const isGate = company.category === 'gate';
  const backPath = isGate ? '/admin/gate' : '/admin/companies';

  return (
    <main className="main">
      <Link className="back" to={backPath}>
        <Icon name="arrow" />
        {isGate ? 'All GATE materials' : 'All companies'}
      </Link>

      <div className="co-banner" style={colorStyle(company.color)}>
        <BannerShapes seed={shapeIdx} />
        <div className="co-banner-in">
          <div className="company-head">
            {company.logo ? (
              <div className="logo img"><img src={company.logo} alt="" /></div>
            ) : (
              <div className="logo" style={colorStyle(company.color)}>
                {company.name[0]?.toUpperCase()}
              </div>
            )}
            <div>
              <h1>{company.name}</h1>
              <p>{company.role || (isGate ? 'GATE study materials' : 'No role set')}</p>
              <div className="tags" style={{ marginTop: '10px' }}>
                {company.departments.map((d) => (
                  <span key={d} className="tag">{d}</span>
                ))}
                {company.topics.map((t) => (
                  <span key={t} className="tag topic">{t}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="co-banner-acts">
            <button type="button" className="btn banner-btn" onClick={() => setEditOpen(true)}>
              <Icon name="edit" />
              Edit details
            </button>
            <button
              type="button"
              className="btn banner-btn danger-soft"
              onClick={() => setDeleteFolderOpen(true)}
            >
              <Icon name="trash" />
              Delete
            </button>
            <button
              type="button"
              className="btn banner-cta"
              onClick={() => setUploadState({ guide: null })}
            >
              <Icon name="upload" />
              {isGate ? 'Upload GATE PDF' : 'Upload PDF'}
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>
          {company.name} folder
          <span className="muted tiny">
            {company.guides.length} file{company.guides.length === 1 ? '' : 's'}
          </span>
        </h3>

        <div className="files">
          {company.guides.length ? (
            company.guides.map((g) => (
              <div key={g.id} className="file">
                <div className="pdf">PDF</div>
                <div className="meta">
                  <b>{g.year}</b> {g.batchLabel && <span className="tag">{g.batchLabel}</span>}
                  <div>
                    {fmtSize(g.size)} · updated {fmtDate(g.updatedAt)}
                  </div>
                  <div>{g.originalName}</div>
                </div>
                <div className="acts">
                  <button
                    type="button"
                    className="btn sm outline"
                    onClick={() => onOpenGuide(g.id)}
                  >
                    <Icon name="eye" />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="btn sm outline"
                    onClick={() => setUploadState({ guide: g })}
                  >
                    <Icon name="edit" />
                    Edit / replace
                  </button>
                  <button
                    type="button"
                    className="btn sm danger"
                    aria-label={`Delete ${g.year} guide`}
                    onClick={() => setDeleteGuideTarget(g)}
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="empty panel">
              <div className="big">📄</div>
              <p>No PDFs yet. Upload the first one to publish this folder to students.</p>
            </div>
          )}
        </div>
      </div>

      {editOpen && (
        <CompanyFormModal
          company={company}
          allCompanies={allCompanies}
          onClose={() => setEditOpen(false)}
          onSaved={async () => {
            setEditOpen(false);
            await onRefresh();
          }}
        />
      )}

      {uploadState && (
        <GuideUploadModal
          company={company}
          guide={uploadState.guide}
          onClose={() => setUploadState(null)}
          onSaved={async () => {
            setUploadState(null);
            await onRefresh();
          }}
        />
      )}

      <ConfirmModal
        open={deleteFolderOpen}
        title={`Delete ${company.name}?`}
        message={`This removes the folder and all ${company.guides.length} uploaded PDF(s). This cannot be undone.`}
        busy={busy}
        onCancel={() => setDeleteFolderOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api.del(`/api/admin/companies/${company.id}`);
            toast('Folder deleted.');
            setDeleteFolderOpen(false);
            await onRefresh();
            navigate(backPath);
          } catch (err) {
            toast(err.message, 'err');
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(deleteGuideTarget)}
        title={deleteGuideTarget ? `Delete the ${deleteGuideTarget.year} guide?` : ''}
        message={
          deleteGuideTarget
            ? `The PDF for ${company.name} (${deleteGuideTarget.year}) will be removed permanently and students will no longer see it.`
            : ''
        }
        busy={busy}
        onCancel={() => setDeleteGuideTarget(null)}
        onConfirm={async () => {
          if (!deleteGuideTarget) return;
          setBusy(true);
          try {
            await api.del(`/api/admin/guides/${deleteGuideTarget.id}`);
            toast('PDF deleted.');
            setDeleteGuideTarget(null);
            await onRefresh();
          } catch (err) {
            toast(err.message, 'err');
          } finally {
            setBusy(false);
          }
        }}
      />
    </main>
  );
}
