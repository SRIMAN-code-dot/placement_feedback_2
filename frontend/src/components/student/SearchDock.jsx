import { Icon } from '../common/Icon';

export function SearchDock({
  searchInputRef,
  query,
  onQueryChange,
  onOpenPalette,
  isGate,
  departments,
  selectedDept,
  onSelectDept,
  savedOnly,
  savedCount,
  onToggleSaved,
  years,
  selectedYear,
  onSelectYear,
  sortBy,
  onSortChange,
}) {
  return (
    <section className="search-dock" aria-label="Search and filter guides">
      <div className="dock-search">
        <span className="dock-ic">
          <Icon name="search" />
        </span>
        <input
          ref={searchInputRef}
          type="search"
          value={query}
          placeholder={
            isGate
              ? 'Search GATE subjects, streams, or topics (e.g. Algorithms, Maths)…'
              : 'Search companies, roles, skills, or topics (e.g. DSA, CAD)…'
          }
          aria-label="Search guides"
          autoComplete="off"
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {query.trim() && (
          <button
            className="dock-clear"
            type="button"
            title="Clear search"
            aria-label="Clear search"
            onClick={() => {
              onQueryChange('');
              searchInputRef.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
        <button
          className="dock-kbd"
          type="button"
          title="Open quick finder (Ctrl/⌘ + K)"
          onClick={onOpenPalette}
        >
          <span className="kbd">/</span>
          <span className="kbd">⌘K</span>
        </button>
      </div>

      <div className="filters">
        <div
          className="dept-rail"
          role="tablist"
          aria-label={isGate ? 'Filter by GATE stream' : 'Filter by department'}
        >
          {departments.map((d) => (
            <button
              key={d}
              type="button"
              className={`dept-tab ${selectedDept.toLowerCase() === d.toLowerCase() ? 'active' : ''}`}
              onClick={() => onSelectDept(d)}
            >
              {d === 'All' ? (isGate ? 'All streams' : 'All departments') : d}
            </button>
          ))}
        </div>

        <div className="dock-controls">
          <button
            type="button"
            className={`fav-pill ${savedOnly ? 'active' : ''}`}
            onClick={onToggleSaved}
          >
            <Icon name="star" />
            <span>Favourites</span>
            {savedCount > 0 && <span className="fav-count">{savedCount}</span>}
          </button>

          {years.length > 1 && (
            <select
              className="dock-sel"
              aria-label="Filter by year"
              value={selectedYear}
              onChange={(e) => onSelectYear(e.target.value)}
            >
              <option value="All">All years</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>
          )}

          <select
            className="dock-sel"
            aria-label="Sort guides"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value)}
          >
            <option value="az">Sort: A → Z</option>
            <option value="new">Sort: Latest</option>
          </select>
        </div>
      </div>
    </section>
  );
}
