import Link from 'next/link';

const SHOP = 'https://xn--82-jlctemcfhbdu0az3i.xn--p1ai';

const COLUMNS = [
  {
    title: 'Платформа',
    links: [
      { label: 'Расчёт станции', href: '/calculator' },
      { label: 'Редактор крыши', href: '/calculator/roof' },
      { label: 'Мои проекты', href: '/projects' },
      { label: 'Справочник оборудования', href: '/admin' },
    ],
  },
  {
    title: 'Каталог',
    links: [
      { label: 'Солнечные панели', href: `${SHOP}/categories/solnechnye-paneli`, external: true },
      { label: 'Инверторы', href: `${SHOP}/categories/invertory-napryazheniya`, external: true },
      { label: 'Аккумуляторы', href: `${SHOP}/categories/akkumulyatornye-batarei`, external: true },
      {
        label: 'Крепления',
        href: `${SHOP}/categories/krepleniya-i-komplektuiuschie`,
        external: true,
      },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-[var(--rule)] bg-paper-0">
      <div className="shell py-14 md:py-16">
        <div className="grid-12 gap-y-10">
          <div className="col-span-12 md:col-span-4">
            <div
              className="text-[1.5rem] tracking-[-0.02em] text-graphite-900"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              SolarCalc <span className="text-green-700 italic">Pro</span>
            </div>
            <p className="type-small mt-4 max-w-xs leading-relaxed text-graphite-500">
              Расчёт и проектирование солнечных электростанций. Оборудование и монтаж —
              «Комфортный дом», Симферополь.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.title} className="col-span-6 md:col-span-2">
              <h3 className="type-index text-graphite-400">{column.title}</h3>
              <ul className="mt-5 flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {'external' in link && link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="type-body text-graphite-600 transition-colors hover:text-green-700"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className="type-body text-graphite-600 transition-colors hover:text-green-700"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="col-span-12 md:col-span-4">
            <h3 className="type-index text-graphite-400">Контакты</h3>
            <dl className="mt-5 flex flex-col gap-3">
              {[
                { term: 'Телефон', value: '+7 (978) 24-700-70', href: 'tel:+79782470070' },
                {
                  term: 'Почта',
                  value: 'solarsystems.info@gmail.com',
                  href: 'mailto:solarsystems.info@gmail.com',
                },
                { term: 'Адрес', value: 'Симферополь, ул. Маяковского, 6А' },
                { term: 'Часы', value: 'Ежедневно 09:00–17:30' },
              ].map((item) => (
                <div
                  key={item.term}
                  className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] pb-2.5"
                >
                  <dt className="type-index text-graphite-300">{item.term}</dt>
                  <dd className="type-body text-graphite-700">
                    {item.href ? (
                      <a href={item.href} className="transition-colors hover:text-green-700">
                        {item.value}
                      </a>
                    ) : (
                      item.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="type-small mt-14 flex flex-col justify-between gap-3 border-t border-[var(--rule)] pt-7 text-graphite-400 sm:flex-row">
          <p>© 2026 SolarCalc Pro. Расчёты носят оценочный характер и не заменяют проект.</p>
          <a
            href={SHOP}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-green-700"
          >
            комфортныйдом82.рф
          </a>
        </div>
      </div>
    </footer>
  );
}
