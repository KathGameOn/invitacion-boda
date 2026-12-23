import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Disc3,
  ExternalLink,
  Music2,
  Send,
} from 'lucide-react';
import {
  getRemainingCooldownSeconds,
  SUBMISSION_COOLDOWN_SECONDS,
} from '../../services/invitationAdapter';
import {
  InvitationAdapterError,
  type PublicInvitationRecord,
  type SubmitSongInput,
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

interface PlaylistSectionProps {
  invitation: PublicInvitationRecord;
  onSubmitSong: (input: SubmitSongInput) => Promise<void>;
}

/**
 * Playlist colaborativa de la celebración.
 * Permite varias sugerencias por invitación familiar con intervalo mínimo de 30 s validado en el adaptador/servidor.
 */
export function PlaylistSection({ invitation, onSubmitSong }: PlaylistSectionProps) {
  const [submittedBy, setSubmittedBy] = useState(invitation.displayName);
  const [songTitle, setSongTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [dedication, setDedication] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(() =>
    getRemainingCooldownSeconds(invitation.lastSongSubmittedAt),
  );

  useEffect(() => {
    const sync = () => {
      setCooldown(getRemainingCooldownSeconds(invitation.lastSongSubmittedAt));
    };
    sync();
    const id = window.setInterval(sync, 1000);
    return () => window.clearInterval(id);
  }, [invitation.lastSongSubmittedAt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (cooldown > 0) {
      setError(`Por favor esperad ${cooldown} segundos antes de sugerir otra canción.`);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitSong({
        token: invitation.token,
        website,
        submittedBy,
        songTitle,
        artist,
        spotifyUrl: spotifyUrl.trim() || undefined,
        dedication: dedication.trim() || undefined,
      });
      setSongTitle('');
      setArtist('');
      setSpotifyUrl('');
      setDedication('');
      setSuccess('¡Canción añadida a la playlist de la velada!');
    } catch (err) {
      if (err instanceof InvitationAdapterError) {
        setError(err.message);
        if (err.retryAfterSeconds) setCooldown(err.retryAfterSeconds);
      } else {
        setError('No fue posible registrar la canción. Inténtelo nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Playlist colaborativa" className="mx-auto w-full max-w-2xl space-y-6">
      <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
        <div className="relative rounded-xl border border-champagne-deep/45 px-5 py-9 text-ink sm:px-10 sm:py-12">
          <CornerFiligree position="top-left" className="absolute left-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="top-right" className="absolute right-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-left" className="absolute bottom-2.5 left-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-right" className="absolute bottom-2.5 right-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />

          <div className="text-center">
            <Disc3 className="mx-auto h-6 w-6 text-champagne-deep" />
            <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-[#7A5E2B] sm:text-xs">
              Repertorio de la celebración
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold text-plum sm:text-4xl">
              Playlist colaborativa
            </h2>
            <p className="mx-auto mt-2 max-w-md font-ceremonial text-[15.5px] leading-relaxed text-ink-muted">
              Proponed las melodías que no pueden faltar en tan señalada noche. Podéis sugerir varias canciones por familia.
            </p>
          </div>

          <GildedDivider tone="ink" className="my-6" />

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="hidden" aria-hidden="true">
              <label htmlFor="song-website">Sitio web</label>
              <input
                id="song-website"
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
                <label htmlFor="song-title" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Nombre de la canción
                </label>
                <input
                  id="song-title"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Ej. La vida es un carnaval"
                  value={songTitle}
                  onChange={(e) => setSongTitle(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>

              <div>
                <label htmlFor="song-artist" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Artista o intérprete
                </label>
                <input
                  id="song-artist"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Ej. Celia Cruz"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="song-by" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Sugerida por
                </label>
                <input
                  id="song-by"
                  type="text"
                  required
                  maxLength={80}
                  value={submittedBy}
                  onChange={(e) => setSubmittedBy(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>

              <div>
                <label htmlFor="song-spotify" className="mb-1 block font-sans text-xs font-semibold text-ink">
                  Enlace de Spotify (opcional)
                </label>
                <input
                  id="song-spotify"
                  type="url"
                  placeholder="https://open.spotify.com/track/..."
                  value={spotifyUrl}
                  onChange={(e) => setSpotifyUrl(e.target.value)}
                  className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
                />
              </div>
            </div>

            <div>
              <label htmlFor="song-dedication" className="mb-1 block font-sans text-xs font-semibold text-ink">
                Dedicatoria o motivo (opcional)
              </label>
              <textarea
                id="song-dedication"
                rows={2}
                maxLength={300}
                placeholder="¿Por qué esta canción debe sonar esa noche?"
                value={dedication}
                onChange={(e) => setDedication(e.target.value)}
                className="w-full rounded-lg border border-champagne-deep/40 bg-white/90 px-3.5 py-2.5 font-sans text-sm text-ink placeholder:text-ink-muted/50 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20"
              />
              <p className="mt-1 flex items-center justify-between font-sans text-[11px] text-ink-muted">
                <span>Intervalo mínimo entre envíos: {SUBMISSION_COOLDOWN_SECONDS} s</span>
                <span>{dedication.length}/300</span>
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
                    <span>{submitting ? 'Añadiendo...' : 'Sugerir canción'}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Listado de canciones sugeridas desde esta invitación */}
          <GildedDivider tone="ink" className="my-7" />

          <div className="space-y-3">
            <h3 className="text-center font-sans text-[11px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
              Canciones sugeridas ({invitation.songs.length})
            </h3>

            {invitation.songs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-champagne-deep/40 bg-[#FBF6EC]/60 px-4 py-6 text-center font-ceremonial text-[15px] italic text-ink-muted">
                Aún no hay canciones registradas desde esta invitación. ¡Proponed la primera!
              </p>
            ) : (
              invitation.songs.map((song) => (
                <article
                  key={song.id}
                  className="flex flex-col gap-3 rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/85 px-5 py-4 text-left shadow-sm sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-champagne-deep/40 bg-champagne/20 text-plum">
                      <Music2 className="h-4 w-4" />
                    </span>
                    <div>
                      <h4 className="font-display text-lg font-semibold leading-tight text-plum">
                        {song.songTitle}
                      </h4>
                      <p className="font-sans text-xs font-medium text-[#7A5E2B]">
                        {song.artist}
                      </p>
                      {song.dedication && (
                        <p className="mt-1.5 font-ceremonial text-[14.5px] italic leading-relaxed text-ink">
                          “{song.dedication}”
                        </p>
                      )}
                    </div>
                  </div>

                  {song.spotifyUrl && (
                    <a
                      href={song.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-champagne-deep/45 bg-white/90 px-3.5 py-1.5 font-sans text-[11px] font-semibold text-plum transition-colors hover:border-plum hover:bg-plum/5"
                    >
                      <span>Spotify</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
