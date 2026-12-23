import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HeartHandshake,
  Lock,
  Minus,
  Plus,
  Send,
  Users,
} from 'lucide-react';
import {
  InvitationAdapterError,
  type PublicInvitationRecord,
  type SubmitRsvpInput,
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

interface RsvpSectionProps {
  invitation: PublicInvitationRecord;
  onSubmitRsvp: (input: SubmitRsvpInput) => Promise<void>;
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('es-CO', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
}

/**
 * Formulario RSVP con validación estricta de cupos y estado confirmado de solo lectura.
 * Una vez registrada la respuesta, el invitado no puede modificarla ni alterar los cupos asignados.
 */
export function RsvpSection({ invitation, onSubmitRsvp }: RsvpSectionProps) {
  const [choice, setChoice] = useState<'confirmed' | 'declined'>('confirmed');
  const [attendingSeats, setAttendingSeats] = useState<number>(Math.max(1, invitation.maxSeats));
  const [rsvpNote, setRsvpNote] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [reminderConsent, setReminderConsent] = useState(false);
  const [confirmingFinal, setConfirmingFinal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Estado confirmado: certificado de solo lectura (sin edición)
  if (invitation.status === 'confirmed') {
    const respondedLabel = formatDate(invitation.respondedAt);
    return (
      <section aria-label="Confirmación registrada" className="mx-auto w-full max-w-2xl">
        <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
          <div className="relative rounded-xl border border-champagne-deep/45 px-6 py-10 text-center text-ink sm:px-10 sm:py-12">
            <CornerFiligree position="top-left" className="absolute left-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
            <CornerFiligree position="top-right" className="absolute right-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
            <CornerFiligree position="bottom-left" className="absolute bottom-2.5 left-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
            <CornerFiligree position="bottom-right" className="absolute bottom-2.5 right-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#2D6A4F]/30 bg-[#E6F4EC] text-[#2D6A4F]">
              <CheckCircle2 className="h-6 w-6" />
            </div>

            <p className="mt-4 font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-[#7A5E2B] sm:text-xs">
              Asistencia confirmada
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-plum sm:text-4xl">
              ¡Qué inmensa dicha contar con vosotros!
            </h2>
            <p className="mt-1 font-display text-base italic text-ink-muted sm:text-lg">
              {invitation.displayName}
            </p>

            <GildedDivider tone="ink" className="my-6" />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/80 px-5 py-4">
                <p className="font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
                  Cupos confirmados
                </p>
                <p className="mt-1 font-display text-2xl font-semibold text-plum">
                  {invitation.attendingSeats} de {invitation.maxSeats}
                </p>
              </div>
              <div className="rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/80 px-5 py-4">
                <p className="font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
                  Estado del registro
                </p>
                <p className="mt-1 inline-flex items-center gap-1.5 font-display text-xl font-semibold text-ink">
                  <Lock className="h-4 w-4 text-champagne-deep" />
                  <span>Definitivo</span>
                </p>
              </div>
            </div>

            <p className="mt-6 inline-flex items-center gap-1.5 font-sans text-[11px] text-ink-muted">
              <Lock className="h-3 w-3" />
              {respondedLabel
                ? `Respuesta registrada el ${respondedLabel}. No es posible modificarla ni alterar los cupos asignados.`
                : 'Respuesta registrada de forma definitiva. No es posible modificarla ni alterar los cupos asignados.'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const validateAndPrepare = (): SubmitRsvpInput | null => {
    setError(null);
    if (choice === 'confirmed') {
      if (!Number.isInteger(attendingSeats) || attendingSeats < 1 || attendingSeats > invitation.maxSeats) {
        setError(`El número de asistentes debe estar entre 1 y ${invitation.maxSeats} cupos asignados.`);
        return null;
      }
    }
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    if (reminderConsent && !trimmedEmail && !trimmedPhone) {
      setError('Para autorizar recordatorios debéis indicar al menos un correo electrónico o teléfono.');
      return null;
    }
    return {
      token: invitation.token,
      status: choice,
      attendingSeats: choice === 'confirmed' ? attendingSeats : 0,
      rsvpNote: rsvpNote.trim() || undefined,
      email: trimmedEmail || undefined,
      phone: trimmedPhone || undefined,
      reminderConsent,
    };
  };

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = validateAndPrepare();
    if (!payload) return;
    setConfirmingFinal(true);
  };

  const handleConfirmFinalSubmit = async () => {
    const payload = validateAndPrepare();
    if (!payload) {
      setConfirmingFinal(false);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmitRsvp(payload);
    } catch (err) {
      setConfirmingFinal(false);
      if (err instanceof InvitationAdapterError) {
        setError(err.message);
      } else {
        setError('No fue posible registrar vuestra respuesta. Inténtelo nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Confirmación de asistencia" className="mx-auto w-full max-w-2xl">
      <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
        <div className="relative rounded-xl border border-champagne-deep/45 px-5 py-9 text-ink sm:px-10 sm:py-12">
          <CornerFiligree position="top-left" className="absolute left-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="top-right" className="absolute right-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-left" className="absolute bottom-2.5 left-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-right" className="absolute bottom-2.5 right-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />

          <div className="text-center">
            <p className="font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-[#7A5E2B] sm:text-xs">
              Confirmación de asistencia
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-plum sm:text-4xl">
              Dad respuesta a esta convocatoria
            </h2>
            <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-champagne-deep/35 bg-[#FBF6EC]/85 px-4 py-1.5 font-sans text-xs font-semibold text-ink">
              <Users className="h-3.5 w-3.5 text-champagne-deep" />
              <span>
                Cupos asignados (no editables):{' '}
                <strong className="text-plum">{invitation.maxSeats}</strong>
              </span>
            </p>
          </div>

          <GildedDivider tone="ink" className="my-6" />

          <form onSubmit={handleRequestSubmit} className="space-y-6" noValidate>
            {/* Selección de respuesta */}
            <fieldset className="space-y-2.5">
              <legend className="font-sans text-[11px] font-bold uppercase tracking-[0.18em] text-[#7A5E2B]">
                ¿Nos acompañaréis en esta celebración?
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setChoice('confirmed');
                    setConfirmingFinal(false);
                    setError(null);
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-4 py-4 text-center transition-all ${
                    choice === 'confirmed'
                      ? 'border-plum bg-plum/10 text-plum shadow-sm ring-1 ring-plum/30'
                      : 'border-champagne-deep/35 bg-[#FBF6EC]/65 text-ink-muted hover:border-champagne-deep/70'
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="font-display text-lg font-semibold">
                    Asistiremos con dicha
                  </span>
                  <span className="font-sans text-[11px]">Confirmar cupos</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setChoice('declined');
                    setConfirmingFinal(false);
                    setError(null);
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-4 py-4 text-center transition-all ${
                    choice === 'declined'
                      ? 'border-[#7B2848] bg-[#7B2848]/10 text-[#7B2848] shadow-sm ring-1 ring-[#7B2848]/25'
                      : 'border-champagne-deep/35 bg-[#FBF6EC]/65 text-ink-muted hover:border-champagne-deep/70'
                  }`}
                >
                  <HeartHandshake className="h-5 w-5" />
                  <span className="font-display text-lg font-semibold">
                    No podremos asistir
                  </span>
                  <span className="font-sans text-[11px]">Declinar invitación</span>
                </button>
              </div>
            </fieldset>

            {/* Control estricto de cupos si confirma */}
            {choice === 'confirmed' && (
              <div className="rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/75 p-4 sm:p-5">
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                  <div className="text-center sm:text-left">
                    <label
                      htmlFor="rsvp-seats"
                      className="block font-sans text-[11px] font-bold uppercase tracking-[0.16em] text-[#7A5E2B]"
                    >
                      Número de asistentes
                    </label>
                    <p className="mt-0.5 font-sans text-xs text-ink-muted">
                      Entre 1 y {invitation.maxSeats} cupo{invitation.maxSeats === 1 ? '' : 's'} asignado{invitation.maxSeats === 1 ? '' : 's'}.
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAttendingSeats((n) => Math.max(1, n - 1))}
                      disabled={attendingSeats <= 1}
                      aria-label="Reducir asistentes"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-champagne-deep/50 bg-white/85 text-plum transition-colors hover:bg-champagne/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      id="rsvp-seats"
                      type="number"
                      min={1}
                      max={invitation.maxSeats}
                      step={1}
                      value={attendingSeats}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10);
                        if (Number.isNaN(parsed)) {
                          setAttendingSeats(1);
                          return;
                        }
                        setAttendingSeats(Math.min(invitation.maxSeats, Math.max(1, parsed)));
                      }}
                      className="h-10 w-16 rounded-lg border border-champagne-deep/50 bg-white text-center font-display text-xl font-semibold text-plum focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAttendingSeats((n) => Math.min(invitation.maxSeats, n + 1))
                      }
                      disabled={attendingSeats >= invitation.maxSeats}
                      aria-label="Aumentar asistentes"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-champagne-deep/50 bg-white/85 text-plum transition-colors hover:bg-champagne/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Contacto opcional y consentimiento explícito */}
            <div className="space-y-4 rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/75 p-4 sm:p-5">
              <div>
                <p className="font-sans text-[11px] font-bold uppercase tracking-[0.16em] text-[#7A5E2B]">
                  Contacto opcional para recordatorios
                </p>
                <p className="mt-0.5 font-sans text-xs text-ink-muted">
                  Ambos campos son opcionales. No se enviarán mensajes automáticos ni SMS/WhatsApp.
                </p>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="rsvp-email" className="mb-1 block font-sans text-xs font-semibold text-ink">
                    Correo electrónico
                  </label>
                  <input
                    id="rsvp-email"
                    type="email"
                    autoComplete="email"
                    placeholder="vuestro@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                  />
                </div>
                <div>
                  <label htmlFor="rsvp-phone" className="mb-1 block font-sans text-xs font-semibold text-ink">
                    Teléfono
                  </label>
                  <input
                    id="rsvp-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+57 300 000 0000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-champagne-deep/25 bg-white/60 p-3 font-sans text-xs leading-relaxed text-ink">
                <input
                  type="checkbox"
                  checked={reminderConsent}
                  onChange={(e) => setReminderConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-champagne-deep accent-plum"
                />
                <span>
                  Autorizo expresamente que mi correo electrónico o teléfono se
                  utilice únicamente para recibir recordatorios relacionados con
                  esta celebración.
                </span>
              </label>
            </div>

            {/* Nota opcional */}
            <div>
              <label htmlFor="rsvp-note" className="mb-1 block font-sans text-xs font-semibold text-ink">
                Nota adicional o mensaje breve (opcional)
              </label>
              <textarea
                id="rsvp-note"
                rows={3}
                maxLength={500}
                placeholder="Restricciones alimentarias u observaciones para los anfitriones..."
                value={rsvpNote}
                onChange={(e) => setRsvpNote(e.target.value)}
                className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#7B2848]/35 bg-[#7B2848]/10 px-4 py-3 font-sans text-xs font-medium text-[#7B2848]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!confirmingFinal ? (
              <div className="flex flex-col items-center gap-2.5 pt-1 text-center">
                <button type="submit" className="btn-royal w-full sm:w-auto">
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {choice === 'confirmed'
                      ? `Confirmar asistencia (${attendingSeats} ${attendingSeats === 1 ? 'cupo' : 'cupos'})`
                      : 'Registrar declinación'}
                  </span>
                </button>
                <p className="inline-flex items-center gap-1.5 font-sans text-[11px] text-ink-muted">
                  <Lock className="h-3 w-3" />
                  La respuesta quedará registrada de forma definitiva.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-champagne-deep/60 bg-[#FBF6EC] p-5 text-center shadow-sm">
                <p className="font-display text-xl font-semibold text-plum">
                  {choice === 'confirmed'
                    ? `¿Confirmáis la asistencia de ${attendingSeats} ${attendingSeats === 1 ? 'persona' : 'personas'}?`
                    : '¿Confirmáis que no podréis asistir a la celebración?'}
                </p>
                <p className="mt-1.5 font-sans text-xs leading-relaxed text-ink-muted">
                  {choice === 'confirmed'
                    ? 'Una vez enviada, esta respuesta no podrá modificarse ni se podrán alterar los cupos asignados.'
                    : 'Al declinar, esta respuesta será definitiva y el acceso a las demás secciones quedará cerrado.'}
                </p>
                <div className="mt-4 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmFinalSubmit}
                    className="btn-royal w-full sm:w-auto"
                  >
                    {submitting ? 'Guardando...' : 'Sí, registrar respuesta definitiva'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirmingFinal(false)}
                    className="btn-ghost-parchment w-full sm:w-auto"
                  >
                    Volver a revisar
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
