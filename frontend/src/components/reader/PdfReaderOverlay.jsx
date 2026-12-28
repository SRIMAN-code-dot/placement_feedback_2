import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Icon } from '../common/Icon';
import { ConfirmModal } from '../common/Modal';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const HL_COLORS = {
  yellow: '#fff04d',
  green: '#8bf5ae',
  pink: '#ffa3c4',
  blue: '#8fd0ff',
};

const INK_COLORS = {
  black: '#111827',
  blue: '#1d4ed8',
  red: '#dc2626',
  green: '#15803d',
  orange: '#ea580c',
  purple: '#7c3aed',
};

function strokePathD(pts) {
  if (!pts || !pts.length) return '';
  const X = (p) => (p[0] * 1000).toFixed(1);
  const Y = (p) => (p[1] * 1000).toFixed(1);
  if (pts.length === 1) return `M${X(pts[0])} ${Y(pts[0])} L${X(pts[0])} ${Y(pts[0])}`;
  let d = `M${X(pts[0])} ${Y(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = ((pts[i][0] + pts[i + 1][0]) * 500).toFixed(1);
    const my = ((pts[i][1] + pts[i + 1][1]) * 500).toFixed(1);
    d += ` Q${X(pts[i])} ${Y(pts[i])} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${X(last)} ${Y(last)}`;
}

function PdfPage({
  pageNumber,
  doc,
  scale,
  width,
  height,
  observer,
  marks,
  tool,
  hlColor,
  inkColor,
  inkSize,
  onAddMark,
  onEraseMark,
}) {
  const pageRef = useRef(null);
  const canvasHostRef = useRef(null);
  const hlLayerRef = useRef(null);
  const inkLayerRef = useRef(null);
  const renderTaskRef = useRef(null);
  const renderedKeyRef = useRef('');

  const [loaded, setLoaded] = useState(false);
  const [hlDraft, setHlDraft] = useState(null);
  const [inkDraft, setInkDraft] = useState(null);

  const dragStateRef = useRef({
    hlStart: null,
    inkPts: null,
    inkRect: null,
    lastPx: null,
  });

  const renderPage = useCallback(async () => {
    if (!doc) return;
    const targetDpr = Math.max(window.devicePixelRatio || 1, 3);
    try {
      const page = await doc.getPage(pageNumber);
      const cssVp = page.getViewport({ scale });
      const cssW = Math.round(cssVp.width);
      const cssH = Math.round(cssVp.height);
      const pixelBudget = Math.sqrt(16000000 / Math.max(1, cssW * cssH));
      const outputScale = Math.max(1, Math.min(4, targetDpr, pixelBudget));
      const key = `${scale.toFixed(4)}@${outputScale.toFixed(2)}`;
      if (renderedKeyRef.current === key) return;
      renderedKeyRef.current = key;

      renderTaskRef.current?.cancel();

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(cssW * outputScale);
      canvas.height = Math.round(cssH * outputScale);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      const ctx = canvas.getContext('2d', { alpha: false });
      const task = page.render({
        canvasContext: ctx,
        viewport: cssVp,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null,
      });
      renderTaskRef.current = task;
      await task.promise;

      if (renderedKeyRef.current !== key || !canvasHostRef.current) return;
      canvasHostRef.current.replaceChildren(canvas);
      setLoaded(true);
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') {
        renderedKeyRef.current = '';
      }
    }
  }, [doc, pageNumber, scale]);

  useEffect(() => {
    renderedKeyRef.current = '';
    setLoaded(false);
    if (canvasHostRef.current) canvasHostRef.current.replaceChildren();
    const el = pageRef.current;
    if (!el || !observer) return undefined;
    el.__renderTrigger = renderPage;
    observer.observe(el);
    return () => {
      renderTaskRef.current?.cancel();
      observer.unobserve(el);
    };
  }, [observer, renderPage, scale]);

  const hlMarks = marks.filter((m) => !m.t);
  const inkMarks = marks.filter((m) => m.t === 'pen' || m.t === 'pencil');

  return (
    <div
      ref={pageRef}
      className={`pdf-page ${loaded ? '' : 'loading'}`}
      data-n={pageNumber}
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      <div ref={canvasHostRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Highlight Layer */}
      <div
        ref={hlLayerRef}
        className="hl-layer"
        onPointerDown={(e) => {
          if (tool !== 'mark' || e.button > 0) return;
          const r = hlLayerRef.current.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width;
          const y = (e.clientY - r.top) / r.height;
          dragStateRef.current.hlStart = { x, y, r };
          setHlDraft({ left: x * 100, top: y * 100, width: 0, height: 0 });
          hlLayerRef.current.setPointerCapture(e.pointerId);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          const st = dragStateRef.current.hlStart;
          if (!st) return;
          const x = Math.min(1, Math.max(0, (e.clientX - st.r.left) / st.r.width));
          const y = Math.min(1, Math.max(0, (e.clientY - st.r.top) / st.r.height));
          setHlDraft({
            left: Math.min(st.x, x) * 100,
            top: Math.min(st.y, y) * 100,
            width: Math.abs(x - st.x) * 100,
            height: Math.abs(y - st.y) * 100,
          });
        }}
        onPointerUp={(e) => {
          const st = dragStateRef.current.hlStart;
          if (!st) return;
          const x = Math.min(1, Math.max(0, (e.clientX - st.r.left) / st.r.width));
          const y = Math.min(1, Math.max(0, (e.clientY - st.r.top) / st.r.height));
          const m = {
            x: Math.min(st.x, x),
            y: Math.min(st.y, y),
            w: Math.abs(x - st.x),
            h: Math.abs(y - st.y),
            c: hlColor,
          };
          dragStateRef.current.hlStart = null;
          setHlDraft(null);
          if (m.w >= 0.01 && m.h >= 0.004) onAddMark(pageNumber, m);
        }}
        onPointerCancel={() => {
          dragStateRef.current.hlStart = null;
          setHlDraft(null);
        }}
      >
        {hlMarks.map((m, idx) => (
          <div
            key={`hl-${idx}`}
            className="hl"
            style={{
              left: `${m.x * 100}%`,
              top: `${m.y * 100}%`,
              width: `${m.w * 100}%`,
              height: `${m.h * 100}%`,
              background: HL_COLORS[m.c] || HL_COLORS.yellow,
            }}
            onClick={() => tool === 'erase' && onEraseMark(pageNumber, m)}
            onPointerEnter={(e) => tool === 'erase' && e.buttons === 1 && onEraseMark(pageNumber, m)}
          />
        ))}
        {hlDraft && (
          <div
            className="hl draft"
            style={{
              left: `${hlDraft.left}%`,
              top: `${hlDraft.top}%`,
              width: `${hlDraft.width}%`,
              height: `${hlDraft.height}%`,
              background: HL_COLORS[hlColor],
            }}
          />
        )}
      </div>

      {/* OneNote Pen & Pencil SVG Ink Layer */}
      <svg
        ref={inkLayerRef}
        className="ink-layer"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          if ((tool !== 'pen' && tool !== 'pencil') || e.button > 0) return;
          const r = inkLayerRef.current.getBoundingClientRect();
          const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
          const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
          const pts = [[+x.toFixed(4), +y.toFixed(4)]];
          dragStateRef.current.inkPts = pts;
          dragStateRef.current.inkRect = r;
          dragStateRef.current.lastPx = [e.clientX, e.clientY];
          setInkDraft({ t: tool, c: inkColor, s: inkSize, pts });
          inkLayerRef.current.setPointerCapture(e.pointerId);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          const st = dragStateRef.current;
          if (!st.inkPts || !st.lastPx || !st.inkRect) return;
          const dx = e.clientX - st.lastPx[0];
          const dy = e.clientY - st.lastPx[1];
          if (dx * dx + dy * dy < 4) return;
          st.lastPx = [e.clientX, e.clientY];
          const x = Math.min(1, Math.max(0, (e.clientX - st.inkRect.left) / st.inkRect.width));
          const y = Math.min(1, Math.max(0, (e.clientY - st.inkRect.top) / st.inkRect.height));
          const nextPts = [...st.inkPts, [+x.toFixed(4), +y.toFixed(4)]];
          st.inkPts = nextPts;
          setInkDraft({ t: tool, c: inkColor, s: inkSize, pts: nextPts });
        }}
        onPointerUp={() => {
          const st = dragStateRef.current;
          if (!st.inkPts) return;
          const pts = [...st.inkPts];
          if (pts.length === 1) {
            const [x0, y0] = pts[0];
            pts.push([+Math.min(1, x0 + 0.0015).toFixed(4), +Math.min(1, y0 + 0.0015).toFixed(4)]);
          }
          st.inkPts = null;
          st.inkRect = null;
          st.lastPx = null;
          setInkDraft(null);
          onAddMark(pageNumber, { t: tool, c: inkColor, s: inkSize, pts });
        }}
        onPointerCancel={() => {
          dragStateRef.current.inkPts = null;
          dragStateRef.current.inkRect = null;
          dragStateRef.current.lastPx = null;
          setInkDraft(null);
        }}
      >
        {inkMarks.map((m, idx) => {
          const hex = INK_COLORS[m.c] || HL_COLORS[m.c] || INK_COLORS.black;
          const s = Math.min(20, Math.max(1, Number(m.s) || 3));
          return (
            <path
              key={`ink-${idx}`}
              d={strokePathD(m.pts)}
              vectorEffect="non-scaling-stroke"
              className={`ink-stroke is-${m.t}`}
              stroke={hex}
              strokeWidth={s}
              strokeDasharray={
                m.t === 'pencil'
                  ? `${Math.max(0.8, s * 0.35).toFixed(2)} ${Math.max(0.6, s * 0.28).toFixed(2)}`
                  : undefined
              }
              onClick={() => tool === 'erase' && onEraseMark(pageNumber, m)}
              onPointerEnter={(e) => tool === 'erase' && e.buttons === 1 && onEraseMark(pageNumber, m)}
            />
          );
        })}
        {inkDraft && (
          <path
            d={strokePathD(inkDraft.pts)}
            vectorEffect="non-scaling-stroke"
            className={`ink-stroke is-${inkDraft.t} draft`}
            stroke={INK_COLORS[inkDraft.c] || INK_COLORS.black}
            strokeWidth={inkDraft.s}
            strokeDasharray={
              inkDraft.t === 'pencil'
                ? `${Math.max(0.8, inkDraft.s * 0.35).toFixed(2)} ${Math.max(0.6, inkDraft.s * 0.28).toFixed(2)}`
                : undefined
            }
          />
        )}
      </svg>
    </div>
  );
}

export function PdfReaderOverlay({ guideId, companies, onClose, onSwitchGuide }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const persist = user?.role !== 'admin';
  const scrollerRef = useRef(null);
  const saveTimerRef = useRef(null);
  const dirtyRef = useRef(false);
  const marksRef = useRef({});

  const [doc, setDoc] = useState(null);
  const [baseViewport, setBaseViewport] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scrollPct, setScrollPct] = useState(0);
  const [scale, setScale] = useState(1);
  const [fitWidth, setFitWidth] = useState(true);
  const [statusMsg, setStatusMsg] = useState('Opening guide…');
  const [observer, setObserver] = useState(null);

  const [tool, setToolState] = useState(null);
  const [hlColor, setHlColor] = useState('yellow');
  const [inkColor, setInkColor] = useState('black');
  const [sizes, setSizes] = useState({ pen: 3, pencil: 3.5 });
  const [marks, setMarks] = useState({});
  const [history, setHistory] = useState([]);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const { company, guide } = useMemo(() => {
    for (const c of companies || []) {
      const g = c.guides?.find((x) => x.id === Number(guideId));
      if (g) return { company: c, guide: g };
    }
    return { company: null, guide: null };
  }, [companies, guideId]);

  const hlStorageKey = `hl:${user?.id}:${guideId}`;
  const hlApiUrl = `/api/guides/${guideId}/highlights`;

  const flushHighlights = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (!persist || !dirtyRef.current) return;
    dirtyRef.current = false;
    fetch(hlApiUrl, {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
      body: JSON.stringify({ marks: marksRef.current }),
    })
      .then((r) => {
        if (!r.ok) dirtyRef.current = true;
      })
      .catch(() => {
        dirtyRef.current = true;
      });
  }, [hlApiUrl, persist]);

  const scheduleSave = useCallback(
    (nextMarks) => {
      marksRef.current = nextMarks;
      if (!persist) return;
      try {
        localStorage.setItem(hlStorageKey, JSON.stringify(nextMarks));
      } catch {}
      dirtyRef.current = true;
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(flushHighlights, 600);
    },
    [flushHighlights, hlStorageKey, persist]
  );

  // Load highlights and PDF document
  useEffect(() => {
    if (!guideId) return undefined;
    let cancelled = false;
    let loadingTask = null;

    setDoc(null);
    setBaseViewport(null);
    setNumPages(0);
    setCurrentPage(1);
    setScrollPct(0);
    setHistory([]);
    setStatusMsg('Opening guide…');

    document.body.style.overflow = 'hidden';

    (async () => {
      let initialMarks = {};
      if (persist) {
        const readLocal = () => {
          try { return JSON.parse(localStorage.getItem(hlStorageKey)) || {}; } catch { return {}; }
        };
        try {
          const res = await api.get(hlApiUrl);
          initialMarks = res.marks || {};
          const local = readLocal();
          if (!Object.keys(initialMarks).length && Object.keys(local).length) {
            initialMarks = local;
            dirtyRef.current = true;
          }
        } catch {
          initialMarks = readLocal();
        }
      }
      if (cancelled) return;
      marksRef.current = initialMarks;
      setMarks(initialMarks);

      loadingTask = pdfjsLib.getDocument({ url: `/api/guides/${guideId}/file`, withCredentials: true });
      const pdfDoc = await loadingTask.promise;
      if (cancelled) {
        pdfDoc.destroy();
        return;
      }
      const firstPage = await pdfDoc.getPage(1);
      if (cancelled) {
        pdfDoc.destroy();
        return;
      }
      setBaseViewport(firstPage.getViewport({ scale: 1 }));
      setNumPages(pdfDoc.numPages);
      setDoc(pdfDoc);
      setStatusMsg('');
    })().catch(() => {
      if (!cancelled) {
        setStatusMsg('Sorry, this guide could not be displayed. Please try again, or contact the Career Development Centre.');
      }
    });

    const onHide = () => flushHighlights();
    window.addEventListener('pagehide', onHide);

    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', onHide);
      flushHighlights();
      try { loadingTask?.destroy(); } catch {}
      document.body.style.overflow = '';
    };
  }, [guideId, hlApiUrl, hlStorageKey, persist, flushHighlights]);

  // Fit-width & resize listener
  useEffect(() => {
    if (!baseViewport || !fitWidth || !scrollerRef.current) return undefined;
    const recalc = () => {
      if (!scrollerRef.current || !baseViewport) return;
      const nextScale = Math.min(1.55, Math.max(0.4, (scrollerRef.current.clientWidth - 36) / baseViewport.width));
      setScale(nextScale);
    };
    recalc();
    window.addEventListener('resize', recalc);
    return () => window.removeEventListener('resize', recalc);
  }, [baseViewport, fitWidth]);

  // IntersectionObserver for lazy high-DPI page rendering
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || !doc) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) e.target.__renderTrigger?.();
        }
      },
      { root, rootMargin: '900px 0px' }
    );
    setObserver(io);
    return () => io.disconnect();
  }, [doc]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (clearConfirmOpen) return;
      if (e.key === 'Escape') {
        if (tool) setToolState(null);
        else onClose();
      } else if (e.key === '+' || e.key === '=') {
        setFitWidth(false);
        setScale((prev) => Math.min(3, prev + 0.15));
      } else if (e.key === '-') {
        setFitWidth(false);
        setScale((prev) => Math.max(0.4, prev - 0.15));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tool, clearConfirmOpen, onClose]);

  const setTool = (next) => {
    setToolState(next);
    if (next === 'mark' && !sessionStorage.getItem('hl-hint')) {
      toast(
        persist
          ? 'Drag across the text to highlight it. Notes are private and saved to your account.'
          : 'Preview mode: you can try highlighting & drawing, but admin annotations are not saved.'
      );
      try { sessionStorage.setItem('hl-hint', '1'); } catch {}
    } else if ((next === 'pen' || next === 'pencil') && !sessionStorage.getItem('ink-hint')) {
      toast(
        persist
          ? 'Draw freely over the PDF. Pick colors and adjust stroke thickness above.'
          : 'Preview mode: you can draw freely over the PDF, but admin annotations are not saved.'
      );
      try { sessionStorage.setItem('ink-hint', '1'); } catch {}
    }
  };

  const handleAddMark = useCallback(
    (pageNum, m) => {
      setMarks((prev) => {
        const next = { ...prev, [pageNum]: [...(prev[pageNum] || []), m] };
        scheduleSave(next);
        return next;
      });
      setHistory((prev) => [...prev, { op: 'add', n: pageNum, m }]);
    },
    [scheduleSave]
  );

  const handleEraseMark = useCallback(
    (pageNum, m) => {
      setMarks((prev) => {
        const list = (prev[pageNum] || []).filter((x) => x !== m);
        const next = { ...prev };
        if (list.length) next[pageNum] = list;
        else delete next[pageNum];
        scheduleSave(next);
        return next;
      });
      setHistory((prev) => [...prev, { op: 'erase', n: pageNum, m }]);
    },
    [scheduleSave]
  );

  const handleUndo = () => {
    setHistory((prev) => {
      if (!prev.length) {
        toast('Nothing to undo.');
        return prev;
      }
      const last = prev[prev.length - 1];
      setMarks((curr) => {
        const next = { ...curr };
        if (last.op === 'erase') {
          next[last.n] = [...(next[last.n] || []), last.m];
        } else {
          const filtered = (next[last.n] || []).filter((x) => x !== last.m);
          if (filtered.length) next[last.n] = filtered;
          else delete next[last.n];
        }
        scheduleSave(next);
        return next;
      });
      return prev.slice(0, -1);
    });
  };

  const activeStrokeKey = tool === 'pencil' ? 'pencil' : 'pen';
  const activeStrokeSize = sizes[activeStrokeKey];

  const optLabel = (g) => {
    const raw = g.batchLabel || g.originalName.replace(/\.pdf$/i, '');
    const full = `${g.year} · ${raw}`;
    return full.length > 28 ? `${full.slice(0, 27)}…` : full;
  };

  const handleScroll = () => {
    const sc = scrollerRef.current;
    if (!sc) return;
    const max = sc.scrollHeight - sc.clientHeight;
    setScrollPct(max > 0 ? (sc.scrollTop / max) * 100 : 0);
    const mid = sc.getBoundingClientRect().top + sc.clientHeight * 0.35;
    const nodes = sc.querySelectorAll('.pdf-page');
    for (const node of nodes) {
      if (node.getBoundingClientRect().bottom > mid) {
        setCurrentPage(Number(node.dataset.n));
        break;
      }
    }
  };

  const pageW = baseViewport ? Math.round(baseViewport.width * scale) : 0;
  const pageH = baseViewport ? Math.round(baseViewport.height * scale) : 0;

  return (
    <div className="reader" role="dialog" aria-modal="true" aria-label="Guide reader">
      <div className="reader-bar">
        <h3 style={{ '--c': company?.color || '#1b3fa8' }}>
          <span className="dot" />
          {company ? company.name : 'Guide'}
          {guide && (
            <em>
              {guide.batchLabel && guide.batchLabel.includes(String(guide.year))
                ? guide.batchLabel
                : `${guide.batchLabel || 'Interview guide'} · ${guide.year}`}
            </em>
          )}
        </h3>

        {company?.guides?.length > 1 && (
          <select
            className="reader-file-sel"
            aria-label="Switch PDF in folder"
            value={guideId}
            onChange={(e) => onSwitchGuide(Number(e.target.value))}
          >
            {company.guides.map((g) => (
              <option key={g.id} value={g.id} title={`${g.year} — ${g.batchLabel || g.originalName}`}>
                {optLabel(g)}
              </option>
            ))}
          </select>
        )}

        <div
          className={`hl-tools ${tool === 'mark' ? 'mode-mark' : ''} ${
            tool === 'pen' || tool === 'pencil' ? 'mode-ink' : ''
          }`}
        >
          <button
            className={`btn ${tool === 'pen' ? 'on' : ''}`}
            type="button"
            title="Draw smoothly with Pen"
            onClick={() => setTool(tool === 'pen' ? null : 'pen')}
          >
            <Icon name="pen" />
            <span>Pen</span>
          </button>
          <button
            className={`btn ${tool === 'pencil' ? 'on' : ''}`}
            type="button"
            title="Sketch with Pencil"
            onClick={() => setTool(tool === 'pencil' ? null : 'pencil')}
          >
            <Icon name="pencil" />
            <span>Pencil</span>
          </button>
          <button
            className={`btn ${tool === 'mark' ? 'on' : ''}`}
            type="button"
            title="Highlight important text"
            onClick={() => setTool(tool === 'mark' ? null : 'mark')}
          >
            <Icon name="marker" />
            <span>Highlight</span>
          </button>

          <div className="hl-swatches">
            {Object.entries(HL_COLORS).map(([name, hex]) => (
              <button
                key={`hl-${name}`}
                type="button"
                className={`hl-swatch sw-mark ${name === hlColor ? 'sel' : ''}`}
                style={{ '--sw': hex }}
                aria-label={`${name} highlighter`}
                title={name}
                onClick={() => {
                  setHlColor(name);
                  if (tool !== 'mark') setTool('mark');
                }}
              />
            ))}
            {Object.entries(INK_COLORS).map(([name, hex]) => (
              <button
                key={`ink-${name}`}
                type="button"
                className={`hl-swatch sw-ink ${name === inkColor ? 'sel' : ''}`}
                style={{ '--sw': hex }}
                aria-label={`${name} ink`}
                title={name}
                onClick={() => {
                  setInkColor(name);
                  if (tool !== 'pen' && tool !== 'pencil') setTool('pen');
                }}
              />
            ))}
            <div className="hl-thickness" title="Stroke thickness">
              <span
                className="hl-size-dot"
                style={{
                  '--sz': `${Math.min(16, Math.max(4, activeStrokeSize + 2))}px`,
                  '--sw': INK_COLORS[inkColor] || INK_COLORS.black,
                }}
              />
              <input
                className="hl-size-range"
                type="range"
                min="1"
                max="14"
                step="0.5"
                value={activeStrokeSize}
                aria-label="Stroke thickness"
                onChange={(e) =>
                  setSizes((prev) => ({ ...prev, [activeStrokeKey]: Number(e.target.value) }))
                }
              />
              <span className="hl-size-val">{activeStrokeSize}px</span>
            </div>
          </div>

          <button
            className={`btn ${tool === 'erase' ? 'on' : ''}`}
            type="button"
            title="Erase highlights or drawings"
            aria-label="Eraser"
            onClick={() => setTool(tool === 'erase' ? null : 'erase')}
          >
            <Icon name="eraser" />
          </button>
          <button
            className="btn"
            type="button"
            title="Undo last action"
            aria-label="Undo"
            onClick={handleUndo}
          >
            <Icon name="undo" />
          </button>
          <button
            className="btn"
            type="button"
            title="Clear all annotations"
            onClick={() => {
              if (!Object.keys(marks).length) {
                toast('There are no highlights or drawings to clear.');
                return;
              }
              setClearConfirmOpen(true);
            }}
          >
            Clear
          </button>
        </div>

        <div className="reader-zoom">
          <button
            className="btn"
            type="button"
            aria-label="Zoom out"
            title="Zoom out (-)"
            onClick={() => {
              setFitWidth(false);
              setScale((prev) => Math.max(0.4, prev - 0.15));
            }}
          >
            <Icon name="zoomout" />
          </button>
          <span className="pg reader-zoom-lbl">{Math.round(scale * 100)}%</span>
          <button
            className="btn"
            type="button"
            aria-label="Zoom in"
            title="Zoom in (+)"
            onClick={() => {
              setFitWidth(false);
              setScale((prev) => Math.min(3, prev + 0.15));
            }}
          >
            <Icon name="zoomin" />
          </button>
          <button
            className="btn"
            type="button"
            title="Fit to width"
            aria-label="Fit to width"
            onClick={() => setFitWidth(true)}
          >
            <Icon name="fit" />
          </button>
        </div>

        <span className="pg reader-pg">{numPages ? `${currentPage} / ${numPages}` : '–'}</span>

        <button
          className="btn reader-close"
          type="button"
          aria-label="Close reader"
          onClick={onClose}
        >
          <Icon name="close" />
          Close
        </button>
      </div>

      <div className="reader-prog">
        <i style={{ width: `${scrollPct}%` }} />
      </div>

      <div
        ref={scrollerRef}
        className="reader-scroll"
        tabIndex={0}
        data-tool={tool || undefined}
        onScroll={handleScroll}
        onContextMenu={(e) => e.preventDefault()}
      >
        {statusMsg ? (
          <div className="reader-msg">{statusMsg}</div>
        ) : (
          <div className="reader-pages">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPage
                key={`${guideId}-${pageNum}`}
                pageNumber={pageNum}
                doc={doc}
                scale={scale}
                width={pageW}
                height={pageH}
                observer={observer}
                marks={marks[pageNum] || []}
                tool={tool}
                hlColor={hlColor}
                inkColor={inkColor}
                inkSize={activeStrokeSize}
                onAddMark={handleAddMark}
                onEraseMark={handleEraseMark}
              />
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={clearConfirmOpen}
        title="Clear all annotations?"
        message="All your highlights and drawings in this guide will be removed."
        confirmLabel="Clear all"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={() => {
          setMarks({});
          setHistory([]);
          scheduleSave({});
          setClearConfirmOpen(false);
        }}
      />
    </div>
  );
}
