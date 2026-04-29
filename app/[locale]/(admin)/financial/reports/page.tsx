import { redirect } from 'next/navigation';
import { setRequestLocale, getTranslations } from 'next-intl/server';
import { getServerSession } from '@/lib/auth/session';
import { PageHeader } from '@/components/common/PageHeader';
import { ReportsClient } from './reports-client';

interface ReportsPageProps {
  params: Promise<{ locale: string }>;
}

export default async function ReportsPage({ params }: ReportsPageProps) {
  const [{ locale }, session] = await Promise.all([params, getServerSession()]);
  setRequestLocale(locale);

  if (!session?.user?.condominiumId) {
    redirect('/auth/signin');
  }

  if (session.user.role !== 'ADMIN') {
    redirect(`/${locale}/dashboard`);
  }

  const t = await getTranslations({ locale, namespace: 'dashboard.reports' });

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title={t('title')}
        description={t('description')}
      />
      <ReportsClient locale={locale} />
    </div>
  );
}
