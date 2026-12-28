import { fmtDate, fmtSize, isNew } from '../../utils/format';
import { Icon } from '../common/Icon';
import { Modal } from '../common/Modal';

export function FolderPickerModal({ company, onClose, onSelectGuide }) {
  if (!company) return null;

  return (
    <Modal
      title={`${company.name} · ${company.guides.length} PDFs`}
      wide
      onClose={onClose}
      footer={
        <button type="button" className="btn outline" onClick={onClose}>
          Close
        </button>
      }
    >
      <p className="muted small" style={{ margin: 0 }}>
        Choose a guide or study material from this folder to open in the reader.
      </p>
      <div className="files pick-files">
        {company.guides.map((g) => {
          const title = (g.batchLabel || g.originalName.replace(/\.pdf$/i, '')).trim();
          return (
            <a
              key={g.id}
              className="file pick-file"
              href={`/read/${g.id}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectGuide(company, g.id);
              }}
            >
              <div className="pdf">PDF</div>
              <div className="meta">
                <div className="pick-title">
                  <b>{title}</b>
                  <span className="tag">{String(g.year)}</span>
                  {isNew(g.updatedAt) && <span className="badge-new">NEW</span>}
                </div>
                <div className="small muted">
                  {fmtSize(g.size)} · updated {fmtDate(g.updatedAt)}
                </div>
                {g.batchLabel && <div className="tiny muted">{g.originalName}</div>}
              </div>
              <span className="btn sm">
                <Icon name="book" />
                Open
              </span>
            </a>
          );
        })}
      </div>
    </Modal>
  );
}
