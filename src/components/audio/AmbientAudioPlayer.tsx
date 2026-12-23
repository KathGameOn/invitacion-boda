import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Music2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { EVENT_CONFIG } from '../../data/eventConfig';

export interface AmbientAudioHandle {
  /** Debe invocarse desde un gesto del usuario (ej. abrir el sobre). */
  startPlayback: () => void;
  pausePlayback: () => void;
}

interface AmbientAudioPlayerProps {
  /** Oculta el reproductor flotante cuando la invitación está declinada. */
  hidden?: boolean;
}

/**
 * Reproductor de música ambiental persistente con controles de reproducción y silencio.
 * Maneja con elegancia políticas de autoplay del navegador y la ausencia del archivo MP3.
 */
export const AmbientAudioPlayer = forwardRef<AmbientAudioHandle, AmbientAudioPlayerProps>(
  function AmbientAudioPlayer({ hidden = false }, ref) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [isUnavailable, setIsUnavailable] = useState(false);
    const [needsManualStart, setNeedsManualStart] = useState(false);

    useEffect(() => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = 0.45;
      audio.muted = isMuted;
    }, [isMuted]);

    useEffect(() => {
      tryPlay();
    }, []);

    useEffect(() => {
      if (hidden && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }, [hidden]);

    const tryPlay = () => {
      const audio = audioRef.current;
      if (!audio || isUnavailable || hidden) return;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setNeedsManualStart(false);
        })
        .catch(() => {
          // El navegador bloqueó la reproducción automática o falta el recurso
          setIsPlaying(false);
          setNeedsManualStart(true);
        });
    };

    useImperativeHandle(ref, () => ({
      startPlayback: tryPlay,
      pausePlayback: () => {
        audioRef.current?.pause();
        setIsPlaying(false);
      },
    }));

    const handleTogglePlay = () => {
      const audio = audioRef.current;
      if (!audio || isUnavailable) return;
      if (audio.paused) {
        tryPlay();
      } else {
        audio.pause();
        setIsPlaying(false);
      }
    };

    const handleToggleMute = () => {
      setIsMuted((prev) => !prev);
    };

    if (hidden) {
      return (
        <audio
          ref={audioRef}
          src={EVENT_CONFIG.media.musicPath}
          loop
          preload="none"
          aria-hidden="true"
        />
      );
    }

    return (
      <>
        <audio
          ref={audioRef}
          src={EVENT_CONFIG.media.musicPath}
          loop
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={() => {
            setIsUnavailable(true);
            setIsPlaying(false);
          }}
        />

        <div
          className="fixed bottom-4 right-4 z-50 flex items-center gap-1 rounded-full border border-champagne/45 bg-night/85 p-1.5 text-ivory shadow-envelope backdrop-blur-md sm:bottom-6 sm:right-6"
          role="region"
          aria-label="Controles de música ambiental"
        >
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isUnavailable}
            aria-label={isPlaying ? 'Pausar música ambiental' : 'Reproducir música ambiental'}
            title={
              isUnavailable
                ? 'Colocad cancion-boda.mp3 en public/audio/'
                : isPlaying
                  ? 'Pausar música'
                  : 'Reproducir música'
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-champagne/20 text-champagne transition-colors hover:bg-champagne/35 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            disabled={isUnavailable}
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar música'}
            title={isMuted ? 'Activar sonido' : 'Silenciar'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ivory/85 transition-colors hover:bg-lavender/30 hover:text-ivory disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isMuted ? <VolumeX className="h-4 w-4 text-lilac" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <span className="hidden items-center gap-1.5 pr-2.5 pl-1 font-sans text-[10px] font-semibold uppercase tracking-[0.16em] text-champagne/90 sm:inline-flex">
            <Music2 className={`h-3.5 w-3.5 ${isPlaying && !isMuted ? 'animate-pulse' : ''}`} />
            {isUnavailable
              ? 'Sin audio'
              : needsManualStart
                ? 'Música'
                : isPlaying
                  ? isMuted
                    ? 'Silencio'
                    : 'En curso'
                  : 'Pausada'}
          </span>
        </div>
      </>
    );
  },
);
