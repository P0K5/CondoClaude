import { redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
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

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Financial Reports"
        description="Generate and export financial summaries"
      />
      <ReportsClient locale={locale} />
    </div>
  );
}
