function polyPoints(cx, cy, r, sides, rotDeg = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = ((rotDeg + (i * 360) / sides - 90) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function starPoints(cx, cy, outerR, innerR, points = 5, rotDeg = 0) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = ((rotDeg + (i * 180) / points - 90) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

const SLOTS = [
  [275, 138, 56, 12, 0.13],
  [282, 34, 24, -18, 0.17],
  [206, 46, 20, 24, 0.14],
  [232, 108, 16, -28, 0.18],
  [164, 146, 14, 16, 0.13],
  [174, 22, 9, 35, 0.2],
];

export function BannerShapes({ seed = 0 }) {
  const kind = ((Math.floor(Number(seed)) || 0) % 24 + 24) % 24;

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMaxYMid slice"
      className="geo-bg"
      aria-hidden="true"
    >
      {SLOTS.map(([cx, cy, r, rot, op], idx) => {
        const sw = Math.max(2.6, r * 0.16);
        const sop = op + 0.08;
        if (kind === 0) return <circle key={idx} cx={cx} cy={cy} r={r} fill="currentColor" opacity={op} />;
        if (kind === 1) {
          const sz = r * 1.65;
          return <rect key={idx} x={cx - sz / 2} y={cy - sz / 2} width={sz} height={sz} rx={r * 0.28} transform={`rotate(${rot} ${cx} ${cy})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 2) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.15, 3, rot)} fill="currentColor" opacity={op} />;
        if (kind === 3) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.05, 5, rot)} fill="currentColor" opacity={op} />;
        if (kind === 4) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.05, 6, rot)} fill="currentColor" opacity={op} />;
        if (kind === 5) {
          const sz = r * 1.45;
          return <rect key={idx} x={cx - sz / 2} y={cy - sz / 2} width={sz} height={sz} rx={3} transform={`rotate(${45 + rot} ${cx} ${cy})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 6) return <circle key={idx} cx={cx} cy={cy} r={r * 0.88} fill="none" stroke="currentColor" strokeWidth={sw} opacity={sop} />;
        if (kind === 7) return <polygon key={idx} points={starPoints(cx, cy, r * 1.12, r * 0.48, 5, rot)} fill="currentColor" opacity={op} />;
        if (kind === 8) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.05, 8, rot)} fill="currentColor" opacity={op} />;
        if (kind === 9) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.05, 7, rot)} fill="currentColor" opacity={op} />;
        if (kind === 10) return <polygon key={idx} points={starPoints(cx, cy, r * 1.18, r * 0.36, 4, rot)} fill="currentColor" opacity={op} />;
        if (kind === 11) return <polygon key={idx} points={starPoints(cx, cy, r * 1.12, r * 0.52, 6, rot)} fill="currentColor" opacity={op} />;
        if (kind === 12) {
          const arm = r * 0.42;
          const d = `M${-arm} ${-r}h${arm * 2}v${r - arm}h${r - arm}v${arm * 2}h${-(r - arm)}v${r - arm}h${-arm * 2}v${-(r - arm)}h${-(r - arm)}v${-arm * 2}h${r - arm}z`;
          return <path key={idx} d={d} transform={`translate(${cx} ${cy}) rotate(${rot})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 13) {
          const w = r * 2.1;
          const hh = r * 0.9;
          return <rect key={idx} x={-w / 2} y={-hh / 2} width={w} height={hh} rx={hh / 2} transform={`translate(${cx} ${cy}) rotate(${rot})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 14) {
          const sc = r / 24;
          return <path key={idx} d="M12 -20A22 22 0 1 0 12 20A16 16 0 1 1 12 -20Z" transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${sc.toFixed(2)})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 15) {
          const sc = r / 20;
          return <path key={idx} d="M0 16C-18 4 -22 -10 -12 -16C-5 -20 0 -13 0 -9C0 -13 5 -20 12 -16C22 -10 18 4 0 16Z" transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${sc.toFixed(2)})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 16) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.1, 3, rot)} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinejoin="round" opacity={sop} />;
        if (kind === 17) return <polygon key={idx} points={polyPoints(cx, cy, r * 1.0, 6, rot)} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinejoin="round" opacity={sop} />;
        if (kind === 18) {
          const sz = r * 1.38;
          return <rect key={idx} x={-sz / 2 + cx} y={-sz / 2 + cy} width={sz} height={sz} rx={3} transform={`rotate(${45 + rot} ${cx} ${cy})`} fill="none" stroke="currentColor" strokeWidth={sw} opacity={sop} />;
        }
        if (kind === 19) {
          const sz = r * 1.5;
          return <rect key={idx} x={-sz / 2 + cx} y={-sz / 2 + cy} width={sz} height={sz} rx={r * 0.25} transform={`rotate(${rot} ${cx} ${cy})`} fill="none" stroke="currentColor" strokeWidth={sw} opacity={sop} />;
        }
        if (kind === 20) {
          const sc = r / 22;
          return <path key={idx} d="M-22 8A22 22 0 0 1 22 8Z" transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${sc.toFixed(2)})`} fill="currentColor" opacity={op} />;
        }
        if (kind === 21) {
          const sc = r / 20;
          return <path key={idx} d="M-16 8L0 -10L16 8" fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${sc.toFixed(2)})`} opacity={sop} />;
        }
        if (kind === 22) return <polygon key={idx} points={starPoints(cx, cy, r * 1.12, r * 0.56, 8, rot)} fill="currentColor" opacity={op} />;
        const sc = r / 20;
        return <path key={idx} d="M0 -20L16 -12V2C16 12 7 19 0 22C-7 19 -16 12 -16 2V-12Z" transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${sc.toFixed(2)})`} fill="currentColor" opacity={op} />;
      })}
    </svg>
  );
}
