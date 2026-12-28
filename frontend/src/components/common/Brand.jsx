import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext';
import { avatarColor, initials } from '../../utils/format';
import { Icon } from './Icon';

export function Brand({ college = 'PSG iTech' }) {
  return (
    <Link className="brand" to="/">
      <span className="mark">
        <img src="/img/logo.png?v=3" alt={college} />
      </span>
      <span>
        {college} Placement Guides
        <small>Career Development Centre</small>
      </span>
    </Link>
  );
}

export function ThemeToggle({ solid = false }) {
  const { toggleTheme } = useTheme();
  return (
    <button
      className={`theme-btn ${solid ? 'solid' : ''}`}
      type="button"
      title="Switch light / dark theme"
      aria-label="Switch light or dark theme"
      onClick={toggleTheme}
    >
      <Icon name="sun" className="sun" />
      <Icon name="moon" className="moon" />
    </button>
  );
}

export function UserAvatar({ user, emblem = false }) {
  if (user?.picture) {
    return (
      <span className="avatar">
        <img src={user.picture} alt="" referrerPolicy="no-referrer" />
      </span>
    );
  }
  const seed = user?.name || user?.login || 'U';
  const bg = avatarColor(seed);
  if (emblem) {
    const letter = (seed.trim()[0] || 'U').toUpperCase();
    return (
      <span className="acct-emblem" style={{ background: bg }} aria-hidden="true">
        <span className="acct-initial">{letter}</span>
      </span>
    );
  }
  return (
    <span className="avatar" style={{ background: bg, color: '#fff' }}>
      {initials(user?.name || seed)}
    </span>
  );
}

export function CountUp({ value, duration = 900 }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      setDisplay(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <b>{Number(display || 0).toLocaleString()}</b>;
}
