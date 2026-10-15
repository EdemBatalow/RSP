'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Printer, Trash2 } from 'lucide-react';

import { Button, ButtonLink } from '@/components/ui/Button';
import { PageHead } from '@/components/ui/PageHead';
import { Note, Spinner } from '@/components/ui/Primitives';
import * as api from '@/lib/api';
import { formatDateTime, moneyShort, num } from '@/lib/format';
import type { ProjectSummary } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { STEP_LOAD, STEP_RESULT, useCalculator } from '@/store/calculator';

export default function ProjectsPage() {
  const router = useRouter();
  const { user, ready, hydrate } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProjects(await api.getProjects());
      setError(null);
    } catch (caught) {
      setError(caught instanceof api.ApiError ? caught.message : 'Не удалось загрузить проекты.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login?next=/projects');
      return;
    }
    load();
  }, [ready, user, router, load]);

  const openProject = async (id: string) => {
    setBusy(id);
    try {
      const project = await api.getProject(id);
      const input = (project.input_data ?? {}) as Record<string, never>;
      const step = project.calculation_result ? STEP_RESULT : STEP_LOAD;
      useCalculator.setState({
        ...input,
        result: project.calculation_result,
        selection: project.equipment_selection,
        roofLayout: project.roof_layout,
        projectId: project.id,
        step,
        maxStep: step,
        // Слепок не сохраняли: считаем открытый проект актуальным, пока его
        // не начали править — иначе он сразу помечается устаревшим.
        resultSignature: null,
        error: null,
      });
      router.push('/calculator');
    } catch (caught) {
      setError(caught instanceof api.ApiError ? caught.message : 'Не удалось открыть проект.');
      setBusy(null);
    }
  };

  const duplicate = async (id: string) => {
    setBusy(id);
    try {
      await api.duplicateProject(id);
      await load();
    } finally {
      setBusy(null);
    }
  };

  const remove = async (project: ProjectSummary) => {
    if (!window.confirm(`Удалить проект «${project.title}»? Действие необратимо.`)) return;
    setBusy(project.id);
    try {
      await api.deleteProject(project.id);
      setProjects((current) => current.filter((item) => item.id !== project.id));
    } finally {
      setBusy(null);
    }
  };

  if (!ready || (loading && user)) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Spinner className="h-6 w-6 text-graphite-400" />
      </div>
    );
  }

  return (
    <div className="pt-28 pb-24 md:pt-36">
      <div className="shell">
        <PageHead
          index="Архив"
          label="Сохранённые расчёты"
          title={['Мои проекты']}
          description="Откройте любой расчёт, чтобы продолжить работу, сравнить варианты или выгрузить предложение."
          actions={
            <ButtonLink href="/calculator" size="md">
              <Plus size={16} />
              Новый расчёт
            </ButtonLink>
          }
        />

        {error && (
          <Note level="danger" className="mt-8">
            {error}
          </Note>
        )}

        {projects.length === 0 ? (
          <div className="panel mt-10 flex flex-col items-center gap-5 px-6 py-20 text-center">
            <p className="max-w-sm text-[0.9375rem] text-graphite-500">
              Пока ни одного проекта. Первый расчёт займёт пять минут.
            </p>
            <ButtonLink href="/calculator" size="md">
              Начать расчёт
            </ButtonLink>
          </div>
        ) : (
          <ul className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <article className="panel flex h-full flex-col p-6 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--rule-strong)]">
                  <button
                    type="button"
                    onClick={() => openProject(project.id)}
                    className="text-left"
                    disabled={busy === project.id}
                  >
                    <h2 className="text-[1.0625rem] leading-snug font-semibold text-graphite-900">
                      {project.title}
                    </h2>
                    <p className="mt-1.5 text-[0.8125rem] text-graphite-400">
                      Изменён {formatDateTime(project.updated_at)}
                    </p>
                  </button>

                  <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--rule)] pt-5">
                    <div>
                      <dt className="text-[0.75rem] text-graphite-400">Массив</dt>
                      <dd className="numeric mt-1 text-[1.125rem] text-green-700">
                        {project.array_power_kw !== null ? `${num(project.array_power_kw, 2)}` : '—'}
                        <span className="ml-1 text-[0.6875rem] text-graphite-500">кВт</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.75rem] text-graphite-400">АКБ</dt>
                      <dd className="numeric mt-1 text-[1.125rem] text-graphite-800">
                        {project.battery_nominal_kwh
                          ? `${num(project.battery_nominal_kwh, 1)}`
                          : '—'}
                        <span className="ml-1 text-[0.6875rem] text-graphite-500">кВт·ч</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.75rem] text-graphite-400">Выработка</dt>
                      <dd className="numeric mt-1 text-[0.9375rem] text-graphite-700">
                        {project.annual_generation_kwh
                          ? `${num(project.annual_generation_kwh)} кВт·ч`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.75rem] text-graphite-400">Бюджет</dt>
                      <dd className="numeric mt-1 text-[0.9375rem] text-graphite-700">
                        {project.total_budget ? moneyShort(project.total_budget) : '—'}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-6 flex items-center gap-1.5 border-t border-[var(--rule)] pt-4">
                    <Button
                      size="sm"
                      variant="quiet"
                      className="flex-1"
                      disabled={busy === project.id}
                      onClick={() => openProject(project.id)}
                    >
                      Открыть
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Дублировать"
                      disabled={busy === project.id}
                      onClick={() => duplicate(project.id)}
                    >
                      <Copy size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Печать или PDF"
                      onClick={async () => {
                        await openProject(project.id);
                        setTimeout(() => window.print(), 600);
                      }}
                    >
                      <Printer size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Удалить"
                      disabled={busy === project.id}
                      onClick={() => remove(project)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-12 text-[0.8125rem] text-graphite-400">
          Нужен другой объект? <Link href="/calculator" className="text-green-700">Создайте новый расчёт</Link>
          {' '}— текущий останется в списке.
        </p>
      </div>
    </div>
  );
}
