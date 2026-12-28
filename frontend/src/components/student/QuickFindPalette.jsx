import { useEffect, useMemo, useRef, useState } from 'react';
import { colorStyle } from '../../utils/format';

export function QuickFindPalette({ open, companies, savedIds, onClose, onSelectGuide }) {
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return companies
      .filter((c) => !q || [c.name, c.role, ...c.topics, ...c.departments].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(savedIds.has(b.id)) - Number(savedIds.has(a.id)))
      .slice(0, 8);
  }, [companies, query, savedIds]);

  const activeIdx = Math.min(sel, Math.max(0, results.length - 1));

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setSel(0);
    setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSel((prev) => (prev + 1) % Math.max(1, results.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSel((prev) => (prev - 1 + Math.max(1, results.length)) % Math.max(1, results.length));
      } else if (e.key === 'Enter' && results[activeIdx]?.guides?.[0]) {
        e.preventDefault();
        onSelectGuide(results[activeIdx].guides[0].id);
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, results, activeIdx, onClose, onSelectGuide]);

  if (!open) return null;

  return (
    <div
      className="overlay palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pal" role="dialog" aria-modal="true" aria-label="Quick find">
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder="Jump to a company or topic…"
          aria-label="Quick find"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setSel(0);
          }}
        />
        <ul role="listbox">
          {!results.length ? (
            <li style={{ color: 'var(--muted)', cursor: 'default' }}>No matches</li>
          ) : (
            results.map((c, i) => (
              <li
                key={c.id}
                role="option"
                aria-selected={i === activeIdx}
                style={colorStyle(c.color)}
                onMouseMove={() => {
                  if (activeIdx !== i) setSel(i);
                }}
                onClick={() => {
                  if (c.guides?.[0]) {
                    onSelectGuide(c.guides[0].id);
                    onClose();
                  }
                }}
              >
                <span className="dot">{c.name[0]?.toUpperCase()}</span>
                <div>
                  <b>
                    {c.name}
                    {savedIds.has(c.id) ? ' ♥' : ''}
                  </b>
                  <small>{c.role}</small>
                </div>
                <span className="go">Open ↵</span>
              </li>
            ))
          )}
        </ul>
        <div className="foot">
          <span>
            <span className="kbd">↑↓</span> navigate
          </span>
          <span>
            <span className="kbd">↵</span> open
          </span>
          <span>
            <span className="kbd">esc</span> close
          </span>
        </div>
      </div>
    </div>
  );
}
