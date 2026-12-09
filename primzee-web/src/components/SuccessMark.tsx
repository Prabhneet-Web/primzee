/** The moment a payment lands, as in the app: a plum disc like a lens on its glow, its rim settling in, then a white
 * tick drawn across it. Pure CSS; with reduced motion it's simply there. */
export function SuccessMark({ label, size = 112 }: { label: string; size?: number }) {
  return (
    <span className="okmark" role="img" aria-label={label} style={{ width: size, height: size }}>
      <svg viewBox="0 0 112 112" aria-hidden="true">
        <defs>
          <linearGradient id="okmark-disc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#6e4762" />
            <stop offset=".5" stopColor="#5a2d4e" />
            <stop offset="1" stopColor="#3a1f33" />
          </linearGradient>
        </defs>
        <circle className="okmark__rim" cx="56" cy="56" r="55" />
        <circle className="okmark__disc" cx="56" cy="56" r="45" fill="url(#okmark-disc)" />
        <path className="okmark__tick" d="M36 58 L51 72 L78 42" pathLength={1} />
      </svg>
    </span>
  );
}
