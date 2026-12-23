import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, MapPin, Mail, RotateCcw, Sparkles } from 'lucide-react';
import { EVENT_CONFIG } from '../../data/eventConfig';
import { BotanicalSprig } from '../ornaments/BotanicalSprig';
import { CornerFiligree } from '../ornaments/CornerFiligree';
import { GildedDivider } from '../ornaments/GildedDivider';

interface InvitationLetterProps {
  /** Nombre opcional del invitado o familia (se completará en Fase 3). */
  guestDisplayName?: string;
  /** Cupos autorizados opcionales (se completará en Fase 3). */
  maxSeats?: number;
  /** Acción principal del botón RSVP (Fase 3). Si no se pasa, queda en modo vista previa. */
  onProceedToRsvp?: () => void;
  /** Acción opcional para volver a guardar la carta en el sobre. */
  onRefold?: () => void;
  /** Aviso discreto cuando se muestra en vista previa sin backend aún. */
  previewMode?: boolean;
}

/**
 * Carta ceremonial en papel marfil rosado con tipografía de época,
 * filigranas victorianas y código de vestimenta visible.
 */
export function InvitationLetter({
  guestDisplayName,
  maxSeats,
  onProceedToRsvp,
  onRefold,
  previewMode = false,
}: InvitationLetterProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.article
      initial={shouldReduceMotion ? false : { opacity: 0, y: 28, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
      className="relative mx-auto w-full max-w-2xl px-3 py-4 sm:px-6 sm:py-8"
      aria-label="Carta oficial de invitación"
    >
      {/* Pliego de pergamino */}
      <div className="paper-parchment relative rounded-2xl p-2 sm:p-3">
        {/* Marco ornamental interior */}
        <div className="parchment-scroll relative max-h-[84svh] overflow-y-auto rounded-xl border border-champagne-deep/45 px-6 py-12 text-center text-ink sm:max-h-none sm:overflow-visible sm:px-12 sm:py-14">
          {/* Filigranas de las cuatro esquinas */}
          <CornerFiligree
            position="top-left"
            className="absolute left-2 top-2 h-11 w-11 text-champagne-deep/80 sm:left-3 sm:top-3 sm:h-16 sm:w-16"
          />
          <CornerFiligree
            position="top-right"
            className="absolute right-2 top-2 h-11 w-11 text-champagne-deep/80 sm:right-3 sm:top-3 sm:h-16 sm:w-16"
          />
          <CornerFiligree
            position="bottom-left"
            className="absolute bottom-2 left-2 h-11 w-11 text-champagne-deep/80 sm:bottom-3 sm:left-3 sm:h-16 sm:w-16"
          />
          <CornerFiligree
            position="bottom-right"
            className="absolute bottom-2 right-2 h-11 w-11 text-champagne-deep/80 sm:bottom-3 sm:right-3 sm:h-16 sm:w-16"
          />

          {/* Adorno botánico superior */}
          <div className="flex justify-center">
            <BotanicalSprig
              className="h-11 w-40 opacity-90 sm:h-14 sm:w-52"
              variant="parchment"
            />
          </div>

          {/* Encabezado de proclama */}
          <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-lavender sm:text-[11px]">
            {EVENT_CONFIG.eventType}
          </p>

          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight text-plum sm:text-4xl">
            {EVENT_CONFIG.letter.decree}
          </h1>

          {/* Identificación personalizada (cuando exista en Fase 3) */}
          {guestDisplayName && (
            <div className="mx-auto mt-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-lavender/30 bg-white/55 px-4 py-1.5 font-sans text-xs text-ink-muted">
              <Mail className="h-3.5 w-3.5 text-lavender" />
              <span>
                Dirigida a <strong className="font-semibold text-plum">{guestDisplayName}</strong>
              </span>
              {typeof maxSeats === 'number' && (
                <span className="text-lavender">
                  · {maxSeats} {maxSeats === 1 ? 'cupo autorizado' : 'cupos autorizados'}
                </span>
              )}
            </div>
          )}

          <GildedDivider tone="ink" className="my-6" />

          {/* Saludo y cuerpo oficial de la carta */}
          <div className="mx-auto max-w-lg space-y-4 font-ceremonial text-[16.5px] leading-[1.72] text-ink sm:text-[18px] sm:leading-[1.78]">
            <p className="italic text-ink-muted">
              {EVENT_CONFIG.letter.salutation}
            </p>
            {EVENT_CONFIG.letter.paragraphs.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))}
          </div>

          <GildedDivider tone="ink" className="my-7" />

          {/* Bloque solemne de novios, fecha y lugar */}
          <div className="mx-auto max-w-lg space-y-3 py-1">
            <p className="font-script text-4xl leading-snug text-plum sm:text-5xl">
              {EVENT_CONFIG.couple.shortNames}
            </p>
            <p className="font-display text-lg font-semibold tracking-wide text-ink sm:text-xl">
              {EVENT_CONFIG.couple.bride}
              <span className="mx-2 font-ceremonial italic text-lavender">y</span>
              {EVENT_CONFIG.couple.groom}
            </p>

            <div className="mt-4 flex flex-col items-center justify-center gap-2.5 pt-2 sm:flex-row sm:gap-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-champagne-deep/35 bg-white/55 px-4 py-1.5 font-display text-base font-semibold text-plum sm:text-lg">
                <CalendarDays className="h-4 w-4 text-champagne-deep" />
                <span>{EVENT_CONFIG.date.display}</span>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-champagne-deep/35 bg-white/55 px-4 py-1.5 font-display text-base font-semibold text-plum sm:text-lg">
                <MapPin className="h-4 w-4 text-champagne-deep" />
                <span>{EVENT_CONFIG.venue.displayShort}</span>
              </div>
            </div>
          </div>

          <GildedDivider tone="ink" className="my-7" />

          {/* Párrafos de cierre */}
          <div className="mx-auto max-w-lg space-y-3.5 font-ceremonial text-[16px] leading-[1.7] text-ink sm:text-[17.5px]">
            {EVENT_CONFIG.letter.closingLines.map((line, idx) => (
              <p key={idx} className={idx === 1 ? 'font-normal italic text-plum' : ''}>
                {line}
              </p>
            ))}
          </div>

          <p className="mt-6 font-script text-2xl leading-relaxed text-lavender sm:text-3xl">
            {EVENT_CONFIG.letter.signature}
          </p>

          {/* Recuadro visible de Código de Vestimenta dentro de la invitación */}
          <div className="mx-auto mt-8 max-w-lg rounded-xl border border-lavender/35 bg-white/60 px-4 py-5 shadow-sm sm:px-6">
            <div className="flex items-center justify-center gap-2">
              <Sparkles className="h-4 w-4 text-lavender" />
              <h2 className="font-display text-xl font-bold uppercase tracking-[0.12em] text-plum sm:text-2xl">
                {EVENT_CONFIG.dressCode.title}
              </h2>
              <Sparkles className="h-4 w-4 text-lavender" />
            </div>

            <p className="mt-1 font-display text-lg font-semibold text-lavender">
              {EVENT_CONFIG.dressCode.headline}
            </p>
            <p className="mt-2 font-sans text-xs leading-relaxed text-ink-muted sm:text-[13px]">
              {EVENT_CONFIG.dressCode.clarification}
            </p>

            {/* Muestra de colores sugeridos */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {EVENT_CONFIG.dressCode.suggestedColors.map((swatch) => (
                <span
                  key={swatch.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/85 px-2.5 py-1 font-sans text-[11px] font-medium text-ink"
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border border-black/10 shadow-inner"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  {swatch.name}
                </span>
              ))}
            </div>

            {/* Colores prohibidos */}
            <p className="mt-3.5 font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7B2848]">
              Prohibidos: {EVENT_CONFIG.dressCode.forbiddenColors.join(' · ')}
            </p>
          </div>

          {/* Botones de acción al pie de la carta */}
          <div className="mt-8 flex flex-col items-center gap-3">
            {onProceedToRsvp ? (
              <button
                type="button"
                onClick={onProceedToRsvp}
                className="btn-royal w-full sm:w-auto"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Dar respuesta a esta honorable convocatoria</span>
              </button>
            ) : (
              previewMode && (
                <div className="w-full max-w-md rounded-xl border border-dashed border-lavender/45 bg-lavender/10 px-4 py-3 font-sans text-xs leading-relaxed text-ink-muted">
                  <strong className="font-semibold text-plum">Vista previa de la Fase 2:</strong>{' '}
                  el formulario de confirmación de asistencia (RSVP), cupos, música, cartas y
                  playlist se activarán en la Fase 3.
                </div>
              )
            )}

            {onRefold && (
              <button
                type="button"
                onClick={onRefold}
                className="btn-ghost-parchment mt-1"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Guardar de nuevo en el sobre</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  );
}
