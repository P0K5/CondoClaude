import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getServerSession } from "@/lib/auth/session";
import { ExpenseDetailClient } from "./expense-detail-client";
import { getExpenseByIdAction } from "../actions";
import { redirect } from "@/src/navigation";

interface ExpenseDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
}

export default async function ExpenseDetailPage({
  params,
}: ExpenseDetailPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session?.user?.condominiumId) {
    return redirect({ href: "/auth/signin", locale });
  }

  const result = await getExpenseByIdAction(id);
  if (!result.success || !result.data) {
    notFound();
  }

  return <ExpenseDetailClient expense={result.data} />;
}
