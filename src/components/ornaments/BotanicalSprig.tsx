interface BotanicalSprigProps {
  className?: string;
  variant?: 'gold' | 'parchment';
}

/**
 * Ramo botánico romántico de estilo grabado antiguo (flores e hiedra delicada).
 */
export function BotanicalSprig({
  className = 'w-44 h-12',
  variant = 'gold',
}: BotanicalSprigProps) {
  const stroke = variant === 'gold' ? '#D6B77A' : '#8562A8';
  const petal = variant === 'gold' ? '#D8B9E9' : '#B98ACD';
  const accent = variant === 'gold' ? '#EDD8A8' : '#A8894D';

  return (
    <svg
      viewBox="0 0 220 56"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      {/* Tallo izquierdo */}
      <path
        d="M14 34C38 26 68 25 96 31"
        stroke={stroke}
        strokeWidth="1.05"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
      {/* Tallo derecho */}
      <path
        d="M206 34C182 26 152 25 124 31"
        stroke={stroke}
        strokeWidth="1.05"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
      {/* Hojas izquierda */}
      <path
        d="M44 29C42 20 35 16 28 16C31 23 36 28 44 29Z"
        fill={stroke}
        fillOpacity="0.2"
        stroke={stroke}
        strokeWidth="0.9"
      />
      <path
        d="M62 27C65 18 72 13 79 14C75 21 69 26 62 27Z"
        fill={stroke}
        fillOpacity="0.2"
        stroke={stroke}
        strokeWidth="0.9"
      />
      <path
        d="M54 31C48 39 40 42 33 41C38 35 46 31 54 31Z"
        fill={stroke}
        fillOpacity="0.16"
        stroke={stroke}
        strokeWidth="0.85"
      />
      <path
        d="M78 29C75 37 68 42 61 42C65 35 71 30 78 29Z"
        fill={stroke}
        fillOpacity="0.18"
        stroke={stroke}
        strokeWidth="0.85"
      />
      {/* Hojas derecha (espejo) */}
      <path
        d="M176 29C178 20 185 16 192 16C189 23 184 28 176 29Z"
        fill={stroke}
        fillOpacity="0.2"
        stroke={stroke}
        strokeWidth="0.9"
      />
      <path
        d="M158 27C155 18 148 13 141 14C145 21 151 26 158 27Z"
        fill={stroke}
        fillOpacity="0.2"
        stroke={stroke}
        strokeWidth="0.9"
      />
      <path
        d="M166 31C172 39 180 42 187 41C182 35 174 31 166 31Z"
        fill={stroke}
        fillOpacity="0.16"
        stroke={stroke}
        strokeWidth="0.85"
      />
      <path
        d="M142 29C145 37 152 42 159 42C155 35 149 30 142 29Z"
        fill={stroke}
        fillOpacity="0.18"
        stroke={stroke}
        strokeWidth="0.85"
      />
      {/* Capullos laterales */}
      <circle cx="88" cy="24" r="3" fill={petal} fillOpacity="0.55" stroke={stroke} strokeWidth="0.8" />
      <circle cx="132" cy="24" r="3" fill={petal} fillOpacity="0.55" stroke={stroke} strokeWidth="0.8" />
      <circle cx="24" cy="31" r="1.8" fill={accent} fillOpacity="0.7" />
      <circle cx="196" cy="31" r="1.8" fill={accent} fillOpacity="0.7" />
      {/* Flor central */}
      <g transform="translate(110 28)">
        <ellipse cx="0" cy="-9" rx="4.5" ry="7.5" fill={petal} fillOpacity="0.55" stroke={stroke} strokeWidth="0.9" />
        <ellipse cx="0" cy="9" rx="4.5" ry="7.5" fill={petal} fillOpacity="0.5" stroke={stroke} strokeWidth="0.9" />
        <ellipse cx="-9" cy="0" rx="7.5" ry="4.5" fill={petal} fillOpacity="0.55" stroke={stroke} strokeWidth="0.9" />
        <ellipse cx="9" cy="0" rx="7.5" ry="4.5" fill={petal} fillOpacity="0.5" stroke={stroke} strokeWidth="0.9" />
        <ellipse
          cx="-6.5"
          cy="-6.5"
          rx="4"
          ry="6"
          transform="rotate(-45 -6.5 -6.5)"
          fill={petal}
          fillOpacity="0.35"
          stroke={stroke}
          strokeWidth="0.7"
        />
        <ellipse
          cx="6.5"
          cy="-6.5"
          rx="4"
          ry="6"
          transform="rotate(45 6.5 -6.5)"
          fill={petal}
          fillOpacity="0.35"
          stroke={stroke}
          strokeWidth="0.7"
        />
        <ellipse
          cx="-6.5"
          cy="6.5"
          rx="4"
          ry="6"
          transform="rotate(45 -6.5 6.5)"
          fill={petal}
          fillOpacity="0.35"
          stroke={stroke}
          strokeWidth="0.7"
        />
        <ellipse
          cx="6.5"
          cy="6.5"
          rx="4"
          ry="6"
          transform="rotate(-45 6.5 6.5)"
          fill={petal}
          fillOpacity="0.35"
          stroke={stroke}
          strokeWidth="0.7"
        />
        <circle cx="0" cy="0" r="3.6" fill={accent} stroke={stroke} strokeWidth="0.9" />
      </g>
    </svg>
  );
}
