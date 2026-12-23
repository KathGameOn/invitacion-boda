interface SparkleDef {
  top: string;
  left: string;
  size: string;
  delay: string;
  duration: string;
}

const SPARKLES: SparkleDef[] = [
  { top: '8%', left: '12%', size: '3px', delay: '0s', duration: '5.5s' },
  { top: '14%', left: '84%', size: '2.5px', delay: '1.2s', duration: '6.2s' },
  { top: '26%', left: '22%', size: '2px', delay: '2.1s', duration: '4.8s' },
  { top: '22%', left: '71%', size: '3px', delay: '0.6s', duration: '7s' },
  { top: '38%', left: '8%', size: '2.5px', delay: '3.1s', duration: '5.9s' },
  { top: '44%', left: '91%', size: '3px', delay: '1.8s', duration: '6.5s' },
  { top: '62%', left: '16%', size: '2px', delay: '0.9s', duration: '5.1s' },
  { top: '68%', left: '82%', size: '2.5px', delay: '2.7s', duration: '6.8s' },
  { top: '81%', left: '29%', size: '3px', delay: '1.4s', duration: '5.4s' },
  { top: '85%', left: '74%', size: '2px', delay: '3.4s', duration: '6.1s' },
  { top: '11%', left: '49%', size: '2px', delay: '2.5s', duration: '7.4s' },
  { top: '76%', left: '54%', size: '2.5px', delay: '0.4s', duration: '6s' },
];

/**
 * Atmósfera nocturna aterciopelada con damasco sutil y destellos champagne.
 */
export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Halos luminosos y equilibrados en la misma paleta de la invitación */}
      <div className="absolute -left-24 -top-24 h-[34rem] w-[46rem] rounded-full bg-[#2f4b96]/28 blur-3xl" />
      <div className="absolute -top-28 left-1/2 h-[30rem] w-[50rem] -translate-x-1/2 rounded-full bg-lavender/24 blur-3xl" />
      <div className="absolute bottom-[-10rem] right-[-6rem] h-[30rem] w-[32rem] rounded-full bg-mauve/20 blur-3xl" />
      <div className="absolute bottom-[-10rem] left-[-6rem] h-[26rem] w-[28rem] rounded-full bg-plum/38 blur-3xl" />

      {/* Patrón de damasco imperial muy sutil */}
      <div className="damask-veil absolute inset-0 opacity-35" />

      {/* Viñeta muy suave en night/plum para evitar bordes casi negros */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 52%, rgba(16, 21, 47, 0.22) 100%)',
        }}
      />

      {/* Destellos dorados discretos */}
      {SPARKLES.map((s, idx) => (
        <span
          key={idx}
          className="animate-twinkle absolute rounded-full bg-champagne-light shadow-[0_0_8px_rgba(237,216,168,0.85)]"
          style={{
            top: s.top,
            left: s.left,
            width: s.size,
            height: s.size,
            animationDelay: s.delay,
            animationDuration: s.duration,
          }}
        />
      ))}
    </div>
  );
}
