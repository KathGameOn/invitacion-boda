import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CalendarHeart,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Disc3,
  Feather,
  MailOpen,
  RotateCcw,
} from 'lucide-react';
import {
  AmbientAudioPlayer,
  type AmbientAudioHandle,
} from '../components/audio/AmbientAudioPlayer';
import { InteractiveEnvelope } from '../components/envelope/InteractiveEnvelope';
import { InvitationLetter } from '../components/envelope/InvitationLetter';
import { DeclinedScreen } from '../components/invitation/DeclinedScreen';
import { EventInfoSection } from '../components/invitation/EventInfoSection';
import { LettersSection } from '../components/invitation/LettersSection';
import { PlaylistSection } from '../components/invitation/PlaylistSection';
import { RsvpSection } from '../components/invitation/RsvpSection';
import { AmbientBackdrop } from '../components/ornaments/AmbientBackdrop';
import { GildedDivider } from '../components/ornaments/GildedDivider';
import { invitationRepository } from '../services/invitationRepository';
import type {
  PublicInvitationRecord,
  SubmitLetterInput,
  SubmitRsvpInput,
  SubmitSongInput,
} from '../types/invitation';

type ExperienceTab = 'letter' | 'event' | 'rsvp' | 'letters' | 'playlist';

const TABS: Array<{ id: ExperienceTab; label: string; icon: typeof MailOpen }> = [
  { id: 'letter', label: 'La Carta', icon: MailOpen },
  { id: 'event', label: 'El Evento', icon: CalendarHeart },
  { id: 'rsvp', label: 'Asistencia', icon: ClipboardCheck },
  { id: 'letters', label: 'Cartas', icon: Feather },
  { id: 'playlist', label: 'Playlist', icon: Disc3 },
];

/**
 * Experiencia personalizada de invitación (/invitacion/:token).
 * En Fase 3 utiliza el adaptador local persistido en localStorage.
 */
