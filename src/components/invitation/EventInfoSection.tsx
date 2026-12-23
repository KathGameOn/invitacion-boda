import { CalendarDays, ExternalLink, MapPin, Sparkles } from 'lucide-react';
import { EVENT_CONFIG } from '../../data/eventConfig';
import { BotanicalSprig } from '../ornaments/BotanicalSprig';
import { CornerFiligree } from '../ornaments/CornerFiligree';
import { GildedDivider } from '../ornaments/GildedDivider';

const PARCHMENT_STYLE = {
  backgroundColor: '#EFE4CE',
  backgroundImage:
    'radial-gradient(circle at 18% 12%, rgba(255, 252, 245, 0.72) 0%, transparent 48%), radial-gradient(circle at 86% 88%, rgba(208, 186, 146, 0.36) 0%, transparent 52%), radial-gradient(ellipse at 50% 50%, rgba(248, 241, 226, 0.58) 0%, rgba(226, 209, 178, 0.42) 100%), url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'180\' height=\'180\' viewBox=\'0 0 180 180\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.82\' numOctaves=\'3\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'180\' height=\'180\' filter=\'url(%23n)\' opacity=\'0.055\'/%3E%3C/svg%3E")',
  boxShadow:
    'inset 0 0 42px rgba(168, 137, 77, 0.2), inset 0 0 0 1px rgba(168, 137, 77, 0.45), 0 28px 70px -18px rgba(10, 14, 34, 0.65)',
} as const;

/**
 * Información confirmada del evento: fecha, ubicación, Google Maps y código de vestimenta.
 * La sección de historia de pareja permanece oculta mientras `EVENT_CONFIG.story.enabled` sea false.
 */
export function EventInfoSection() {
  return (
    <section aria-label="Información del evento" className="mx-auto w-full max-w-2xl space-y-6">
      <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
        <div className="relative rounded-xl border border-champagne-deep/45 px-6 py-10 text-center text-ink sm:px-10 sm:py-12">
          <CornerFiligree position="top-left" className="absolute left-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="top-right" className="absolute right-2.5 top-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-left" className="absolute bottom-2.5 left-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />
          <CornerFiligree position="bottom-right" className="absolute bottom-2.5 right-2.5 h-10 w-10 text-champagne-deep/80 sm:h-14 sm:w-14" />

          <div className="flex justify-center">
            <BotanicalSprig className="h-10 w-40 opacity-90" variant="parchment" />
          </div>

          <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.26em] text-[#7A5E2B] sm:text-xs">
            Coordenadas de la velada
          </p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-plum sm:text-4xl">
            {EVENT_CONFIG.eventType}
          </h2>

          <GildedDivider tone="ink" className="my-6" />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/75 px-5 py-5">
              <CalendarDays className="mx-auto h-5 w-5 text-champagne-deep" />
              <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
                Fecha
              </p>
              <p className="mt-1.5 font-display text-xl font-semibold text-plum">
                {EVENT_CONFIG.date.display}
              </p>
              {EVENT_CONFIG.date.time && (
                <p className="mt-1 font-sans text-xs text-ink-muted">{EVENT_CONFIG.date.time}</p>
              )}
            </div>

            <div className="rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/75 px-5 py-5">
              <MapPin className="mx-auto h-5 w-5 text-champagne-deep" />
              <p className="mt-2 font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
                Lugar
              </p>
              <p className="mt-1.5 font-display text-xl font-semibold text-plum">
                {EVENT_CONFIG.venue.name}
              </p>
              <p className="mt-1 font-sans text-xs text-ink-muted">
                {EVENT_CONFIG.venue.city}, {EVENT_CONFIG.venue.country}
              </p>
            </div>
          </div>

          <a
            href={EVENT_CONFIG.venue.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-royal mt-6 inline-flex w-full sm:w-auto"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Ver ubicación en Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <GildedDivider tone="ink" className="my-7" />

          {/* Código de vestimenta */}
          <div className="mx-auto max-w-lg rounded-xl border border-champagne-deep/35 bg-[#FBF6EC]/80 px-5 py-6 text-center shadow-sm sm:px-7">
            <div className="flex items-center justify-center gap-2">
              <Sparkles className="h-4 w-4 text-champagne-deep" />
              <h3 className="font-display text-xl font-bold uppercase tracking-[0.12em] text-plum sm:text-2xl">
                {EVENT_CONFIG.dressCode.title}
              </h3>
              <Sparkles className="h-4 w-4 text-champagne-deep" />
            </div>

            <p className="mt-1 font-display text-lg font-semibold text-[#7A5E2B]">
              {EVENT_CONFIG.dressCode.headline}
            </p>
            <p className="mt-2 font-ceremonial text-[15.5px] leading-relaxed text-ink">
              {EVENT_CONFIG.dressCode.description}
            </p>
            <p className="mt-2 font-sans text-xs leading-relaxed text-ink-muted">
              {EVENT_CONFIG.dressCode.clarification}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {EVENT_CONFIG.dressCode.suggestedColors.map((swatch) => (
                <span
                  key={swatch.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-champagne-deep/30 bg-white/85 px-2.5 py-1 font-sans text-[11px] font-medium text-ink"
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

            <p className="mt-4 font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-[#7B2848]">
              Prohibidos: {EVENT_CONFIG.dressCode.forbiddenColors.join(' · ')}
            </p>
          </div>
        </div>
      </div>

      {/* Historia de pareja: oculta hasta que se proporcione contenido real */}
      {EVENT_CONFIG.story.enabled && EVENT_CONFIG.story.items.length > 0 && (
        <div className="paper-parchment relative overflow-hidden rounded-2xl p-2.5 sm:p-3.5" style={PARCHMENT_STYLE}>
          <div className="relative rounded-xl border border-champagne-deep/45 px-6 py-10 text-center text-ink sm:px-10">
            <h3 className="font-display text-2xl font-semibold text-plum sm:text-3xl">
              Nuestra historia
            </h3>
            <GildedDivider tone="ink" className="my-5" />
            <div className="space-y-5 text-left">
              {EVENT_CONFIG.story.items.map((item) => (
                <article key={item.id} className="rounded-xl border border-champagne-deep/30 bg-[#FBF6EC]/70 p-4">
                  <p className="font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-[#7A5E2B]">
                    {item.label}
                  </p>
                  <h4 className="mt-1 font-display text-xl font-semibold text-plum">{item.title}</h4>
                  <p className="mt-1.5 font-ceremonial text-[15.5px] leading-relaxed text-ink">
                    {item.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
