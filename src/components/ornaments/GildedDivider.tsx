interface GildedDividerProps {
  className?: string;
  tone?: 'gold' | 'ink';
}

export function GildedDivider({
  className = 'my-6',
  tone = 'gold',
}: GildedDividerProps) {
  const lineClass =
    tone === 'gold'
      ? 'from-transparent via-champagne/70 to-champagne/90'
      : 'from-transparent via-champagne-deep/55 to-champagne-deep/80';
  const diamondColor = tone === 'gold' ? '#D6B77A' : '#A8894D';

  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center gap-3 ${className}`}
    >
      <span className={`h-px flex-1 max-w-[110px] bg-gradient-to-r ${lineClass}`} />
      <svg viewBox="0 0 36 16" className="h-3.5 w-8 shrink-0" fill="none">
        <path
          d="M18 1.5L23.5 8L18 14.5L12.5 8L18 1.5Z"
          fill={diamondColor}
          fillOpacity="0.28"
          stroke={diamondColor}
          strokeWidth="1"
        />
        <circle cx="18" cy="8" r="2" fill={diamondColor} />
        <circle cx="6.5" cy="8" r="1.4" fill={diamondColor} fillOpacity="0.8" />
        <circle cx="29.5" cy="8" r="1.4" fill={diamondColor} fillOpacity="0.8" />
      </svg>
      <span className={`h-px flex-1 max-w-[110px] bg-gradient-to-l ${lineClass}`} />
    </div>
  );
}
