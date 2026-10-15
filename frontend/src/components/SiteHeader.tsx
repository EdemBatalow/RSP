'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';

import { ButtonLink } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { useAuth } from '@/store/auth';

const LANDING_LINKS = [
  { href: '#process', label: 'Как считаем' },
  { href: '#roof', label: 'Крыша' },
  { href: '#equipment', label: 'Оборудование' },
  { href: '#faq', label: 'Вопросы' },
];

/* Раскладки на крыше в меню нет: она стала шагом сценария расчёта, и вторая
   дверь в тот же инструмент только уводила бы из процесса. Отдельная страница
   /calculator/roof продолжает работать по прямой ссылке. */
const APP_LINKS = [
  { href: '/calculator', label: 'Расчёт' },
  { href: '/projects', label: 'Проекты' },
];

/** Знак: квадрат с восходящей линией — солнце над горизонтом. */
function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden>
      <rect x="0.5" y="0.5" width="27" height="27" rx="3" className="fill-graphite-800" />
      <circle cx="14" cy="12" r="4.6" className="fill-amber-500" />
      <path d="M4 19.5h20" stroke="currentColor" className="text-green-400" strokeWidth="1.6" />
      <path d="M7.5 23h13" stroke="currentColor" className="text-green-400/50" strokeWidth="1.4" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const isLanding = pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { user, ready, hydrate, logout } = useAuth();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  const links = isLanding ? LANDING_LINKS : APP_LINKS;

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-[background-color,border-color] duration-400',
        scrolled
          ? 'border-b border-[var(--rule)] bg-[color-mix(in_srgb,var(--canvas)_92%,transparent)] backdrop-blur-[6px]'
          : 'border-b border-transparent',
      )}
    >
      <div className="shell flex h-16 items-center justify-between gap-8 md:h-20">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <Mark className="h-7 w-7 md:h-8 md:w-8" />
          <span className="flex flex-col leading-none">
            <span
              className="text-[1.0625rem] tracking-[-0.02em] text-graphite-900"
              style={{ fontFamily: 'var(--font-editorial)' }}
            >
              SolarCalc
            </span>
            <span className="type-index mt-1 text-[0.5625rem] text-graphite-400">Pro</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'group/nav relative text-[0.8125rem] transition-colors duration-200',
                pathname === link.href ? 'text-graphite-900' : 'text-graphite-500 hover:text-graphite-900',
              )}
            >
              {link.label}
              <span
                className="absolute -bottom-1.5 left-0 h-px w-full origin-right scale-x-0 bg-green-600 transition-transform duration-300 ease-[var(--ease-reveal)] group-hover/nav:origin-left group-hover/nav:scale-x-100"
                aria-hidden
              />
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          {ready && user ? (
            <div className="hidden items-center gap-3 md:flex">
              <Link
                href="/projects"
                className="max-w-36 truncate text-[0.8125rem] text-graphite-500 transition-colors hover:text-graphite-900"
              >
                {user.full_name || user.email}
              </Link>
              <button
                type="button"
                onClick={logout}
                title="Выйти"
                className="grid h-8 w-8 place-items-center text-graphite-400 transition-colors hover:text-graphite-900"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            ready && (
              <Link
                href="/login"
                className="hidden text-[0.8125rem] text-graphite-500 transition-colors hover:text-graphite-900 md:block"
              >
                Войти
              </Link>
            )
          )}

          <ButtonLink href="/calculator" size="sm" className="hidden sm:inline-flex">
            Рассчитать станцию
          </ButtonLink>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={open}
            className="grid h-9 w-9 place-items-center text-graphite-700 lg:hidden"
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[var(--rule)] bg-[var(--canvas)] lg:hidden">
          <nav className="shell flex flex-col py-2">
            {[...links, ...(isLanding ? APP_LINKS : [])].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="border-b border-[var(--rule)] py-3.5 text-[0.9375rem] text-graphite-700 last:border-0"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-4 mb-2 flex gap-2">
              <ButtonLink href="/calculator" size="md" full>
                Рассчитать станцию
              </ButtonLink>
              {!user && (
                <ButtonLink href="/login" variant="outline" size="md">
                  Войти
                </ButtonLink>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
