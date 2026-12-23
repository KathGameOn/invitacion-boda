import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Feather, Send } from 'lucide-react';
import {
  getRemainingCooldownSeconds,
  SUBMISSION_COOLDOWN_SECONDS,
} from '../../services/invitationAdapter';
import {
  InvitationAdapterError,
  type PublicInvitationRecord,
  type SubmitLetterInput,
} from '../../types/invitation';
import { CornerFiligree } from '../ornaments/CornerFiligree';
import { GildedDivider } from '../ornaments/GildedDivider';

const PARCHMENT_STYLE = {
  backgroundColor: '#EFE4CE',
  backgroundImage:
    'radial-gradient(circle at 18% 12%, rgba(255, 252, 245, 0.72) 0%, transparent 48%), radial-gradient(circle at 86% 88%, rgba(208, 186, 146, 0.36) 0%, transparent 52%), radial-gradient(ellipse at 50% 50%, rgba(248, 241, 226, 0.58) 0%, rgba(226, 209, 178, 0.42) 100%), url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\' viewBox=\'0 0 180 180\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.82\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'180\' height=\'180\' filter=\'url(%23n)\' opacity=\'0.055\'/%3E%3C/svg%3E")',
  boxShadow:
    'inset 0 0 42px rgba(168, 137, 77, 0.2), inset 0 0 0 1px rgba(168, 137, 77, 0.45), 0 28px 70px -18px rgba(10, 14, 34, 0.65)',
} as const;

interface LettersSectionProps {
  invitation: PublicInvitationRecord;
  onSubmitLetter: (input: SubmitLetterInput) => Promise<void>;
}

/**
 * Sección de cartas y dedicatorias para los novios.
 * Permite varios envíos por invitación familiar con intervalo mínimo de 30 s validado en el adaptador/servidor.
 */
export function LettersSection({ invitation, onSubmitLetter }: LettersSectionProps) {
  const [authorName, setAuthorName] = useState(invitation.displayName);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(() =>
    getRemainingCooldownSeconds(invitation.lastLetterSubmittedAt),
  );

  useEffect(() => {
    const sync = () => {
      setCooldown(getRemainingCooldownSeconds(invitation.lastLetterSubmittedAt));
    };
    sync();
    const id = window.setInterval(sync, 1000);
    return () => window.clearInterval(id);
  }, [invitation.lastLetterSubmittedAt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (cooldown > 0) {
      setError(`Por favor esperad ${cooldown} segundos antes de enviar otra carta.`);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitLetter({
        token: invitation.token,
        website,
        authorName,
        title: title.trim() || undefined,
        message,
      });
      setTitle('');
      setMessage('');
      setSuccess('Vuestra carta ha quedado guardada con todo nuestro aprecio.');
    } catch (err) {
      if (err instanceof InvitationAdapterError) {
        setError(err.message);
        if (err.retryAfterSeconds) setCooldown(err.retryAfterSeconds);
      } else {
        setError('No fue posible enviar la dedicatoria. Inténtelo de nuevo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Cartas y dedicatorias" className="mx-auto w-full max-w-2xl space-y-6">
      <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
        <div className="relative rounded-xl border border-champagne-deep/45 px-5 py-9 text-ink sm:px-10 sm:py-12">
          <CornerFiligree position="top-left" className="absolute left-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="top-right" className="absolute right-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-left" className="absolute bottom-2.5 left-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-right" className="absolute bottom-2.5 right-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />

          <div className="text-center">
            <Feather className="mx-auto h-6 w-6 text-champagne-deep" />
            <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-[#7A5E2B] sm:text-xs">
              Libro de buenos deseos
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-plum sm:text-4xl">
              Cartas y dedicatorias
            </h2>
            <p className="mx-auto mt-2 max-w-md font-ceremonial text-[15.5px] leading-relaxed text-ink-muted">
              Podéis escribir varias cartas o palabras para Kathalina &amp; Andrés desde esta invitación familiar.
            </p>
          </div>

          <GildedDivider tone="ink" className="my-6" />

          <p className="mb-5 rounded-xl border border-champagne-deep/30 bg-[#FBF6EC]/70 px-4 py-3 text-center font-ceremonial text-sm italic text-ink-muted">
            Las cartas son privadas y solo estarán disponibles para los novios.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="hidden" aria-hidden="true">
              <label htmlFor="letter-website">Sitio web</label>
              <input
                id="letter-website"
                name="website"
                type="text"
                autoComplete="off"
                tabIndex={-1}
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="letter-author" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Firmado por
                </label>
                <input
                  id="letter-author"
                  type="text"
                  required
                  maxLength={80}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>

              <div>
                <label htmlFor="letter-title" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Título (opcional)
                </label>
                <input
                  id="letter-title"
                  type="text"
                  maxLength={100}
                  placeholder="Un brindis por ustedes..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="letter-message" className="mb-1 block font-sans text-xs font-semibold text-ink">
                Vuestra carta o dedicatoria
              </label>
              <textarea
                id="letter-message"
                required
                rows={4}
                maxLength={1500}
                placeholder="Escribid aquí vuestros deseos, consejos o recuerdos..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-ceremonial text-base leading-relaxed text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
              />
              <p className="mt-1 flex items-center justify-between font-sans text-[11px] text-ink-muted">
                <span>Intervalo mínimo entre envíos: {SUBMISSION_COOLDOWN_SECONDS} s</span>
                <span>{message.length}/1500</span>
              </p>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#7B2848]/35 bg-[#7B2848]/10 px-4 py-3 font-sans text-xs font-medium text-[#7B2848]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div role="status" className="flex items-start gap-2 rounded-xl border border-[#2D6A4F]/30 bg-[#E6F4EC] px-4 py-3 font-sans text-xs font-medium text-[#2D6A4F]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="submit"
                disabled={submitting || cooldown > 0}
                className="btn-royal w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              >
                {cooldown > 0 ? (
                  <>
                    <Clock className="h-3.5 w-3.5" />
                    <span>Disponible en {cooldown} s</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>{submitting ? 'Enviando carta...' : 'Enviar carta a los novios'}</span>
                  </>
                )}
              </button>
            </div>
          </form>

        </div>
      </div>
    </section>
  );
}
