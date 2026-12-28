import { useAuth } from '../../context/AuthContext';
import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '../../components/common/Icon';
import { Sidebar } from '../../components/common/Sidebar';

export function AdminLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('admin-side-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [guidesOpen, setGuidesOpen] = useState(true);

  const isOverview = pathname === '/admin' || pathname === '/admin/';
  const isCompanies = pathname.startsWith('/admin/companies') || pathname.startsWith('/admin/company/');
  const isGate = pathname.startsWith('/admin/gate');
  const isStudents = pathname.startsWith('/admin/students');
  const isAbout = pathname.startsWith('/admin/about');
  const isRules = pathname.startsWith('/admin/rules');

  return (
    <div className={`admin ${collapsed ? 'collapsed' : ''}`}>
      <Sidebar
        storageKey="admin-side-collapsed"
        collapsed={collapsed}
        onCollapseChange={setCollapsed}
        navLabel="Admin navigation"
        topLink={{
          home: '/admin',
          pill: { to: '/', label: 'Student view', icon: 'eye' },
        }}
        items={
          <>
            {!user.internshipScope && (
              <>
                <Link className={`side-item ${isOverview ? 'active' : ''}`} to="/admin" title="Overview">
                  <span className="side-ic">
                    <Icon name="overview" />
                  </span>
                  <span className="side-lbl">Overview</span>
                </Link>
                <Link
                  className={`side-item ${isCompanies ? 'active' : ''}`}
                  to="/admin/companies"
                  title="Companies"
                >
                  <span className="side-ic">
                    <Icon name="folder" />
                  </span>
                  <span className="side-lbl">Companies</span>
                </Link>

                <div className={`side-group ${guidesOpen ? 'open' : ''}`}>
                  <button
                    className="side-item"
                    type="button"
                    title="Guides & PDFs"
                    aria-expanded={guidesOpen}
                    onClick={() => {
                      if (collapsed) {
                        setCollapsed(false);
                        setGuidesOpen(true);
                        return;
                      }
                      setGuidesOpen((prev) => !prev);
                    }}
                  >
                    <span className="side-ic">
                      <Icon name="guides" />
                    </span>
                    <span className="side-lbl">Guides &amp; PDFs</span>
                    <Icon name="chev" className="chev" />
                  </button>
                  <div className="side-sub">
                    <Link className={pathname === '/admin/companies' ? 'active' : ''} to="/admin/companies">
                      Manage folders
                    </Link>
                    <Link className={isGate ? 'active' : ''} to="/admin/gate">
                      GATE materials
                    </Link>
                  </div>
                </div>

                <Link
                  className={`side-item ${isStudents ? 'active' : ''}`}
                  to="/admin/students"
                  title="Students"
                >
                  <span className="side-ic">
                    <Icon name="users" />
                  </span>
                  <span className="side-lbl">Students</span>
                </Link>
              </>
            )}
            <Link
              className={pathname === '/admin/internships' ? 'side-item active' : 'side-item'}
              to="/admin/internships"
              title="Internships"
            >
              <span className="side-ic">
                <Icon name="briefcase" />
              </span>
              <span className="side-lbl">Internships</span>
            </Link>
          </>
        }
        secondaryItems={
          <>
            <Link className={`side-item ${isAbout ? 'active' : ''}`} to="/admin/about" title="About">
              <span className="side-ic">
                <Icon name="info" />
              </span>
              <span className="side-lbl">About</span>
            </Link>
            <Link className={`side-item ${isRules ? 'active' : ''}`} to="/admin/rules" title="Rules">
              <span className="side-ic">
                <Icon name="rules" />
              </span>
              <span className="side-lbl">Rules</span>
            </Link>
          </>
        }
      />
      <Outlet />
    </div>
  );
}
