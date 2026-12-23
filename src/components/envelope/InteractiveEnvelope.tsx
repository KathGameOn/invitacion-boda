import { useEffect, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { EVENT_CONFIG } from '../../data/eventConfig';
import { BotanicalSprig } from '../ornaments/BotanicalSprig';
import { WaxSeal } from '../ornaments/WaxSeal';

interface InteractiveEnvelopeProps {
  /** Nombre opcional del destinatario (se inyectará desde Supabase en Fase 3). */
  recipientLabel?: string;
  /** Disparado inmediatamente al interactuar con el sobre (útil para iniciar música en Fase 3). */
  onOpenStart?: () => void;
  /** Disparado cuando culmina la animación y debe mostrarse la carta desplegada. */
  onOpenComplete: () => void;
}

/**
 * Sobre digital ornamentado de papel antiguo beige envejecido,
 * con sello de lacre dorado y apertura animada que revela la misiva.
 */
export function InteractiveEnvelope({
  recipientLabel,
  onOpenStart,
  onOpenComplete,
}: InteractiveEnvelopeProps) {
  const [stage, setStage] = useState<'sealed' | 'opening' | 'revealed'>('sealed');
  const shouldReduceMotion = useReducedMotion();
  const flapRotateX = useMotionValue(0);
  const flapZIndex = useTransform(flapRotateX, (angle) => (angle >= 90 ? 5 : 30));

  useEffect(() => {
    const controls = animate(flapRotateX, stage === 'sealed' ? 0 : 180, {
      duration: stage === 'sealed' ? 0 : shouldReduceMotion ? 0.15 : 0.72,
      ease: [0.4, 0, 0.2, 1],
    });
    return () => controls.stop();
  }, [stage, shouldReduceMotion, flapRotateX]);

  useEffect(() => {
    if (stage !== 'opening') return;
    const delayMs = shouldReduceMotion ? 220 : 1250;
    const timer = window.setTimeout(() => {
      setStage('revealed');
      onOpenComplete();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [stage, shouldReduceMotion, onOpenComplete]);

  const handleOpen = () => {
    if (stage !== 'sealed') return;
    onOpenStart?.();
    setStage('opening');
  };

  const isOpening = stage !== 'sealed';

  return (
    <div className="flex w-full flex-col items-center px-4 py-6 sm:py-10">
      {/* Encabezado sutil sobre el sobre */}
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: -12 }}
        animate={{ opacity: isOpening ? 0 : 1, y: isOpening ? -10 : 0 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        className="mb-8 flex flex-col items-center text-center sm:mb-10"
      >
        <BotanicalSprig className="mb-2 h-9 w-36 opacity-90 sm:h-11 sm:w-44" variant="gold" />
        <p className="font-sans text-[10px] font-semibold uppercase tracking-[0.28em] text-champagne/90 sm:text-xs">
          Despacho personal y reservado
        </p>
        {recipientLabel ? (
          <p className="mt-2 font-ceremonial text-lg italic text-ivory sm:text-xl">
            Para {recipientLabel}
          </p>
        ) : (
          <p className="mt-2 font-display text-lg italic tracking-wide text-lilac/90 sm:text-xl">
            {EVENT_CONFIG.couple.shortNames}
          </p>
        )}
      </motion.div>

      {/* Escena 3D del sobre */}
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: 18 }}
        animate={{
          opacity: stage === 'revealed' ? 0 : 1,
          scale: stage === 'opening' ? 1.02 : 1,
          y: stage === 'opening' ? 14 : 0,
        }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className={`relative w-full max-w-[460px] ${
          stage === 'sealed' ? 'animate-float-gentle' : ''
        }`}
        style={{ perspective: '1300px' }}
      >
        {/* Resplandor trasero */}
        <div
          aria-hidden="true"
          className="absolute -inset-5 -z-10 rounded-[2rem] bg-gradient-to-br from-[#2d4a96]/25 via-lavender/25 to-champagne/20 blur-2xl transition-opacity duration-700"
          style={{ opacity: isOpening ? 0.95 : 0.65 }}
        />

        {/* Botón completo accesible del sobre */}
        <button
          type="button"
          onClick={handleOpen}
          disabled={isOpening}
          aria-label="Romper el lacre y abrir la invitación"
          style={{ perspective: '1300px' }}
          className="group relative block aspect-[16/11] w-full cursor-pointer rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-offset-4 focus-visible:ring-offset-night disabled:cursor-default"
        >
          {/* Cuerpo base del sobre (sin overflow-hidden arriba para que la carta salga limpiamente) */}
          <div className="envelope-velvet absolute inset-0 rounded-xl border border-champagne-deep/65 shadow-envelope">
            {/* Forro interior decorado en tono marfil y crema envejecido (recortado al rectángulo del sobre) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              <div
                className="absolute inset-x-3 top-2 h-1/2 rounded-t-md opacity-95"
                style={{
                  background:
                    'linear-gradient(180deg, #F4EAF5 0%, #EDE2CF 52%, #D4BF98 100%)',
                }}
              />
            </div>

            {/* Tarjeta / carta que emerge por encima del sobre al abrirse */}
            <motion.div
              aria-hidden="true"
              animate={
                isOpening
                  ? { y: shouldReduceMotion ? '-14%' : '-38%', opacity: 1 }
                  : { y: '4%', opacity: 0 }
              }
              transition={{
                duration: 0.82,
                delay: shouldReduceMotion ? 0 : 0.36,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="paper-parchment absolute inset-x-[7%] bottom-[12%] top-[10%] z-10 flex flex-col items-center justify-start rounded-lg border border-champagne/70 px-4 pt-5 text-center shadow-parchment sm:pt-7"
            >
              <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.24em] text-ink-muted sm:text-[10px]">
                {EVENT_CONFIG.letter.decree}
              </span>
              <span className="mt-1.5 font-script text-2xl text-plum sm:text-3xl">
                {EVENT_CONFIG.couple.shortNames}
              </span>
              <span className="mt-2 h-px w-20 bg-champagne-deep/55" />
              <span className="mt-2 font-ceremonial text-[11px] italic text-ink-muted sm:text-xs">
                {EVENT_CONFIG.date.display}
              </span>
            </motion.div>

            {/* Pliegues frontales (bolsillo que cubre la parte inferior de la carta) */}
            <svg
              viewBox="0 0 400 275"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-hidden rounded-xl"
            >
              <defs>
                <linearGradient id="leftFlapGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#EADBC0" />
                  <stop offset="100%" stopColor="#D6C19B" />
                </linearGradient>
                <linearGradient id="rightFlapGrad" x1="1" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#EFE2CB" />
                  <stop offset="100%" stopColor="#DAC6A1" />
                </linearGradient>
                <linearGradient id="bottomFlapGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F1E5CE" />
                  <stop offset="48%" stopColor="#E6D5B7" />
                  <stop offset="100%" stopColor="#D3BC94" />
                </linearGradient>
                <radialGradient id="agedPocketEdge" cx="50%" cy="46%" r="65%">
                  <stop offset="68%" stopColor="#A8894D" stopOpacity="0" />
                  <stop offset="100%" stopColor="#8A6B37" stopOpacity="0.18" />
                </radialGradient>
                <clipPath id="pocketSilhouetteClip">
                  <polygon points="0,0 191.8,134.1 200,128 208.2,134.1 400,0 400,275 0,275" />
                </clipPath>
              </defs>
              {/* Solapa lateral izquierda */}
              <polygon
                points="0,0 206,144 0,275"
                fill="url(#leftFlapGrad)"
                stroke="#A8894D"
                strokeOpacity="0.38"
                strokeWidth="1"
              />
              {/* Solapa lateral derecha */}
              <polygon
                points="400,0 194,144 400,275"
                fill="url(#rightFlapGrad)"
                stroke="#A8894D"
                strokeOpacity="0.38"
                strokeWidth="1"
              />
              {/* Solapa inferior */}
              <polygon
                points="0,275 200,128 400,275"
                fill="url(#bottomFlapGrad)"
                stroke="#9C7A3C"
                strokeOpacity="0.52"
                strokeWidth="1.2"
              />
              {/* Sutil sombreado de bordes envejecidos recortado al bolsillo */}
              <rect
                x="0"
                y="0"
                width="400"
                height="275"
                fill="url(#agedPocketEdge)"
                clipPath="url(#pocketSilhouetteClip)"
              />
            </svg>

            {/* Textura fina de papel antiguo recortada solo sobre los pliegues del bolsillo */}
            <div
              aria-hidden="true"
              className="envelope-paper-grain pointer-events-none absolute inset-0 z-20 rounded-xl"
              style={{
                clipPath:
                  'polygon(0 0, 47.94% 48.75%, 50% 46.55%, 52.06% 48.75%, 100% 0, 100% 100%, 0 100%)',
              }}
            />

            {/* Filete dorado antiguo perimetral interior */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2 z-20 rounded-lg border border-champagne-deep/45 transition-colors duration-300 group-hover:border-[#8E6D35]/70"
              style={{
                clipPath:
                  'polygon(0 0, 47.94% 48.75%, 50% 46.55%, 52.06% 48.75%, 100% 0, 100% 100%, 0 100%)',
              }}
            />
          </div>

          {/* Solapa superior triangular que rota en 3D */}
          <motion.div
            aria-hidden="true"
            style={{
              rotateX: flapRotateX,
              transformOrigin: 'top center',
              transformStyle: 'preserve-3d',
              zIndex: flapZIndex,
            }}
            className="pointer-events-none absolute inset-x-0 top-0 h-[58%]"
          >
            {/* Cara exterior de la solapa */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              className="h-full w-full drop-shadow-[0_10px_18px_rgba(32,20,8,0.28)]"
            >
              <svg
                viewBox="0 0 400 160"
                preserveAspectRatio="none"
                className="h-full w-full"
              >
                <defs>
                  <linearGradient id="topFlapGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F5EDE0" />
                    <stop offset="56%" stopColor="#E8D9BD" />
                    <stop offset="100%" stopColor="#D7C39E" />
                  </linearGradient>
                </defs>
                <polygon
                  points="0,0 400,0 200,154"
                  fill="url(#topFlapGrad)"
                  stroke="#9C7A3C"
                  strokeOpacity="0.65"
                  strokeWidth="1.4"
                />
                {/* Línea interna ornamental en la solapa */}
                <polygon
                  points="18,8 382,8 200,141"
                  fill="none"
                  stroke="#A8894D"
                  strokeOpacity="0.46"
                  strokeWidth="0.95"
                />
              </svg>
              {/* Textura sutil de papel en la solapa recortada al triángulo */}
              <div
                aria-hidden="true"
                className="envelope-paper-grain pointer-events-none absolute inset-0"
                style={{ clipPath: 'polygon(0 0, 100% 0, 50% 96.25%)' }}
              />
            </div>

            {/* Reverso forrado visible cuando la solapa se levanta */}
            <div
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
              className="absolute inset-0 h-full w-full"
            >
              <svg
                viewBox="0 0 400 160"
                preserveAspectRatio="none"
                className="h-full w-full"
              >
                <defs>
                  <linearGradient id="topFlapLinerGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EDE2CF" />
                    <stop offset="55%" stopColor="#F4EAF5" />
                    <stop offset="100%" stopColor="#FBF6FC" />
                  </linearGradient>
                </defs>
                <polygon
                  points="0,0 400,0 200,154"
                  fill="url(#topFlapLinerGrad)"
                  stroke="#B89658"
                  strokeOpacity="0.62"
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          </motion.div>

          {/* Sello de lacre interactivo centrado exactamente en el cuerpo del sobre */}
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
            <motion.div
              animate={
                isOpening
                  ? { scale: 1.24, opacity: 0, rotate: -8 }
                  : { scale: 1, opacity: 1, rotate: 0 }
              }
              transition={{ duration: 0.42, ease: 'easeOut' }}
            >
              <div className="relative flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#8c6423]/25 blur-md transition-transform duration-300 group-hover:scale-125"
                />
                <WaxSeal
                  monogram="K&A"
                  size="md"
                  className="transition-transform duration-300 group-hover:scale-105"
                />
              </div>
            </motion.div>
          </div>
        </button>
      </motion.div>

      {/* Instrucción clara y teatral */}
      <motion.div
        animate={{ opacity: isOpening ? 0 : 1, y: isOpening ? 8 : 0 }}
        transition={{ duration: 0.45 }}
        className="mt-8 flex flex-col items-center gap-3 text-center sm:mt-10"
      >
        <button
          type="button"
          onClick={handleOpen}
          disabled={isOpening}
          className="btn-ghost-dark"
        >
          <Sparkles className="h-3.5 w-3.5 text-champagne" />
          <span>Romper el lacre y abrir la misiva</span>
        </button>
        <p className="max-w-xs font-sans text-xs tracking-wide text-lilac/70">
          Tocad el sello de lacre para desplegar tan distinguida convocatoria.
        </p>
      </motion.div>
    </div>
  );
}
