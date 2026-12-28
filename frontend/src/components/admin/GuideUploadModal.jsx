import { useRef, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { fmtSize } from '../../utils/format';
import { Icon } from '../common/Icon';
import { Modal } from '../common/Modal';

export function GuideUploadModal({ company, guide, onClose, onSaved }) {
  const { toast } = useToast();
  const thisYear = new Date().getFullYear();
  const fileRef = useRef(null);

  const [year, setYear] = useState(guide?.year || thisYear);
  const [batchLabel, setBatchLabel] = useState(guide?.batchLabel || '');
  const [picked, setPicked] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const chooseFile = (file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      toast('Please choose a PDF file.', 'err');
      return;
    }
    setPicked(file);
    setError('');
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    setError('');
    if (!guide && !picked) {
      setError('Please choose a PDF file to upload.');
      return;
    }
    const fd = new FormData();
    fd.append('year', String(year));
    fd.append('batchLabel', batchLabel);
    if (picked) fd.append('pdf', picked);

    setBusy(true);
    setProgress(0);
    try {
      const res = await api.upload(
        guide ? 'PUT' : 'POST',
        guide ? `/api/admin/guides/${guide.id}` : `/api/admin/companies/${company.id}/guides`,
        fd,
        (pct) => setProgress(Math.round(pct * 100))
      );
      toast(guide ? 'Guide updated.' : 'PDF uploaded — students can view it now.');
      onSaved(res.company);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={guide ? `Edit ${company.name} (${guide.year})` : `Upload PDF for ${company.name}`}
      wide
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn outline" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy} onClick={handleSubmit}>
            {busy ? 'Uploading…' : guide ? 'Save' : 'Upload & publish'}
          </button>
        </>
      }
    >
      <div
        className={`drop ${dragOver ? 'over' : ''} ${picked ? 'has' : ''}`}
        tabIndex={0}
        role="button"
        aria-label="Choose PDF file"
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileRef.current?.click();
          }
        }}
        onDragEnter={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          chooseFile(e.dataTransfer.files?.[0]);
        }}
      >
        <Icon name="upload" />
        <div>
          {picked ? (
            <b>{picked.name} · {fmtSize(picked.size)}</b>
          ) : guide ? (
            `Current: ${guide.originalName} — drop a new PDF to replace it`
          ) : (
            'Drag & drop the PDF here, or click to browse'
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => chooseFile(e.target.files?.[0])}
      />

      <form className="form-grid" onSubmit={handleSubmit}>
        <label className="field">
          Year
          <input
            className="input"
            type="number"
            min={2000}
            max={2100}
            value={year}
            required
            onChange={(e) => setYear(e.target.value)}
          />
        </label>
        <label className="field">
          Material / label
          <input
            className="input"
            value={batchLabel}
            placeholder={`e.g. Round 1 DSA, Technical Debrief, or Summer ${thisYear}`}
            maxLength={80}
            onChange={(e) => setBatchLabel(e.target.value)}
          />
        </label>
      </form>

      {busy && (
        <div className="progress">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && <div className="form-error">{error}</div>}
    </Modal>
  );
}
