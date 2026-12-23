export interface DressCodeSwatch {
  name: string;
  hex: string;
}

export interface EventStoryMilestone {
  id: string;
  label: string;
  title: string;
  body: string;
}

/**
 * Fuente única de datos oficiales confirmados para la celebración.
 * No añadir horas, direcciones físicas ni anécdotas no confirmadas.
 */
export const EVENT_CONFIG = {
  couple: {
    bride: 'Kathalina Arce Pinto',
    groom: 'Andrés Camilo González Velásquez',
    shortNames: 'Kathalina & Andrés',
    monogram: 'K & A',
  },
  date: {
    display: '4 de febrero de 2027',
    iso: '2027-02-04',
    /** Sin hora confirmada todavía: no mostrar hora en ninguna vista */
    time: null as string | null,
  },
  eventType: 'Cena de celebración de matrimonio civil',
  venue: {
    name: 'Serendipia',
    city: 'Neiva, Huila',
    country: 'Colombia',
    displayShort: 'Serendipia · Neiva, Huila',
    displayFull: 'Serendipia, Neiva, Huila, Colombia',
    googleMapsUrl:
      'https://www.google.com/maps/place/serendipia+neiva/data=!4m2!3m1!1s0x8e3b75c1bfab4385:0x8e74a0231ffd722b?sa=X&ved=1t:242&ictx=111',
  },
  media: {
    musicPath: '/audio/cancion-boda.mp3',
    declinedPhotoPath: '/images/declinacion.jpg',
  },
  reminderReviewDate: '31 de enero de 2027',
  /**
   * Historia de los novios: permanece oculta hasta recibir contenido real.
   */
  story: {
    enabled: false,
    items: [] as EventStoryMilestone[],
  },
  dressCode: {
    title: 'Código de vestimenta',
    headline: 'Colores vivos y vibrantes',
    description:
      'Rúegase a tan distinguida concurrencia comparecer ataviada con galas alegres, luminosas y llamativas, dignas del júbilo de esta velada.',
    clarification:
      'Advertencia de suma importancia: los tonos nocturnos de esta misiva digital no dictan vuestro atuendo. ¡Pardiez, vestid color y esplendor!',
    suggestedColors: [
      { name: 'Fucsia', hex: '#E0218A' },
      { name: 'Rosa', hex: '#F26BAA' },
      { name: 'Morado', hex: '#8E44AD' },
      { name: 'Azul eléctrico', hex: '#1F6FEB' },
      { name: 'Verde esmeralda', hex: '#0E9F6E' },
      { name: 'Turquesa', hex: '#14B8C4' },
      { name: 'Amarillo', hex: '#F2C12E' },
      { name: 'Coral', hex: '#F46A5B' },
      { name: 'Naranja', hex: '#F27D16' },
    ] as DressCodeSwatch[],
    forbiddenColors: ['Blanco', 'Negro', 'Tonos oscuros'],
  },
  letter: {
    decree: '¡Por orden de los futuros esposos!',
    salutation:
      'Apreciadísimos familiares, amigos y demás personas de nuestra estima:',
    paragraphs: [
      'Sabed, pues, que tras haber unido nuestros destinos ante la ley, hemos resuelto organizar una velada de singular importancia, con el firme propósito de celebrar tan dichoso acontecimiento en compañía de aquellas personas que han tenido a bien formar parte de nuestras vidas.',
      'Por tal motivo, y sin más dilación, tenemos el inmenso honor de convocaros a una cena de celebración de nuestro matrimonio civil. Será una noche digna de recordar, colmada de alegría, buenos manjares, brindis memorables y, por supuesto, de vuestra estimadísima presencia.',
    ],
    closingLines: [
      'Rogamos encarecidamente que confirméis vuestra asistencia, pues vuestra presencia será motivo de inmensa dicha para estos humildes futuros esposos.',
      '¡No os hagáis de rogar, pardiez! Que semejante celebración no acontece todos los días.',
    ],
    signature: 'Con todo nuestro cariño y consideración, los futuros esposos.',
  },
} as const;
