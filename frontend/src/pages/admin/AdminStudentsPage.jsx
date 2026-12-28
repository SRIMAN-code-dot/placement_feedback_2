import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { CountUp, UserAvatar } from '../../components/common/Brand';
import { Icon } from '../../components/common/Icon';
import { ConfirmModal } from '../../components/common/Modal';

export function AdminStudentsPage() {
  const { config } = useAuth();
  const { toast } = useToast();

  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [removeTarget, setRemoveTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    try {
      const res = await api.get('/api/admin/students');
      setStudents(res.students || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const activeCount = useMemo(() => students.filter((s) => s.active).length, [students]);
  const disabledCount = students.length - activeCount;
  const recent7dCount = useMemo(() => {
    const weekAgo = Date.now() - 7 * 86400000;
    return students.filter(
      (s) => s.lastLogin && new Date(s.lastLogin.replace(' ', 'T') + 'Z').getTime() >= weekAgo,
    ).length;
  }, [students]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'active' && !s.active) return false;
      if (statusFilter === 'disabled' && s.active) return false;
      return !term || [s.name, s.login, s.department, s.batch].join(' ').toLowerCase().includes(term);
    });
  }, [students, statusFilter, query]);

  if (error) {
    return (
      <main className="main">
        <div className="form-error">{error}</div>
      </main>
    );
  }

  return (
    <main className="main">
      <div className="page-head">
        <div>
          <h1>Students</h1>
          <p>
            Anyone with a @{config.domain} Google account can sign in. Accounts can be disabled without
            deleting history.
          </p>
        </div>
      </div>

      <button
        className="btn outline"
        onClick={async () => {
          const email = window.prompt('College email for a new student');
          if (
            !email ||
            !window.confirm(
              'Have you checked this student’s identity and email against the college record in person?',
            )
          )
            return;
          try {
            const result = await api.post('/api/admin/student-code', { email, verified: true });
            window.alert(
              'Show this code only to the verified student. It expires in ten minutes. ' + result.code,
            );
          } catch (e) {
            toast(e.message, 'err');
          }
        }}
      >
        Issue registration code
      </button>
      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Total students</span>
          <CountUp value={students.length} />
        </div>
        <div className="tile">
          <span className="tile-label">Active access</span>
          <CountUp value={activeCount} />
        </div>
        <div className="tile">
          <span className="tile-label">Disabled</span>
          <CountUp value={disabledCount} />
        </div>
        <div className="tile">
          <span className="tile-label">Active (7d)</span>
          <CountUp value={recent7dCount} />
        </div>
      </div>

      <div className="adm-toolbar">
        <div className="adm-tabs">
          {[
            ['all', 'All', students.length],
            ['active', 'Active', activeCount],
            ['disabled', 'Disabled', disabledCount],
          ].map(([k, lbl, n]) => (
            <button
              key={k}
              type="button"
              className={`adm-tab ${statusFilter === k ? 'active' : ''}`}
              onClick={() => setStatusFilter(k)}
            >
              {lbl}
              <span>{n}</span>
            </button>
          ))}
        </div>

        <div className="adm-search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            value={query}
            placeholder="Search by name or email…"
            aria-label="Search students"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="panel">
        <p className="muted small" style={{ margin: '0 0 10px' }}>
          {loading
            ? 'Loading students…'
            : `Showing ${filtered.length} of ${students.length} ${students.length === 1 ? 'student' : 'students'}`}
        </p>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Student</th>
                <th>Dept / Batch</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Last sign-in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {!filtered.length ? (
                <tr>
                  <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: '32px' }}>
                    {students.length
                      ? 'No matching students.'
                      : `No students yet — accounts appear automatically after a @${config.domain} sign-in.`}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="who">
                        <UserAvatar user={s} />
                        <div>
                          <b>{s.name}</b>
                          <div className="tiny muted">{s.login}</div>
                        </div>
                      </div>
                    </td>
                    <td className="small">
                      {s.department || s.batch ? (
                        <>
                          {s.department && <b>{s.department}</b>}
                          {s.department && s.batch && ' · '}
                          {s.batch && <span className="muted">{s.batch}</span>}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {s.active ? (
                        <span className="badge">Active</span>
                      ) : (
                        <span className="badge off">Disabled</span>
                      )}
                    </td>
                    <td className="small muted">{fmtDate(s.createdAt)}</td>
                    <td className="small">{fmtDateTime(s.lastLogin)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn sm outline"
                          onClick={async () => {
                            await api.put(`/api/admin/students/${s.id}`, { active: !s.active });
                            toast(s.active ? 'Access disabled.' : 'Access restored.');
                            loadStudents();
                          }}
                        >
                          {s.active ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="btn sm danger"
                          aria-label={`Deactivate ${s.name}`}
                          title="Deactivate student account"
                          onClick={() => setRemoveTarget(s)}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(removeTarget)}
        title={removeTarget ? `Deactivate ${removeTarget.name}?` : ''}
        message="Their access will be disabled. Internship history and documents will be retained."
        busy={busy}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={async () => {
          if (!removeTarget) return;
          setBusy(true);
          try {
            await api.del(`/api/admin/students/${removeTarget.id}`);
            toast('Access disabled.');
            setRemoveTarget(null);
            loadStudents();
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
