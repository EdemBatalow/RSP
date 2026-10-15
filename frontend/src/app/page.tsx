import { ChapterEquipment } from '@/components/landing/ChapterEquipment';
import { ChapterOffer } from '@/components/landing/ChapterOffer';
import { ChapterProcess } from '@/components/landing/ChapterProcess';
import { ChapterRoof } from '@/components/landing/ChapterRoof';
import { Faq } from '@/components/landing/Faq';
import { Hero } from '@/components/landing/Hero';
import { SiteFooter } from '@/components/landing/SiteFooter';

/**
 * Лендинг построен как последовательность глав: читатель проходит тот же путь,
 * что и расчёт. Глава 01 показывает всю цепочку — от дома и его потребления к
 * солнцу над скатом и составу станции; дальше идут проверка раскладки на
 * реальной крыше и готовый комплект по каталогу.
 */
export default function LandingPage() {
  return (
    <>
      <Hero />
      <ChapterProcess />
      <ChapterRoof />
      <ChapterEquipment />
      <ChapterOffer />
      <Faq />
      <SiteFooter />
    </>
  );
}
