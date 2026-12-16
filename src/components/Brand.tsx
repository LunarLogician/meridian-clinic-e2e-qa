/** The Meridian pebble mark: a hand-shaped stone with a plus. */
export function BrandMark({size = 30, inverted = false}: {size?: number; inverted?: boolean}) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path
        d="M16 3c6 2 12 6 12 13s-5 12-12 13C9 28 4 23 4 16S9 4 16 3z"
        fill={inverted ? '#FBF7F1' : '#7A4E2D'}
      />
      <path
        d="M16 10v12M10 16h12"
        stroke={inverted ? '#7A4E2D' : '#F2EBE1'}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A wobbly hand-drawn underline, used under the active menu item and headings. */
export function Squiggle({className = ''}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 104 8"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
    >
      <path
        d="M2 5c18-4 40-3 58-1s30 1 42-2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Soft background pebbles behind a page. Purely decorative. */
export function BackgroundBlobs() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="blob-1 absolute -right-32 -top-36 h-[26rem] w-[28rem] bg-[#E6D5C0] opacity-70" />
      <div className="blob-2 absolute -left-28 -bottom-40 h-[22rem] w-[24rem] bg-[#EADFD0]" />
    </div>
  );
}

/** Initials inside a pebble, for people and doctors. */
const PEBBLE_TONES = ['bg-[#C99B6D]', 'bg-[#A3856A]', 'bg-[#8C6A4F]', 'bg-[#B5763F]', 'bg-[#9C7B5E]'];
const PEBBLE_SHAPES = ['blob-3', 'blob-4', 'blob-1', 'blob-2'];

export function initialsOf(name: string): string {
  const cleaned = name.replace(/^dr\.?\s+/i, '').replace(/,.*$/, '');
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function Pebble({
  name,
  size = 'md',
  muted = false,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  muted?: boolean;
}) {
  const h = hash(name);
  const tone = muted ? 'bg-[#CDBBA8] text-[#5C4A3A]' : `${PEBBLE_TONES[h % PEBBLE_TONES.length]} text-[#FFFDF9]`;
  const shape = PEBBLE_SHAPES[h % PEBBLE_SHAPES.length];
  const dims =
    size === 'sm' ? 'h-9 w-9 text-xs' : size === 'lg' ? 'h-16 w-16 text-xl' : 'h-14 w-14 text-lg';
  return (
    <span
      aria-hidden="true"
      className={`${shape} ${tone} ${dims} flex shrink-0 items-center justify-center font-serif`}
    >
      {initialsOf(name)}
    </span>
  );
}
