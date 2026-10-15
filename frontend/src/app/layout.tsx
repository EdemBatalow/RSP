import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Playfair_Display } from 'next/font/google';

import { SiteHeader } from '@/components/SiteHeader';
import { SmoothScroll } from '@/components/SmoothScroll';

import './globals.css';

/* Три гарнитуры, три роли. Playfair несёт редакционный голос — заголовки-
   высказывания и крупные числа. Plex Sans отвечает за продуктовый интерфейс:
   он инженерный по характеру и не выглядит дефолтным. Plex Mono — данные,
   индексы глав и табличные цифры. Все три с полной кириллицей;
   Inter, Roboto и Arial исключены по ТЗ. */

const playfair = Playfair_Display({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-playfair',
  display: 'swap',
});

const plex = IBM_Plex_Sans({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('http://localhost:3000'),
  title: {
    default: 'SolarCalc Pro — расчёт и проектирование солнечных электростанций',
    template: '%s · SolarCalc Pro',
  },
  description:
    'Расчёт мощности солнечной станции, ёмкости аккумуляторов и инвертора по вашему потреблению '
    + 'и параметрам крыши. Подбор оборудования с ценами и визуальная раскладка панелей на фото.',
  keywords: [
    'солнечная электростанция',
    'расчёт солнечных панелей',
    'калькулятор солнечной станции',
    'солнечные панели Крым',
    'автономная электростанция',
    'гибридный инвертор',
  ],
  openGraph: {
    type: 'website',
    locale: 'ru_RU',
    title: 'SolarCalc Pro — станция, посчитанная до киловатта',
    description:
      'От списка приборов до схемы раскладки панелей на вашей крыше: мощность, аккумуляторы, '
      + 'инвертор, смета и окупаемость.',
    siteName: 'SolarCalc Pro',
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#f5f4ef',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ru"
      className={`${playfair.variable} ${plex.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <SmoothScroll />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-graphite-800 focus:px-4 focus:py-2 focus:text-paper-100"
        >
          Перейти к содержимому
        </a>
        <SiteHeader />
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
