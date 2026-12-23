interface CornerFiligreeProps {
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  className?: string;
  color?: string;
}

const TRANSFORMS: Record<CornerFiligreeProps['position'], string> = {
  'top-left': '',
  'top-right': 'scale-x-[-1]',
  'bottom-left': 'scale-y-[-1]',
  'bottom-right': 'scale-x-[-1] scale-y-[-1]',
};

/**
 * Ornamento de esquina estilo filigrana victoriana para marcos de carta y portada.
 */
export function CornerFiligree({
  position,
  className = 'w-12 h-12 sm:w-16 sm:h-16',
  color = 'currentColor',
}: CornerFiligreeProps) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${TRANSFORMS[position]} ${className}`}
    >
      {/* Líneas guía dobles */}
      <path
        d="M6 74V16C6 10.477 10.477 6 16 6H74"
        stroke={color}
        strokeWidth="1.25"
        strokeOpacity="0.85"
      />
      <path
        d="M11 64V19C11 14.582 14.582 11 19 11H64"
        stroke={color}
        strokeWidth="0.7"
        strokeOpacity="0.55"
      />
      {/* Volutas florales */}
      <path
        d="M11 32C18 32 23 27 23 20C23 16 20 14 17 15C15 16 14 19 16 21C18 23 21 22 22 19"
        stroke={color}
        strokeWidth="1.05"
        strokeLinecap="round"
        strokeOpacity="0.9"
      />
      <path
        d="M32 11C32 18 27 23 20 23"
        stroke={color}
        strokeWidth="1.05"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      {/* Hojas pequeñas */}
      <path
        d="M11 46C17 44 21 40 22 34C17 36 13 40 11 46Z"
        fill={color}
        fillOpacity="0.22"
        stroke={color}
        strokeWidth="0.8"
        strokeOpacity="0.75"
      />
      <path
        d="M46 11C44 17 40 21 34 22C36 17 40 13 46 11Z"
        fill={color}
        fillOpacity="0.22"
        stroke={color}
        strokeWidth="0.8"
        strokeOpacity="0.75"
      />
      {/* Flor de cuatro pétalos en el vértice */}
      <circle cx="14.5" cy="14.5" r="2.2" fill={color} fillOpacity="0.9" />
      <circle cx="14.5" cy="14.5" r="4.5" stroke={color} strokeWidth="0.7" strokeOpacity="0.5" />
      <circle cx="66" cy="11" r="1.4" fill={color} fillOpacity="0.75" />
      <circle cx="11" cy="66" r="1.4" fill={color} fillOpacity="0.75" />
    </svg>
  );
}
