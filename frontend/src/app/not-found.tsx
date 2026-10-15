import { ButtonLink } from '@/components/ui/Button';

export default function NotFound() {
  return (
    <div className="shell flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
      <span className="numeric text-[5rem] leading-none font-medium text-graphite-200">404</span>
      <h1 className="mt-6 type-chapter">Страница не найдена</h1>
      <p className="mt-4 max-w-md text-[0.9375rem] leading-relaxed text-graphite-500">
        Такой страницы нет или она переехала. Вернитесь к расчёту станции — данные в браузере
        сохранились.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/calculator" size="md">
          Вернуться к расчёту
        </ButtonLink>
        <ButtonLink href="/" variant="quiet" size="md">
          На главную
        </ButtonLink>
      </div>
    </div>
  );
}
