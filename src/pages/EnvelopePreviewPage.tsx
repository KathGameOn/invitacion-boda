import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { InteractiveEnvelope } from '../components/envelope/InteractiveEnvelope';
import { InvitationLetter } from '../components/envelope/InvitationLetter';
import { AmbientBackdrop } from '../components/ornaments/AmbientBackdrop';

/**
 * Vista previa exclusiva para entorno de desarrollo (Fase 2).
 * Permite probar la animación del sobre y la lectura de la carta en escritorio y móvil
 * antes de conectar rutas personalizadas y Supabase en las Fases 3 y 4.
 */
export function EnvelopePreviewPage() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <main className="relative flex min-h-screen w-full flex-col items-center justify-center py-6 sm:py-10">
      <AmbientBackdrop />

      {/* Insignia discreta de entorno de desarrollo */}
      <div className="mb-2 rounded-full border border-champagne/30 bg-night/70 px-3.5 py-1 font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-champagne/85 backdrop-blur-sm">
        Vista previa · Fase 2
      </div>

      <AnimatePresence mode="wait">
        {!isOpen ? (
          <motion.div
            key="envelope"
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.3 } }}
            className="flex w-full items-center justify-center"
          >
            <InteractiveEnvelope
              recipientLabel="Familia de Ejemplo"
              onOpenComplete={() => setIsOpen(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="letter"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full"
          >
            <InvitationLetter
              guestDisplayName="Familia de Ejemplo"
              maxSeats={3}
              previewMode
              onRefold={() => setIsOpen(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
