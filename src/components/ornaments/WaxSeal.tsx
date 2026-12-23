interface WaxSealProps {
  monogram?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-16 h-16',
  md: 'w-20 h-20 sm:w-24 sm:h-24',
  lg: 'w-24 h-24 sm:w-28 sm:h-28',
};

/**
 * Sello de lacre dorado metálico con luces y sombras suaves y monograma K & A.
 */
export function WaxSeal({
  monogram = 'K&A',
  size = 'md',
  className = '',
}: WaxSealProps) {
  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-full ${SIZE_MAP[size]} ${className}`}
    >
      <svg
        viewBox="0 0 120 120"
        className="h-full w-full drop-shadow-[0_10px_18px_rgba(38,24,8,0.48)]"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="waxOuter" cx="34%" cy="26%" r="72%">
            <stop offset="0%" stopColor="#FFF1C7" />
            <stop offset="28%" stopColor="#E6C57B" />
            <stop offset="56%" stopColor="#C8A052" />
            <stop offset="82%" stopColor="#936E2D" />
            <stop offset="100%" stopColor="#634618" />
          </radialGradient>
          <radialGradient id="waxInner" cx="62%" cy="66%" r="72%">
            <stop offset="0%" stopColor="#E4C37A" />
            <stop offset="48%" stopColor="#C59E51" />
            <stop offset="82%" stopColor="#9E7731" />
            <stop offset="100%" stopColor="#7C5A21" />
          </radialGradient>
          <linearGradient id="foilRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF4D0" />
            <stop offset="42%" stopColor="#D6B77A" />
            <stop offset="76%" stopColor="#9C7430" />
            <stop offset="100%" stopColor="#6A4B18" />
          </linearGradient>
          <linearGradient id="engravedGold" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#4F340F" />
            <stop offset="100%" stopColor="#724F1B" />
          </linearGradient>
        </defs>

        {/* Borde orgánico de lacre dorado derretido */}
        <path
          d="M60 7 C71 6, 80 12, 90 15 C99 18, 108 26, 110 36 C113 46, 116 56, 112 67 C109 77, 108 88, 100 96 C91 104, 81 110, 70 112 C59 114, 48 115, 38 110 C28 106, 17 101, 13 91 C8 81, 6 70, 8 59 C9 48, 10 36, 17 26 C24 17, 34 14, 44 10 C50 8, 55 7, 60 7 Z"
          fill="url(#waxOuter)"
          stroke="#6A4B18"
          strokeWidth="1.2"
        />

        {/* Sombra sutil del reborde exterior */}
        <path
          d="M94 90 C84 101, 69 109, 51 109 C38 109, 27 103, 20 96"
          stroke="#593E14"
          strokeOpacity="0.35"
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
        />

        {/* Brillo metálico superior izquierdo */}
        <path
          d="M26 34 C36 18, 56 13, 74 17"
          stroke="#FFF8E2"
          strokeOpacity="0.62"
          strokeWidth="3.2"
          strokeLinecap="round"
          fill="none"
        />

        {/* Depresión interior del cuño */}
        <circle
          cx="60"
          cy="60"
          r="40"
          fill="url(#waxInner)"
          stroke="url(#foilRing)"
          strokeWidth="2"
          strokeOpacity="0.95"
        />
        {/* Luz interior inferior derecha para acentuar el bajo relieve */}
        <circle
          cx="60"
          cy="60"
          r="38.2"
          fill="none"
          stroke="#FFF2CC"
          strokeOpacity="0.32"
          strokeWidth="0.9"
        />
        <circle
          cx="60"
          cy="60"
          r="34"
          fill="none"
          stroke="#5E4115"
          strokeWidth="0.9"
          strokeDasharray="2.5 3"
          strokeOpacity="0.6"
        />

        {/* Corona / estrella diminuta */}
        <path
          d="M60 32 L62 36 L66 37 L62 38.5 L60 42 L58 38.5 L54 37 L58 36 Z"
          fill="#FFF2CC"
          fillOpacity="0.55"
        />
        <path
          d="M60 31 L62 35 L66 36 L62 37.5 L60 41 L58 37.5 L54 36 L58 35 Z"
          fill="url(#engravedGold)"
        />

        {/* Brillo sutil del relieve del monograma */}
        <text
          x="60"
          y="67.9"
          textAnchor="middle"
          fill="#FFF2CC"
          fillOpacity="0.58"
          fontFamily="'Cormorant Garamond', Georgia, serif"
          fontWeight="700"
          fontSize="24"
          letterSpacing="1.5"
        >
          {monogram}
        </text>
        {/* Monograma */}
        <text
          x="60"
          y="67"
          textAnchor="middle"
          fill="url(#engravedGold)"
          fontFamily="'Cormorant Garamond', Georgia, serif"
          fontWeight="700"
          fontSize="24"
          letterSpacing="1.5"
        >
          {monogram}
        </text>

        {/* Destello inferior */}
        <circle cx="60" cy="83.6" r="1.6" fill="#FFF2CC" fillOpacity="0.5" />
        <circle cx="60" cy="83" r="1.6" fill="url(#engravedGold)" />
      </svg>
    </div>
  );
}
