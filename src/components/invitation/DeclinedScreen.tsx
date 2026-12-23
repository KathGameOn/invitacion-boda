import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, HeartHandshake } from 'lucide-react';
import { EVENT_CONFIG } from '../../data/eventConfig';
import { AmbientBackdrop } from '../ornaments/AmbientBackdrop';
import { GildedDivider } from '../ornaments/GildedDivider';

interface DeclinedScreenProps {
  guestDisplayName: string;
  isSimulated?: boolean;
  onResetMock?: () => void;
}

/**
 * Pantalla final a pantalla completa para invitaciones declinadas.
 * Bloquea el acceso a las demás secciones (evento, cartas, playlist y RSVP).
 */
export function DeclinedScreen({
  guestDisplayName,
  isSimulated = false,
  onResetMock,
}: DeclinedScreenProps) {
  const [imageError, setImageError] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  return (
    <main
      className="relative flex min-h-[100svh] w-full flex-col items-center justify-end overflow-hidden bg-night px-4 py-10 sm:justify-center sm:px-6 sm:py-16"
      aria-label="Respuesta de declinación registrada"
    >
      {/* Fotografía a pantalla completa */}
      {!imageError ? (
        <img
          src={EVENT_CONFIG.media.declinedPhotoPath}
          alt={`Despedida afectuosa de ${EVENT_CONFIG.couple.shortNames}`}
          onError={() => setImageError(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : (
        <AmbientBackdrop />
      )}

      {/* Velo elegante para garantizar legibilidad sobre la fotografía */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/55 to-plum/40"
      />

      {/* Mensaje de despedida (sin enlaces ni acceso a secciones internas) */}
      <motion.section
        initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-champagne/40 bg-night/68 px-7 py-10 text-center shadow-envelope backdrop-blur-md sm:px-10 sm:py-12"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-champagne/45 bg-plum/55 text-champagne">
          <HeartHandshake className="h-5 w-5" />
        </div>

        <p className="mt-4 font-sans text-[10px] font-semibold uppercase tracking-[0.26em] text-champagne">
          Respuesta registrada
        </p>

        <h1 className="mt-3 font-script text-4xl leading-snug text-ivory sm:text-5xl">
          {EVENT_CONFIG.couple.shortNames}
        </h1>

        <p className="mt-1 font-display text-base italic text-lilac sm:text-lg">
          {guestDisplayName}
        </p>

        <GildedDivider tone="gold" className="my-6" />

        <p className="font-ceremonial text-base leading-relaxed text-ivory/92 sm:text-lg">
          Agradecemos profundamente que nos hayáis respondido con tanta
          sinceridad y afecto. Aunque lamentamos no contar con vuestra presencia
          en esta velada, os llevaremos siempre en el corazón.
        </p>

        <p className="mt-4 font-sans text-xs leading-relaxed text-lilac/80">
          Esta respuesta ha quedado registrada de manera definitiva. El acceso a
          los detalles del evento, cartas y lista musical permanece cerrado para
          esta invitación.
        </p>

        {imageError && import.meta.env.DEV && (
          <p className="mt-5 rounded-lg border border-dashed border-champagne/40 bg-plum/45 px-3 py-2 font-sans text-[11px] text-champagne/90">
            Nota de entorno local: colocad la fotografía definitiva en{' '}
            <code className="font-semibold">public/images/declinacion.jpg</code>.
          </p>
        )}

        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link to="/" className="btn-ghost-dark w-full sm:w-auto">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Regresar a la portada</span>
          </Link>

          {isSimulated && onResetMock && (
            <button
              type="button"
              onClick={onResetMock}
              className="rounded-full border border-dashed border-champagne/45 px-4 py-2.5 font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-champagne/90 transition-colors hover:bg-plum/45"
            >
              Restablecer simulación
            </button>
          )}
        </div>
      </motion.section>
    </main>
  );
}
