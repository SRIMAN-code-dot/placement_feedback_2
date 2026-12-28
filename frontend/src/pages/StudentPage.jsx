import { InternshipsPage } from './InternshipsPage';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { colorStyle, fmtDate, shapeIndexMap } from '../utils/format';
import { CountUp } from '../components/common/Brand';
import { Icon } from '../components/common/Icon';
import { SceneCanvas } from '../components/common/SceneCanvas';
import { Sidebar } from '../components/common/Sidebar';
import { AboutView } from '../components/info/AboutView';
import { RulesView } from '../components/info/RulesView';
import { ShareExperienceView } from '../components/info/ShareExperienceView';
import { CompanyCard } from '../components/student/CompanyCard';
import { FolderPickerModal } from '../components/student/FolderPickerModal';
import { QuickFindPalette } from '../components/student/QuickFindPalette';
import { SearchDock } from '../components/student/SearchDock';

export function StudentPage({ allCompanies, loadingCompanies, loadError, onOpenGuide, pickerReopenCompany, onClearReopenCompany }) {
  const { user, college } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const firstName = (user?.name || 'Student').split(/\s+/)[0];

  const mode = useMemo(() => {
    if (location.pathname === '/internships') return 'internships';
    if (location.pathname === '/gate') return 'gate';
    if (location.pathname === '/about') return 'about';
    if (location.pathname === '/rules') return 'rules';
    if (location.pathname === '/share') return 'share';
    return 'placement';
  }, [location.pathname]);

  const [catalogMode, setCatalogMode] = useState(mode === 'gate' ? 'gate' : 'placement');
  useEffect(() => {
    if (mode === 'placement' || mode === 'gate') setCatalogMode(mode);
  }, [mode]);

  const isInfo = mode === 'internships' || mode === 'about' || mode === 'rules' || mode === 'share';
  const isGate = catalogMode === 'gate';

  const [query, setQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedYear, setSelectedYear] = useState('All');
  const [sortBy, setSortBy] = useState('az');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pickerCompany, setPickerCompany] = useState(null);
  const [scrollPct, setScrollPct] = useState(0);
  const [showToTop, setShowToTop] = useState(false);
  const [animateDealKey, setAnimateDealKey] = useState(0);

  const searchInputRef = useRef(null);
  const gridRef = useRef(null);
  const cardRefs = useRef(new Map());
  const firstDealRef = useRef(true);
  const pendingDealRef = useRef(true);

  const storeKey = (k) => `${k}:${user?.id}`;

  const [savedIds, setSavedIds] = useState(() => {
    try {
      const local = JSON.parse(localStorage.getItem(storeKey('saved')) || '[]');
      return new Set(Array.isArray(local) ? local : []);
    } catch {
      return new Set();
    }
  });

  const [recentList, setRecentList] = useState(() => {
    try {
      const local = JSON.parse(localStorage.getItem(storeKey('recent')) || '[]');
      return Array.isArray(local) ? local : [];
    } catch {
      return [];
    }
  });

  // Sync favorites from MySQL (and migrate any local-only stars on first load)
  useEffect(() => {
    let cancelled = false;
    api
      .get('/api/favorites')
      .then((res) => {
        if (cancelled) return;
        const dbIds = res.ids || [];
        if (dbIds.length) {
          const next = new Set(dbIds);
          setSavedIds(next);
          try { localStorage.setItem(storeKey('saved'), JSON.stringify(dbIds)); } catch {}
        } else if (savedIds.size > 0) {
          savedIds.forEach((cid) => {
            api.put(`/api/favorites/${cid}`).catch(() => {});
          });
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Reopen multi-PDF folder picker if returning from reader
  useEffect(() => {
    if (pickerReopenCompany) {
      setPickerCompany(pickerReopenCompany);
      onClearReopenCompany?.();
    }
  }, [pickerReopenCompany, onClearReopenCompany]);

  const placementCompanies = useMemo(
    () => allCompanies.filter((c) => (c.category || 'placement') === 'placement'),
    [allCompanies]
  );
  const gateCompanies = useMemo(
    () => allCompanies.filter((c) => (c.category || 'placement') === 'gate'),
    [allCompanies]
  );
  const companies = catalogMode === 'gate' ? gateCompanies : placementCompanies;
  const shapeMap = useMemo(() => shapeIndexMap(companies), [companies]);

  const departments = useMemo(() => {
    const deptMap = new Map();
    for (const raw of companies.flatMap((c) => c.departments || [])) {
      const key = raw.trim().toLowerCase();
      if (!key) continue;
      if (!deptMap.has(key) || raw === raw.toUpperCase()) deptMap.set(key, raw.trim());
    }
    return ['All', ...[...deptMap.values()].sort((a, b) => a.localeCompare(b))];
  }, [companies]);

  const years = useMemo(
    () => [...new Set(companies.flatMap((c) => c.guides.map((g) => g.year)))].sort((a, b) => b - a),
    [companies]
  );

  const newest = useMemo(() => {
    return companies
      .flatMap((c) => c.guides.map((g) => ({ c, g })))
      .sort((a, b) => b.g.updatedAt.localeCompare(a.g.updatedAt))[0];
  }, [companies]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = companies.filter((c) => {
      if (selectedDept !== 'All' && !c.departments.some((d) => d.toLowerCase() === selectedDept.toLowerCase())) {
        return false;
      }
      if (savedOnly && !savedIds.has(c.id)) return false;
      if (selectedYear !== 'All' && !c.guides.some((g) => String(g.year) === selectedYear)) return false;
      if (!q) return true;
      const hay = [
        c.name,
        c.role,
        ...c.topics,
        ...c.departments,
        ...c.guides.flatMap((g) => [g.batchLabel, String(g.year)]),
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
    if (sortBy === 'new') {
      const latest = (c) => c.guides.reduce((m, g) => (g.updatedAt > m ? g.updatedAt : m), '');
      return [...list].sort((a, b) => latest(b).localeCompare(latest(a)));
    }
    return list;
  }, [companies, selectedDept, savedOnly, savedIds, selectedYear, query, sortBy]);

  const recentItems = useMemo(() => {
    return recentList
      .map((r) => {
        const c = companies.find((x) => x.id === r.c);
        const g = c?.guides.find((x) => x.id === r.g);
        return c && g ? { c, g } : null;
      })
      .filter(Boolean)
      .slice(0, 6);
  }, [recentList, companies]);

  const rememberRecent = useCallback(
    (gid) => {
      const c = allCompanies.find((x) => x.guides.some((g) => g.id === gid));
      if (!c) return;
      setRecentList((prev) => {
        const next = [{ c: c.id, g: gid }, ...prev.filter((r) => r.c !== c.id)].slice(0, 8);
        try { localStorage.setItem(storeKey('recent'), JSON.stringify(next)); } catch {}
        return next;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allCompanies, user?.id]
  );

  const openGuide = useCallback(
    (gid, fromFolder = null) => {
      rememberRecent(gid);
      onOpenGuide(gid, fromFolder);
    },
    [onOpenGuide, rememberRecent]
  );

  const toggleSave = useCallback(
    (companyId) => {
      setSavedIds((prev) => {
        const next = new Set(prev);
        const added = !next.has(companyId);
        if (added) next.add(companyId);
        else next.delete(companyId);
        try { localStorage.setItem(storeKey('saved'), JSON.stringify([...next])); } catch {}
        if (added) api.put(`/api/favorites/${companyId}`).catch(() => {});
        else api.del(`/api/favorites/${companyId}`).catch(() => {});
        return next;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id]
  );

  const switchCatalog = (target) => {
    const targetPath = target === 'placement' ? '/' : `/${target}`;
    const switchingCatalog = (target === 'placement' || target === 'gate') && target !== catalogMode;
    navigate(targetPath);
    if (switchingCatalog) {
      setQuery('');
      setSelectedDept('All');
      setSelectedYear('All');
      pendingDealRef.current = true;
      setAnimateDealKey((k) => k + 1);
    }
    window.scrollTo(0, 0);
  };

  // Trigger deal animation when catalog loads initially
  useEffect(() => {
    if (!loadingCompanies && filtered.length && firstDealRef.current) {
      pendingDealRef.current = true;
      setAnimateDealKey((k) => k + 1);
    }
  }, [loadingCompanies, filtered.length]);

  // Card-split dealing animation & intersection reveal
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || !filtered.length || isInfo) return undefined;

    const cards = filtered.map((c) => cardRefs.current.get(c.id)).filter(Boolean);
    if (!cards.length) return undefined;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isUnfiltered = query === '' && selectedDept === 'All' && !savedOnly && selectedYear === 'All';
    const shouldDeal = pendingDealRef.current && animateDealKey > 0 && !reduceMotion && isUnfiltered;

    if (!shouldDeal) {
      const io = new IntersectionObserver(
        (es) => {
          es.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add('in');
              io.unobserve(e.target);
            }
          });
        },
        { threshold: 0.08 }
      );
      cards.forEach((el) => {
        if (!el.classList.contains('dealing')) {
          el.classList.remove('stacked');
          el.style.transform = '';
          el.style.transitionDelay = '';
          el.style.zIndex = '';
        }
        io.observe(el);
      });
      return () => io.disconnect();
    }

    pendingDealRef.current = false;
    const holdMs = firstDealRef.current ? 480 : 380;
    firstDealRef.current = false;
    let dealTimer = 0;

    if (cards.length === 1) {
      const el = cards[0];
      el.classList.remove('in', 'dealing');
      el.classList.add('stacked');
      el.style.transform = 'translate3d(0, 14px, 0) scale(0.9)';
      void grid.offsetHeight;
      dealTimer = setTimeout(() => {
        el.classList.remove('stacked');
        el.classList.add('dealing');
        void grid.offsetHeight;
        el.classList.add('in');
        el.style.transform = '';
        dealTimer = setTimeout(() => el.classList.remove('dealing'), 1200);
      }, 140);
      return () => clearTimeout(dealTimer);
    }

    cards.forEach((el) => {
      el.classList.remove('in', 'stacked', 'dealing');
      el.style.transform = '';
      el.style.transitionDelay = '';
      el.style.zIndex = '';
    });

    const rects = cards.map((el) => el.getBoundingClientRect());
    const firstRowCount = rects.filter((r) => Math.abs(r.top - rects[0].top) < 12).length || 1;
    const midIdx = Math.floor((firstRowCount - 1) / 2);
    const anchor = rects[midIdx] || rects[0];
    const anchorCx = anchor.left + anchor.width / 2;
    const anchorCy = anchor.top + anchor.height / 2;

    cards.forEach((el, i) => {
      const r = rects[i];
      const dx = anchorCx - (r.left + r.width / 2);
      const dy = anchorCy - (r.top + r.height / 2);
      const stackAngle = i === midIdx ? 0 : (i < midIdx ? -3 : 3) + ((i % 3) - 1) * 1.2;
      el.classList.add('stacked');
      el.style.zIndex = String(cards.length - Math.abs(i - midIdx));
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${stackAngle}deg) scale(${i === midIdx ? 1 : 0.96})`;
    });
    void grid.offsetHeight;

    let dealIo = null;
    const release = () => {
      dealTimer = setTimeout(() => {
        cards.forEach((el) => {
          el.classList.remove('stacked');
          el.classList.add('dealing');
        });
        void grid.offsetHeight;
        let maxDelay = 0;
        cards.forEach((el, i) => {
          const dist = Math.abs(i - midIdx);
          const delay = dist * 140;
          if (delay > maxDelay) maxDelay = delay;
          el.style.transitionDelay = `${delay}ms`;
          el.classList.add('in');
          el.style.transform = '';
        });
        dealTimer = setTimeout(() => {
          cards.forEach((el) => {
            el.classList.remove('dealing');
            el.style.transitionDelay = '';
            el.style.zIndex = '';
          });
        }, maxDelay + 1220);
      }, holdMs);
    };

    dealIo = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          dealIo.disconnect();
          release();
        }
      },
      { threshold: 0.12 }
    );
    dealIo.observe(grid);

    return () => {
      clearTimeout(dealTimer);
      dealIo?.disconnect();
    };
  }, [animateDealKey, filtered, isInfo, query, selectedDept, savedOnly, selectedYear]);

  // Global keyboard shortcuts & scroll progress
  useEffect(() => {
    const onKey = (e) => {
      if (!isInfo && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === '/' && !isInfo && !e.target.closest('input,textarea,select')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(max > 0 ? Math.min(1, window.scrollY / max) : 0);
      setShowToTop(window.scrollY > 700);
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [isInfo]);

  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('student-side-collapsed') === '1'; } catch { return false; }
  });

  const noun = isGate
    ? companies.length === 1 ? 'GATE folder' : 'GATE folders'
    : companies.length === 1 ? 'company' : 'companies';

  return (
    <>
      <div className="scroll-progress" style={{ transform: `scaleX(${scrollPct})` }} />

      <div className={`app-shell student-shell ${collapsed ? 'collapsed' : ''}`}>
        <Sidebar
          storageKey="student-side-collapsed"
          collapsed={collapsed}
          onCollapseChange={setCollapsed}
          navLabel="Student navigation"
          topLink={{
            home: '/',
            pill: isAdmin ? { to: '/admin', label: 'Admin panel', icon: 'grid' } : null,
          }}
          items={
            <>
              <button
                type="button"
                className={`side-item ${mode === 'placement' ? 'active' : ''}`}
                title="Interview Prep"
                aria-current={mode === 'placement' ? 'page' : undefined}
                onClick={() => switchCatalog('placement')}
              >
                <span className="side-ic"><Icon name="folder" /></span>
                <span className="side-lbl">Interview Prep</span>
                <span className="side-badge">{placementCompanies.length}</span>
              </button>
              <button
                type="button"
                className={`side-item ${mode === 'gate' ? 'active' : ''}`}
                title="GATE Materials"
                aria-current={mode === 'gate' ? 'page' : undefined}
                onClick={() => switchCatalog('gate')}
              >
                <span className="side-ic"><Icon name="cap" /></span>
                <span className="side-lbl">GATE Materials</span>
                <span className="side-badge">{gateCompanies.length}</span>
              </button>
              <button
                type="button"
                className={`side-item ${mode === 'internships' ? 'active' : ''}`}
                title="Internships"
                aria-current={mode === 'internships' ? 'page' : undefined}
                onClick={() => switchCatalog('internships')}
              >
                <span className="side-ic"><Icon name="briefcase" /></span>
                <span className="side-lbl">Internships</span>
              </button>
            </>
          }
          secondaryItems={
            <>
              <button
                type="button"
                className={`side-item ${mode === 'about' ? 'active' : ''}`}
                title="About"
                aria-current={mode === 'about' ? 'page' : undefined}
                onClick={() => switchCatalog('about')}
              >
                <span className="side-ic"><Icon name="info" /></span>
                <span className="side-lbl">About</span>
              </button>
              <button
                type="button"
                className={`side-item ${mode === 'rules' ? 'active' : ''}`}
                title="Community rules"
                aria-current={mode === 'rules' ? 'page' : undefined}
                onClick={() => switchCatalog('rules')}
              >
                <span className="side-ic"><Icon name="rules" /></span>
                <span className="side-lbl">Rules</span>
              </button>
            </>
          }
          footerAction={
            <button
              type="button"
              className={`side-cta-btn ${mode === 'share' ? 'active' : ''}`}
              title="Share placement experience"
              aria-current={mode === 'share' ? 'page' : undefined}
              onClick={() => switchCatalog('share')}
            >
              <Icon name="edit" />
              <span className="side-cta-lbl">Share experience</span>
            </button>
          }
        />

        <div className="student-main">
          {isInfo ? (
            mode === 'internships' ? (
              <InternshipsPage />
            ) : mode === 'about' ? (
              <AboutView college={college} />
            ) : mode === 'rules' ? (
              <RulesView />
            ) : (
              <ShareExperienceView />
            )
          ) : (
            <>
              <section className="hero student-hero">
                <SceneCanvas variant="hero" />
                <div className="hero-inner">
                  <div className="greet">
                    👋 Welcome back, <b>{firstName}</b>
                  </div>
                  {newest && (
                    <div className="hero-chip">
                      <span className="live" />
                      Latest:{' '}
                      <a
                        href={`/read/${newest.g.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          openGuide(newest.g.id);
                        }}
                      >
                        {newest.c.name} {newest.g.year}
                      </a>{' '}
                      · {fmtDate(newest.g.updatedAt)}
                    </div>
                  )}
                  <span className="eyebrow">
                    {isGate ? 'GATE & Higher Studies' : 'Placement preparation'}
                  </span>
                  <h1>
                    {isGate ? (
                      <>
                        GATE <em>Preparation</em> &amp; Guides
                      </>
                    ) : (
                      <>
                        Company <em>Preparation</em> Guides
                      </>
                    )}
                  </h1>
                  <p className="lead">
                    {isGate
                      ? 'Subject-wise notes, core concept summaries, and past GATE paper PDFs curated for focused exam preparation.'
                      : 'Round-by-round interview experiences and a preparation plan for each company — compiled by the Career Development Centre from post-drive debriefs.'}
                  </p>
                  <div className="hero-stats">
                    <div className="hero-stat">
                      <CountUp value={companies.length} />
                      <span>{isGate ? 'GATE Folders' : 'Companies'}</span>
                    </div>
                    <div className="hero-stat">
                      <CountUp value={companies.reduce((n, c) => n + c.guides.length, 0)} />
                      <span>{isGate ? 'Study PDFs' : 'Guides'}</span>
                    </div>
                  </div>
                </div>
                <div className="hero-wave" aria-hidden="true" />
              </section>

              <main className="wrap">
                <SearchDock
                  searchInputRef={searchInputRef}
                  query={query}
                  onQueryChange={setQuery}
                  onOpenPalette={() => setPaletteOpen(true)}
                  isGate={isGate}
                  departments={departments}
                  selectedDept={selectedDept}
                  onSelectDept={setSelectedDept}
                  savedOnly={savedOnly}
                  savedCount={savedIds.size}
                  onToggleSaved={() => setSavedOnly((prev) => !prev)}
                  years={years}
                  selectedYear={selectedYear}
                  onSelectYear={setSelectedYear}
                  sortBy={sortBy}
                  onSortChange={setSortBy}
                />

                {recentItems.length > 0 && (
                  <div>
                    <div className="section-title">
                      Continue where you left off
                      <button
                        className="link-btn"
                        type="button"
                        onClick={() => {
                          setRecentList([]);
                          try { localStorage.setItem(storeKey('recent'), '[]'); } catch {}
                        }}
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="recent">
                      {recentItems.map(({ c, g }) => (
                        <div key={c.id} className="recent-item" style={colorStyle(c.color)}>
                          <a
                            href={`/read/${g.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              openGuide(g.id);
                            }}
                          >
                            <span className="dot">{c.name[0]?.toUpperCase()}</span>
                            <div>
                              <b>{c.name}</b>
                              <span>{g.year} guide</span>
                            </div>
                          </a>
                          <button
                            className="recent-x"
                            type="button"
                            title="Remove from this list"
                            aria-label={`Remove ${c.name} from continue reading`}
                            onClick={() => {
                              setRecentList((prev) => {
                                const next = prev.filter((r) => r.c !== c.id);
                                try { localStorage.setItem(storeKey('recent'), JSON.stringify(next)); } catch {}
                                return next;
                              });
                            }}
                          >
                            <Icon name="close" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="count-line">
                  {loadingCompanies ? 'Loading guides…' : `${filtered.length} of ${companies.length} ${noun}`}
                </div>

                <div ref={gridRef} className="grid" aria-live="polite">
                  {loadingCompanies ? (
                    [1, 2, 3].map((k) => <div key={k} className="skeleton" />)
                  ) : loadError ? (
                    <div className="empty" style={{ gridColumn: '1 / -1' }}>{loadError}</div>
                  ) : !filtered.length ? (
                    <div className="empty" style={{ gridColumn: '1 / -1' }}>
                      <div className="big">{companies.length ? '🔍' : isGate ? '🎓' : '📂'}</div>
                      <h3>
                        {companies.length
                          ? 'No guides match your filters'
                          : isGate
                          ? 'No GATE materials uploaded yet'
                          : 'No guides published yet'}
                      </h3>
                      <p>
                        {companies.length
                          ? 'Try a different keyword or clear the filters.'
                          : isGate
                          ? 'CDC will add GATE subject folders and PDFs here soon.'
                          : 'Check back soon — CDC adds guides after every drive.'}
                      </p>
                    </div>
                  ) : (
                    filtered.map((c) => (
                      <CompanyCard
                        key={c.id}
                        company={c}
                        shapeIndex={shapeMap.get(c.id) ?? 0}
                        selectedYear={selectedYear}
                        isSaved={savedIds.has(c.id)}
                        onToggleSave={toggleSave}
                        onOpenFolder={setPickerCompany}
                        onOpenGuide={(gid) => openGuide(gid)}
                        cardRef={(el) => {
                          if (el) cardRefs.current.set(c.id, el);
                          else cardRefs.current.delete(c.id);
                        }}
                      />
                    ))
                  )}
                </div>

                <div className="notice">
                  <Icon name="shield" />
                  <div>
                    <b>For {college} students only. </b>
                    These guides contain personal interview experiences. Please do not share the files or
                    screenshots outside the college. Patterns change between drives — use the guides to aim your
                    preparation, not limit it.
                  </div>
                </div>
              </main>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        className={`to-top ${showToTop ? 'show' : ''}`}
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <Icon name="up" />
      </button>

      {isAdmin && (
        <div className="preview-banner">
          Previewing the student view
          <button type="button" className="btn accent sm" onClick={() => navigate('/admin')}>
            Back to admin
          </button>
        </div>
      )}

      <FolderPickerModal
        company={pickerCompany}
        onClose={() => setPickerCompany(null)}
        onSelectGuide={(company, gid) => {
          setPickerCompany(null);
          openGuide(gid, company);
        }}
      />

      <QuickFindPalette
        open={paletteOpen}
        companies={allCompanies}
        savedIds={savedIds}
        onClose={() => setPaletteOpen(false)}
        onSelectGuide={(gid) => openGuide(gid)}
      />
    </>
  );
}
