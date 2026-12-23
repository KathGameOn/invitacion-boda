import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { AmbientBackdrop } from '../components/ornaments/AmbientBackdrop';
import { GildedDivider } from '../components/ornaments/GildedDivider';

export function NotFoundPage() {
  return (
    <main className="relative flex min-h-screen w-full items-center justify-center px-4 py-12">
      <AmbientBackdrop />

      <section className="relative w-full max-w-md rounded-2xl border border-champagne/35 bg-night/75 px-7 py-12 text-center shadow-envelope backdrop-blur-md">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-champagne/40 bg-plum/60 text-champagne">
          <Compass className="h-5 w-5" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-semibold text-ivory sm:text-4xl">
          ¡Válgame el cielo!
        </h1>
        <GildedDivider tone="gold" className="my-5" />
        <p className="font-ceremonial text-base leading-relaxed text-ivory/85 sm:text-lg">
          Pardiez, parece que os habéis extraviado por un pasadizo inexistente.
          La página solicitada no figura en nuestros archivos.
        </p>
        <Link to="/" className="btn-ghost-dark mt-8">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Regresar a la portada</span>
        </Link>
      </section>
    </main>
  );
}