export function InvitationPage() {
  const { token = '' } = useParams<{ token: string }>();
  const audioRef = useRef<AmbientAudioHandle | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [invitation, setInvitation] = useState<PublicInvitationRecord | null>(null);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ExperienceTab>('letter');

  const loadInvitation = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const record = await invitationRepository.getByToken(token);
      setInvitation(record);
    } catch {
      setInvitation(null);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setEnvelopeOpen(false);
    setActiveTab('letter');
    void loadInvitation();
  }, [loadInvitation]);

  const handleSelectTab = (tab: ExperienceTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitRsvp = async (input: SubmitRsvpInput) => {
    const updated = await invitationRepository.submitRsvp(input);
    setInvitation(updated);
    if (updated.status === 'declined') {
      audioRef.current?.pausePlayback();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmitLetter = async (input: SubmitLetterInput) => {
    const { invitation: updated } = await invitationRepository.submitLetter(input);
    setInvitation(updated);
  };

  const handleSubmitSong = async (input: SubmitSongInput) => {
    const { invitation: updated } = await invitationRepository.submitSong(input);
    setInvitation(updated);
  };

  const handleResetMock = async () => {
    if (!invitationRepository.resetMockData) return;
    await invitationRepository.resetMockData();
    setEnvelopeOpen(false);
    setActiveTab('letter');
    await loadInvitation();
  };

  if (loading) {
    return (
      <main className="relative flex min-h-screen w-full items-center justify-center px-4 py-12">
        <AmbientBackdrop />
        <div className="rounded-2xl border border-champagne/35 bg-night/70 px-8 py-7 text-center backdrop-blur-md">
          <p className="font-sans text-xs font-semibold uppercase tracking-[0.22em] text-champagne">
            Preparando vuestra misiva...
          </p>
        </div>
      </main>
    );
  }

  // Token inválido o servicio temporalmente no disponible.
  if (!invitation) {
    return (
      <main className="relative flex min-h-screen w-full items-center justify-center px-4 py-12">
        <AmbientBackdrop />
        <section className="relative w-full max-w-md rounded-2xl border border-champagne/40 bg-night/78 px-7 py-12 text-center shadow-envelope backdrop-blur-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-champagne/40 bg-plum/60 text-champagne">
            <Compass className="h-5 w-5" />
          </div>
          <h1 className="mt-5 font-display text-3xl font-semibold text-ivory sm:text-4xl">
            {loadError ? 'No fue posible abrir la invitación' : 'Enlace no reconocido'}
          </h1>
          <GildedDivider tone="gold" className="my-5" />
          <p className="font-ceremonial text-base leading-relaxed text-ivory/88 sm:text-lg">
            {loadError
              ? 'El servicio no respondió correctamente. Comprobad vuestra conexión e intentad nuevamente.'
              : 'No hallamos ninguna convocatoria asociada a este enlace. Verificad que hayáis abierto la dirección exacta que os fue remitida.'}
          </p>
          {loadError ? (
            <button type="button" onClick={() => void loadInvitation()} className="btn-royal mt-8">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Intentar nuevamente</span>
            </button>
          ) : (
            <Link to="/" className="btn-ghost-dark mt-8">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Regresar a la portada</span>
            </Link>
          )}
        </section>
      </main>
    );
  }

  // Estado declinado: bloqueo estricto de todas las demás secciones y música
  if (invitation.status === 'declined') {
    return (
      <>
        <AmbientAudioPlayer ref={audioRef} hidden />
        <DeclinedScreen
          guestDisplayName={invitation.displayName}
          isSimulated={invitation.isSimulated}
          onResetMock={invitation.isSimulated ? handleResetMock : undefined}
        />
      </>
    );
  }

  if (invitation.status === 'pending') {
    return (
      <main className="relative flex min-h-screen w-full flex-col items-center px-3 py-6 sm:px-6 sm:py-8">
        <AmbientBackdrop />
        <AmbientAudioPlayer ref={audioRef} />

        {invitation.isSimulated && (
          <div className="relative z-10 mb-3 flex flex-wrap items-center justify-center gap-2 rounded-full border border-champagne/35 bg-night/70 px-3.5 py-1.5 font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-champagne/90 backdrop-blur-sm">
            <span>Simulación local · Datos ficticios</span>
            <button
              type="button"
              onClick={handleResetMock}
              className="inline-flex items-center gap-1 rounded-full border border-champagne/40 bg-plum/50 px-2.5 py-0.5 text-[9.5px] text-ivory transition-colors hover:bg-lavender/40"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Restablecer</span>
            </button>
          </div>
        )}

        <div className="relative z-10 flex w-full flex-1 items-center">
          <RsvpSection
            invitation={invitation}
            onSubmitRsvp={handleSubmitRsvp}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen w-full flex-col items-center px-3 pb-24 pt-6 sm:px-6 sm:pb-28 sm:pt-8">
      <AmbientBackdrop />

      {/* Reproductor persistente (no se desmonta al cambiar entre sobre, carta y secciones) */}
      <AmbientAudioPlayer ref={audioRef} />

      {/* Distintivo discreto únicamente cuando se usan datos simulados locales */}
      {invitation.isSimulated && (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2 rounded-full border border-champagne/35 bg-night/70 px-3.5 py-1.5 font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-champagne/90 backdrop-blur-sm">
          <span>Simulación local · Datos ficticios</span>
          <button
            type="button"
            onClick={handleResetMock}
            className="inline-flex items-center gap-1 rounded-full border border-champagne/40 bg-plum/50 px-2.5 py-0.5 text-[9.5px] text-ivory transition-colors hover:bg-lavender/40"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>Restablecer</span>
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {!envelopeOpen ? (
          <motion.div
            key="envelope-stage"
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.3 } }}
            className="flex w-full flex-1 items-center justify-center"
          >
            <InteractiveEnvelope
              recipientLabel={invitation.displayName}
              onOpenStart={() => audioRef.current?.startPlayback()}
              onOpenComplete={() => setEnvelopeOpen(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="experience-stage"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-3xl"
          >
            {/* Navegación elegante por secciones */}
            <nav
              aria-label="Secciones de la invitación"
              className="sticky top-3 z-40 mx-auto mb-5 flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full border border-champagne/40 bg-night/80 p-1.5 shadow-envelope backdrop-blur-md"
            >
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                const isConfirmedRsvp = id === 'rsvp' && invitation.status === 'confirmed';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectTab(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 font-sans text-[11px] font-semibold uppercase tracking-[0.12em] transition-all sm:px-4 ${
                      active
                        ? 'bg-gradient-to-r from-[#EDD8A8] via-champagne to-[#C4A15F] text-night shadow-sm'
                        : 'text-ivory/85 hover:bg-lavender/25 hover:text-ivory'
                    }`}
                  >
                    {isConfirmedRsvp ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <Icon className="h-3.5 w-3.5" />
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Insignia discreta del estado actual de la invitación */}
            <div className="mb-4 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-champagne/30 bg-night/55 px-3.5 py-1 font-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-ivory/90 backdrop-blur-sm">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    invitation.status === 'confirmed' ? 'bg-emerald-400' : 'bg-champagne'
                  }`}
                />
                {invitation.status === 'confirmed'
                  ? `Confirmada · ${invitation.attendingSeats}/${invitation.maxSeats} cupos`
                  : `Pendiente · ${invitation.maxSeats} ${invitation.maxSeats === 1 ? 'cupo asignado' : 'cupos asignados'}`}
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
              >
                {activeTab === 'letter' && (
                  <InvitationLetter
                    guestDisplayName={invitation.displayName}
                    maxSeats={invitation.maxSeats}
                    onProceedToRsvp={() => handleSelectTab('rsvp')}
                    onRefold={() => setEnvelopeOpen(false)}
                  />
                )}

                {activeTab === 'event' && <EventInfoSection />}

                {activeTab === 'rsvp' && (
                  <RsvpSection
                    invitation={invitation}
                    onSubmitRsvp={handleSubmitRsvp}
                  />
                )}

                {activeTab === 'letters' && (
                  <LettersSection
                    invitation={invitation}
                    onSubmitLetter={handleSubmitLetter}
                  />
                )}

                {activeTab === 'playlist' && (
                  <PlaylistSection
                    invitation={invitation}
                    onSubmitSong={handleSubmitSong}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
