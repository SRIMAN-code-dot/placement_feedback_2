import { useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { nextBrightColor } from '../../utils/format';
import { Modal } from '../common/Modal';
import { ChipsInput } from '../common/TagChips';

export function CompanyFormModal({ company, allCompanies = [], defaultCategory = 'placement', onClose, onSaved }) {
  const { toast } = useToast();
  const cat = company?.category || defaultCategory;
  const isGate = cat === 'gate';

  const [name, setName] = useState(company?.name || '');
  const [role, setRole] = useState(company?.role || '');
  const [departments, setDepartments] = useState(company?.departments || []);
  const [topics, setTopics] = useState(company?.topics || []);
  const [logoFile, setLogoFile] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const deptSuggestions = useMemo(
    () => [...new Set(allCompanies.flatMap((x) => x.departments || []))],
    [allCompanies]
  );

  const assignedColor = useMemo(
    () => company?.color || nextBrightColor(allCompanies),
    [company, allCompanies]
  );

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    setError('');
    if (!name.trim()) {
      setError(isGate ? 'Please enter the folder name.' : 'Please enter the company name.');
      return;
    }

    const fd = new FormData();
    fd.append('name', name);
    fd.append('role', role);
    fd.append('color', assignedColor);
    fd.append('category', cat);
    fd.append('departments', JSON.stringify(departments));
    fd.append('topics', JSON.stringify(topics));
    if (logoFile) fd.append('logo', logoFile);
    if (removeLogo) fd.append('removeLogo', '1');

    setBusy(true);
    try {
      const res = await api.upload(
        company ? 'PUT' : 'POST',
        company ? `/api/admin/companies/${company.id}` : '/api/admin/companies',
        fd
      );
      toast(company ? 'Folder updated.' : 'Folder created — now upload its PDF.');
      onSaved(res.company, !company);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={company ? `Edit ${company.name}` : isGate ? 'Add GATE folder' : 'Add a company'}
      wide
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn outline" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy} onClick={handleSubmit}>
            {busy ? 'Saving…' : company ? 'Save changes' : isGate ? 'Create GATE folder' : 'Create company'}
          </button>
        </>
      }
    >
      <form className="form-grid" onSubmit={handleSubmit}>
        <label className="field full">
          {isGate ? 'Folder / subject name' : 'Company name'}
          <input
            className="input"
            value={name}
            placeholder={isGate ? 'e.g. GATE CSE Core, Engineering Maths, Mock Papers' : ''}
            maxLength={80}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="field full">
          {isGate ? 'Focus / paper details' : 'Role / programme'}
          <input
            className="input"
            value={role}
            placeholder={isGate ? 'e.g. Algorithms, Operating Systems & PYQs' : 'e.g. Summer Intern – Software Development Engineer'}
            maxLength={120}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>

        <label className="field full">
          {isGate ? 'GATE Streams / Departments' : 'Departments'}
          <span className="hint">used for the student filter chips</span>
          <ChipsInput
            value={departments}
            onChange={setDepartments}
            placeholder={isGate ? 'Add stream/dept & press Enter' : 'Add department & press Enter'}
            suggestions={deptSuggestions}
          />
        </label>

        <label className="field full">
          Key topics <span className="hint">shown as tags on the card</span>
          <ChipsInput
            value={topics}
            onChange={setTopics}
            placeholder="Add topic & press Enter"
          />
        </label>

        <label className="field full">
          Logo <span className="hint">optional — PNG, JPG or WebP; a coloured initial is used otherwise</span>
          <input
            className="input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
          />
        </label>

        {company?.logo && (
          <label className="field full" style={{ fontWeight: 400, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input
              type="checkbox"
              checked={removeLogo}
              onChange={(e) => setRemoveLogo(e.target.checked)}
            />
            Remove current logo
          </label>
        )}

        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}
