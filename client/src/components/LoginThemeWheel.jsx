import { useEffect, useRef, useState } from 'react';

const polarToCartesian = (cx, cy, r, angleDeg) => {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
};

const describeSlice = (cx, cy, r, startAngle, endAngle) => {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`,
    'Z',
  ].join(' ');
};

const LoginThemeWheel = ({ templates, activeId, onSelect }) => {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [announcedName, setAnnouncedName] = useState('');
  const timerRef = useRef(null);
  const fadeRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (fadeRef.current) clearTimeout(fadeRef.current);
    };
  }, []);

  const count = templates.length;
  const sliceDeg = 360 / count;

  const spinWheel = () => {
    if (spinning || count < 2) return;

    const currentIdx = templates.findIndex((t) => t.id === activeId);
    let nextIdx = Math.floor(Math.random() * count);
    if (nextIdx === currentIdx) {
      nextIdx = (currentIdx + 1 + Math.floor(Math.random() * (count - 1))) % count;
    }

    const picked = templates[nextIdx];
    const targetCenterAngle = nextIdx * sliceDeg + sliceDeg / 2;
    const jitter = (Math.random() - 0.5) * (sliceDeg * 0.45);
    const desiredMod = (360 - ((targetCenterAngle + jitter) % 360) + 360) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const extraSpins = (3 + Math.floor(Math.random() * 2)) * 360;
    const nextRotation = rotation + extraSpins + deltaMod;

    setSpinning(true);
    setAnnouncedName('');
    setRotation(nextRotation);

    timerRef.current = setTimeout(() => {
      setSpinning(false);
      onSelect(picked.id);
      setAnnouncedName(picked.label);
      fadeRef.current = setTimeout(() => setAnnouncedName(''), 2800);
    }, 2250);
  };

  const activeTemplate = templates.find((t) => t.id === activeId) || templates[0];

  return (
    <div className="fixed top-4 right-4 z-40 flex flex-col items-end gap-2 select-none">
      <div className="flex items-center gap-2.5">
        <span className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/70 shadow-md text-[11px] font-semibold text-slate-800">
          {spinning ? 'Spinning…' : `${activeTemplate?.label} · Spin`}
        </span>

        <button
          type="button"
          onClick={spinWheel}
          disabled={spinning}
          title="Spin to pick a random login template"
          aria-label="Spin wheel to switch login template"
          className="relative w-14 h-14 rounded-full p-0.5 bg-white/90 backdrop-blur-md shadow-[0_10px_28px_-6px_rgba(0,0,0,0.45)] border border-white/80 hover:scale-105 active:scale-95 transition-transform cursor-pointer disabled:cursor-wait"
        >
          {/* Top pointer triangle */}
          <span
            aria-hidden="true"
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[6px] border-r-[6px] border-t-[9px] border-l-transparent border-r-transparent border-t-slate-900 drop-shadow-sm"
          />

          <svg
            viewBox="0 0 100 100"
            className="w-full h-full rounded-full"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? 'transform 2.2s cubic-bezier(0.12, 0.85, 0.18, 1)'
                : 'none',
            }}
          >
            {templates.map((tpl, idx) => {
              const startAngle = idx * sliceDeg;
              const endAngle = startAngle + sliceDeg;
              return (
                <path
                  key={tpl.id}
                  d={describeSlice(50, 50, 48, startAngle, endAngle)}
                  fill={tpl.color}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              );
            })}
            <circle cx="50" cy="50" r="12" fill="#0f172a" stroke="#ffffff" strokeWidth="2" />
            <circle cx="50" cy="50" r="4" fill="#ffffff" />
          </svg>
        </button>
      </div>

      {announcedName && (
        <div className="px-3 py-1 rounded-full bg-slate-900/85 text-white text-[11px] font-semibold shadow-lg backdrop-blur-md border border-white/20 animate-in fade-in duration-150">
          Theme: {announcedName}
        </div>
      )}
    </div>
  );
};

export default LoginThemeWheel;
