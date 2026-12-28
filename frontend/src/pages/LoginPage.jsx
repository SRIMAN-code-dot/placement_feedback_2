import { api as registrationApi } from '../api/client';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Brand, ThemeToggle } from '../components/common/Brand';
import { Icon } from '../components/common/Icon';
import { SceneCanvas } from '../components/common/SceneCanvas';

const DEPARTMENTS = ['CSE', 'IT', 'ECE', 'EEE', 'Mechanical', 'Civil', 'AI & DS', 'CSBS'];

let gsiScriptPromise = null;
function loadGoogleScript() {
  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) {
        resolve(window.google);
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve(window.google);
      s.onerror = () => {
        gsiScriptPromise = null;
        reject(new Error('Could not reach Google. Check your connection and try again.'));
      };
      document.head.append(s);
    });
  }
  return gsiScriptPromise;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { config, college, loginGoogle, loginStudent, registerStudent, loginAdmin } = useAuth();
  const { toast } = useToast();
  const { googleClientId, domain } = config;

  const [portal, setPortal] = useState('student'); // 'student' | 'admin'
  const [studentMode, setStudentMode] = useState('login'); // 'login' | 'register'
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [googleStatus, setGoogleStatus] = useState('');

  // Student login state
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPw, setStudentPw] = useState('');
  const [showStudentPw, setShowStudentPw] = useState(false);

  // Student registration state
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regName, setRegName] = useState('');
  const [regDept, setRegDept] = useState(DEPARTMENTS[0]);
  const [regBatch, setRegBatch] = useState(String(new Date().getFullYear() + 1));

  // Admin login state
  const [adminName, setAdminName] = useState(() => {
    try {
      return localStorage.getItem('admin-display-name') || '';
    } catch {
      return '';
    }
  });
  const [adminLoginId, setAdminLoginId] = useState('');
  const [adminPw, setAdminPw] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);

  const [busy, setBusy] = useState(false);

  const gbtnRef = useRef(null);
  const studentEmailRef = useRef(null);
  const regEmailRef = useRef(null);
  const nameRef = useRef(null);
  const loginRef = useRef(null);

  const triggerError = (msg) => {
    setError(msg);
    setShakeKey((k) => k + 1);
  };

  useEffect(() => {
    if (!googleClientId) {
      setGoogleStatus('unconfigured');
      return undefined;
    }
    let cancelled = false;
    setGoogleStatus('loading');

    loadGoogleScript()
      .then((google) => {
        if (cancelled || !gbtnRef.current) return;
        google.accounts.id.initialize({
          client_id: googleClientId,
          hd: domain,
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: async ({ credential }) => {
            setError('');
            setGoogleStatus('signing');
            try {
              const u = await loginGoogle(credential);
              navigate(u.role === 'admin' ? '/admin' : '/', { replace: true });
            } catch (err) {
              triggerError(err.message);
              setGoogleStatus('ready');
            }
          },
        });
        gbtnRef.current.replaceChildren();
        google.accounts.id.renderButton(gbtnRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 320,
          logo_alignment: 'left',
        });
        setGoogleStatus('ready');
      })
      .catch((err) => {
        if (!cancelled) {
          setGoogleStatus('');
          triggerError(err.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [googleClientId, domain, loginGoogle, navigate]);

  const switchPortal = (next) => {
    setPortal(next);
    setError('');
    if (next === 'admin') {
      setTimeout(() => {
        (adminName.trim() ? loginRef.current : nameRef.current)?.focus();
      }, 20);
    } else {
      setTimeout(() => {
        (studentMode === 'register' ? regEmailRef.current : studentEmailRef.current)?.focus();
      }, 20);
    }
  };

  const switchStudentMode = (next) => {
    setStudentMode(next);
    setError('');
    setTimeout(() => {
      (next === 'register' ? regEmailRef.current : studentEmailRef.current)?.focus();
    }, 20);
  };

  const handleStudentLogin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = await loginStudent({ email: studentEmail, password: studentPw });
      navigate(u.role === 'admin' ? '/admin' : '/', { replace: true });
    } catch (err) {
      triggerError(err.message);
      setBusy(false);
    }
  };

  const handleStudentRegister = async (e) => {
    e.preventDefault();
    setError('');
    const normalized = regEmail.trim().toLowerCase();
    if (!normalized.endsWith(`@${domain}`)) {
      triggerError(`Please enter your @${domain} college email address.`);
      return;
    }
    setBusy(true);
    try {
      await registerStudent({
        email: normalized,
        name: regName,
        department: regDept,
        batch: regBatch,
        code,
        password,
      });
      toast('Account created.');
      navigate('/', { replace: true });
    } catch (err) {
      triggerError(err.message);
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const trimmedName = adminName.trim();
    if (trimmedName) {
      try {
        localStorage.setItem('admin-display-name', trimmedName);
      } catch {}
    }
    try {
      const u = await loginAdmin({ login: adminLoginId, password: adminPw, name: trimmedName });
      navigate(u.role === 'admin' ? '/admin' : '/', { replace: true });
    } catch (err) {
      triggerError(err.message);
      setBusy(false);
    }
  };

  const heading =
    portal === 'admin'
      ? 'Admin sign in'
      : studentMode === 'register'
        ? 'Create student account'
        : 'Welcome back';

  const subheading =
    portal === 'admin'
      ? 'Manage companies, guides and student access.'
      : studentMode === 'register'
        ? `Register with your @${domain} email. Verify ownership to register.`
        : `Sign in with your @${domain} email & password or Google.`;

  return (
    <main className="login-page">
      <SceneCanvas variant="login" />
      <div className="login-brand">
        <Brand college={college} />
      </div>
      <div className="login-theme">
        <ThemeToggle />
      </div>

      <div className="login-layout">
        <div className="login-copy">
          <span className="eyebrow">{college} · Placement Preparation</span>
          <h1>
            Learn from the seniors who <em>cracked it.</em>
          </h1>
          <p>
            Round-by-round interview experiences and a preparation plan for each company — compiled by the
            Career Development Centre from post-drive debriefs.
          </p>
        </div>

        <div key={shakeKey} className={`login-card ${shakeKey > 0 ? 'shake' : ''}`}>
          <h2>{heading}</h2>
          <p className="muted small">{subheading}</p>

          <div className="seg" data-i={portal === 'admin' ? '1' : '0'}>
            <span className="thumb" />
            <button
              type="button"
              className={portal === 'student' ? 'active' : ''}
              onClick={() => switchPortal('student')}
            >
              Student
            </button>
            <button
              type="button"
              className={portal === 'admin' ? 'active' : ''}
              onClick={() => switchPortal('admin')}
            >
              Admin
            </button>
          </div>

          <div hidden={portal === 'admin'}>
            {studentMode === 'login' ? (
              <form onSubmit={handleStudentLogin}>
                <label className="field">
                  College email
                  <input
                    ref={studentEmailRef}
                    className="input"
                    type="email"
                    name="email"
                    value={studentEmail}
                    placeholder={`you@${domain}`}
                    autoComplete="email"
                    required
                    onChange={(e) => setStudentEmail(e.target.value)}
                  />
                </label>
                <label className="field">
                  Password
                  <div className="pw">
                    <input
                      className="input"
                      name="password"
                      type={showStudentPw ? 'text' : 'password'}
                      value={studentPw}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      onChange={(e) => setStudentPw(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showStudentPw ? 'Hide password' : 'Show password'}
                      onClick={() => setShowStudentPw((prev) => !prev)}
                    >
                      <Icon name={showStudentPw ? 'eyeoff' : 'eye'} />
                    </button>
                  </div>
                </label>
                <button className="btn block" type="submit" disabled={busy}>
                  {busy ? (
                    <>
                      <span className="spin" />
                      Signing in…
                    </>
                  ) : (
                    'Sign in'
                  )}
                </button>
                <div className="auth-switch">
                  New student?{' '}
                  <button type="button" onClick={() => switchStudentMode('register')}>
                    Create account
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleStudentRegister}>
                <label className="field">
                  College email
                  <input
                    ref={regEmailRef}
                    className="input"
                    type="email"
                    name="regEmail"
                    value={regEmail}
                    placeholder={`yourname@${domain}`}
                    autoComplete="email"
                    required
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </label>
                <label className="field">
                  Full name
                  <input
                    className="input"
                    name="regName"
                    value={regName}
                    placeholder="e.g. SAM K"
                    maxLength={80}
                    required
                    onChange={(e) => setRegName(e.target.value)}
                  />
                </label>
                <div className="form-grid">
                  <label className="field">
                    Department
                    <select
                      className="input"
                      name="department"
                      value={regDept}
                      onChange={(e) => setRegDept(e.target.value)}
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Batch year
                    <input
                      className="input"
                      name="batch"
                      value={regBatch}
                      placeholder="e.g. 2027"
                      maxLength={20}
                      required
                      onChange={(e) => setRegBatch(e.target.value)}
                    />
                  </label>
                </div>
                {config.emailCodes ? (
                  <button
                    type="button"
                    className="btn outline"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await registrationApi.post('/api/auth/registration-code', { email: regEmail });
                        toast('Check your college inbox for a code.');
                      } catch (e) {
                        triggerError(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Send verification code
                  </button>
                ) : (
                  <p className="auth-hint">
                    Get a verification code from the CDC office after your college ID is checked.
                  </p>
                )}
                <label>
                  Verification code
                  <input
                    className="input"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
                <label>
                  New password
                  <input
                    className="input"
                    type="password"
                    required
                    autoComplete="new-password"
                    minLength={12}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button className="btn block" type="submit" disabled={busy}>
                  {busy ? (
                    <>
                      <span className="spin" />
                      Creating account…
                    </>
                  ) : (
                    'Create account'
                  )}
                </button>
                <div className="auth-switch">
                  Already have an account?{' '}
                  <button type="button" onClick={() => switchStudentMode('login')}>
                    Sign in
                  </button>
                </div>
              </form>
            )}

            <div className="auth-divider">
              <span>or</span>
            </div>

            <div className="gwrap">
              <div ref={gbtnRef} />
              <p className="gnote">
                {googleStatus === 'unconfigured' ? (
                  <>
                    <b>Google SSO not configured yet.</b> Use email &amp; password above or contact CDC.
                  </>
                ) : googleStatus === 'loading' ? (
                  'Loading Google sign-in…'
                ) : googleStatus === 'signing' ? (
                  'Signing you in with Google…'
                ) : (
                  <>
                    Google SSO restricted to <b>@{domain}</b> accounts.
                  </>
                )}
              </p>
            </div>
          </div>

          <form hidden={portal !== 'admin'} onSubmit={handleAdminSubmit}>
            <label className="field">
              Your name
              <input
                ref={nameRef}
                className="input"
                name="name"
                value={adminName}
                placeholder="Enter your name"
                autoComplete="name"
                maxLength={80}
                onChange={(e) => setAdminName(e.target.value)}
              />
            </label>
            <label className="field">
              Admin username
              <input
                ref={loginRef}
                className="input"
                name="login"
                value={adminLoginId}
                autoComplete="username"
                required
                autoCapitalize="none"
                spellCheck="false"
                onChange={(e) => setAdminLoginId(e.target.value)}
              />
            </label>
            <label className="field">
              Password
              <div className="pw">
                <input
                  className="input"
                  name="password"
                  type={showAdminPw ? 'text' : 'password'}
                  value={adminPw}
                  autoComplete="current-password"
                  required
                  onChange={(e) => setAdminPw(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showAdminPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowAdminPw((prev) => !prev)}
                >
                  <Icon name={showAdminPw ? 'eyeoff' : 'eye'} />
                </button>
              </div>
            </label>
            <button className="btn accent block" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="spin" />
                  Signing in…
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          {error && (
            <div className="form-error" role="alert" style={{ marginTop: '14px' }}>
              {error}
            </div>
          )}

          <p className="login-foot">
            <a href="/employers.html">Submit an internship</a>
            <br />
            {portal === 'student' ? 'Trouble signing in? Contact the CDC office.' : ''}
          </p>
        </div>
      </div>
    </main>
  );
}
