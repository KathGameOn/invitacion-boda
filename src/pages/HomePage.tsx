import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Lock, MapPin } from 'lucide-react';
import { EVENT_CONFIG } from '../data/eventConfig';
import { AmbientBackdrop } from '../components/ornaments/AmbientBackdrop';
import { BotanicalSprig } from '../components/ornaments/BotanicalSprig';
import { CornerFiligree } from '../components/ornaments/CornerFiligree';
import { GildedDivider } from '../components/ornaments/GildedDivider';
import { WaxSeal } from '../components/ornaments/WaxSeal';

/**
 * Portada principal (/) — Solo con invitación.
 * No incluye formularios ni expone información privada de ningún invitado.
 */
export function HomePage() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
      <AmbientBackdrop />

      <motion.section
        initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-xl"
      >
        {/* Halo suave detrás de la tarjeta */}
        <div
          aria-hidden="true"
          className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-champagne/15 blur-3xl"
        />

        {/* Pliego de papel antiguo blanco beige envejecido (misma base/textura de la carta) */}
        <div
          className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5"
          style={{
            backgroundColor: '#EFE4CE',
            backgroundImage:
              'radial-gradient(circle at 18% 12%, rgba(255, 252, 245, 0.72) 0%, transparent 48%), radial-gradient(circle at 86% 88%, rgba(208, 186, 146, 0.36) 0%, transparent 52%), radial-gradient(ellipse at 50% 50%, rgba(248, 241, 226, 0.58) 0%, rgba(226, 209, 178, 0.42) 100%), url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\' viewBox=\'0 0 180 180\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.82\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'180\' height=\'180\' filter=\'url(%23n)\' opacity=\'0.055\'/%3E%3C/svg%3E")',
            boxShadow:
              'inset 0 0 42px rgba(168, 137, 77, 0.2), inset 0 0 0 1px rgba(168, 137, 77, 0.45), 0 28px 70px -18px rgba(10, 14, 34, 0.65)',
          }}
        >
          <div className="relative rounded-xl border border-champagne-deep/45 px-6 py-12 text-center text-ink sm:px-12 sm:py-16">
            <CornerFiligree
              position="top-left"
              className="absolute left-2.5 top-2.5 h-11 w-11 text-champagne-deep/80 sm:left-3.5 sm:top-3.5 sm:h-14 sm:w-14"
            />
            <CornerFiligree
              position="top-right"
              className="absolute right-2.5 top-2.5 h-11 w-11 text-champagne-deep/80 sm:right-3.5 sm:top-3.5 sm:h-14 sm:w-14"
            />
            <CornerFiligree
              position="bottom-left"
              className="absolute bottom-2.5 left-2.5 h-11 w-11 text-champagne-deep/80 sm:bottom-3.5 sm:left-3.5 sm:h-14 sm:w-14"
            />
            <CornerFiligree
              position="bottom-right"
              className="absolute bottom-2.5 right-2.5 h-11 w-11 text-champagne-deep/80 sm:bottom-3.5 sm:right-3.5 sm:h-14 sm:w-14"
            />

            {/* Sello superior */}
            <div className="flex justify-center">
              <WaxSeal monogram="K&A" size="md" />
            </div>

            <div className="mt-4 flex justify-center">
              <BotanicalSprig className="h-9 w-40 opacity-90" variant="parchment" />
            </div>

            <p className="mt-3 font-sans text-[10px] font-bold uppercase tracking-[0.28em] text-[#7A5E2B] sm:text-xs">
              {EVENT_CONFIG.eventType}
            </p>

            <h1 className="mt-4 font-script text-5xl leading-tight text-plum sm:text-6xl">
              {EVENT_CONFIG.couple.shortNames}
            </h1>

            <p className="mt-2 font-display text-lg font-semibold tracking-wide text-ink sm:text-xl">
              {EVENT_CONFIG.couple.bride}
              <span className="mx-2 font-ceremonial italic text-champagne-deep">y</span>
              {EVENT_CONFIG.couple.groom}
            </p>

            <GildedDivider tone="ink" className="my-7" />

            <div className="flex flex-col items-center justify-center gap-2.5 font-display text-base font-semibold text-ink sm:flex-row sm:gap-6 sm:text-lg">
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-champagne-deep" />
                <span>{EVENT_CONFIG.date.display}</span>
              </span>
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 text-champagne-deep" />
                <span>{EVENT_CONFIG.venue.displayShort}</span>
              </span>
            </div>

            {/* Aviso solemne de acceso solo por invitación */}
            <div className="mx-auto mt-9 max-w-sm rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/70 px-5 py-5 shadow-sm">
              <div className="mb-2 flex items-center justify-center gap-2 text-[#7A5E2B]">
                <Lock className="h-3.5 w-3.5" />
                <span className="font-sans text-[10px] font-bold uppercase tracking-[0.24em]">
                  Solo con invitación
                </span>
              </div>
              <p className="font-ceremonial text-[15.5px] leading-relaxed text-ink sm:text-base">
                Sabed, pues, que el acceso a esta honorable convocatoria se
                concede exclusivamente mediante el enlace personal enviado por
                los futuros esposos.
              </p>
              <p className="mt-2.5 font-sans text-xs leading-relaxed text-ink-muted">
                Si habéis recibido vuestra misiva, abridla desde el enlace
                privado que os fue remitido.
              </p>
            </div>
          </div>
        </div>
      </motion.section>
    </main>
  );
}
