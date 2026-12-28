import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Icon } from './Icon';
import { UserAvatar } from './Brand';

export function Sidebar({
  storageKey,
  topLink,
  items,
  secondaryItems,
  footerAction,
  collapsed: controlledCollapsed,
  onCollapseChange,
  navLabel,
}) {
  const { user, college, logout, setPwModalOpen } = useAuth();
  const { toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const isAdmin = user?.role === 'admin';
  const [localCollapsed, setLocalCollapsed] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });
  const [acctOpen, setAcctOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const collapsed = controlledCollapsed ?? localCollapsed;
  const setCollapsed = (next) => {
    if (onCollapseChange) onCollapseChange(next);
    else setLocalCollapsed(next);
    try { localStorage.setItem(storageKey, next ? '1' : '0'); } catch {}
  };

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleNavClick = (e) => {
    const link = e.target.closest('a');
    if (link) {
      setMobileOpen(false);
      return;
    }
    const btn = e.target.closest('button.side-item');
    if (btn && !btn.closest('.side-group') && !btn.classList.contains('side-collapse-btn')) {
      setMobileOpen(false);
    }
  };

  return (
    <aside className={`side ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="side-top">
        <Link className="side-logo" to={topLink.home} title={`${college} Placement Guides`}>
          <img src="/img/logo.png?v=3" alt={college} />
        </Link>
        <div className="side-top-actions">
          {topLink.pill && (
            <Link className="side-pill" to={topLink.pill.to} title={topLink.pill.label}>
              <Icon name={topLink.pill.icon} />
              <span className="side-pill-txt">{topLink.pill.label}</span>
            </Link>
          )}
          <button
            className="side-mobile-toggle"
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <Icon name={mobileOpen ? 'close' : 'menu'} />
          </button>
        </div>
      </div>

      <div className="side-drawer">
        <nav className="side-nav" aria-label={navLabel} onClick={handleNavClick}>
          {items}
          <div className="side-sep">
            {secondaryItems}
            <button
              className="side-item side-collapse-btn"
              type="button"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              <span className="side-ic">
                <Icon name={collapsed ? 'expand' : 'collapse'} />
              </span>
              <span className="side-lbl">{collapsed ? 'Expand' : 'Collapse'}</span>
            </button>
          </div>
        </nav>

        <div className="side-drawer-foot">
          {footerAction && (
            <div className="side-cta-wrap" onClick={() => setMobileOpen(false)}>
              {footerAction}
            </div>
          )}

          <div className={`side-account ${acctOpen ? 'open' : ''}`}>
          <button
            className="side-acct-btn"
            type="button"
            title={`Account · ${user?.name || ''}`}
            aria-expanded={acctOpen}
            onClick={() => {
              if (collapsed) {
                setCollapsed(false);
                setAcctOpen(true);
                return;
              }
              setAcctOpen((prev) => !prev);
            }}
          >
            <span className="side-acct-logo">
              <UserAvatar user={user} emblem />
            </span>
            <span className="side-acct-info">
              <b>{user?.name}</b>
              <small>{isAdmin ? 'Administrator' : 'Student'}</small>
            </span>
            <Icon name="chev" className="chev" />
          </button>

          <div className="side-acct-menu">
            <button type="button" onClick={toggleTheme}>
              <Icon name="sun" />
              <span>Switch theme</span>
            </button>
            {user && (
              <button
                type="button"
                onClick={() => {
                  setAcctOpen(false);
                  setMobileOpen(false);
                  setPwModalOpen(true);
                }}
              >
                <Icon name="key" />
                <span>{user.hasPassword === false ? 'Set password' : 'Change password'}</span>
              </button>
            )}
            <button className="danger-act" type="button" onClick={logout}>
              <Icon name="logout" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
        </div>
      </div>
    </aside>
  );
}
