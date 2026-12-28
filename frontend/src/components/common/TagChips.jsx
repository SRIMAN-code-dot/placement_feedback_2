import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export function TagRow({ items = [], className = 'tags single-line' }) {
  const rowRef = useRef(null);
  const [visibleCount, setVisibleCount] = useState(items.length);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !items.length) return;

    const measure = () => {
      const pills = Array.from(row.querySelectorAll('[data-tag-pill]'));
      const moreEl = row.querySelector('[data-tag-more]');
      if (!pills.length) return;

      pills.forEach((p) => { p.hidden = false; });
      if (moreEl) moreEl.hidden = true;

      const maxW = row.clientWidth;
      if (!maxW) return;

      let shown = pills.length;
      while (shown > 1 && row.scrollWidth > maxW) {
        shown--;
        pills[shown].hidden = true;
        if (moreEl) {
          moreEl.textContent = `+${pills.length - shown}`;
          moreEl.hidden = false;
        }
      }
      setVisibleCount(shown);
    };

    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [items]);

  if (!items.length) return <div className={className} />;

  return (
    <div ref={rowRef} className={className}>
      {items.map(([label, cls], idx) => (
        <span
          key={`${label}-${idx}`}
          data-tag-pill
          className={`tag ${cls || ''}`.trim()}
          hidden={idx >= visibleCount}
        >
          {label}
        </span>
      ))}
      <span
        data-tag-more
        className="tag tag-more"
        hidden={visibleCount >= items.length}
      >
        {visibleCount < items.length ? `+${items.length - visibleCount}` : ''}
      </span>
    </div>
  );
}

export function ChipsInput({ value = [], onChange, placeholder = 'Type and press Enter', suggestions = [] }) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const dlId = useId();

  useEffect(() => {
    setDraft('');
  }, [placeholder]);

  const commit = (raw = draft) => {
    const v = raw.replace(/,/g, '').trim();
    if (v && !value.some((x) => x.toLowerCase() === v.toLowerCase())) {
      onChange([...value, v]);
    }
    setDraft('');
  };

  return (
    <div className="chips-input" onClick={() => inputRef.current?.focus()}>
      {value.map((item, i) => (
        <span key={`${item}-${i}`} className="chip">
          {item}
          <button
            type="button"
            aria-label={`Remove ${item}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(value.filter((_, idx) => idx !== i));
            }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        type="text"
        value={draft}
        placeholder={placeholder}
        aria-label={placeholder}
        list={suggestions.length ? dlId : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => {
          if (draft.trim()) commit();
        }}
      />
      {suggestions.length > 0 && (
        <datalist id={dlId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </div>
  );
}
