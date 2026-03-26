import React, { Suspense } from "react";
import { PortalLayoutShell } from "@/components/portal/PortalLayoutShell";
import { Skeleton } from "@/components/ui/skeleton";

function ContentSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-32 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
        <Skeleton className="h-32 rounded-lg" />
      </div>
    </div>
  );
}

export default function PortalLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <PortalLayoutShell condominiumName="Condominium">
      <Suspense fallback={<ContentSkeleton />}>{children}</Suspense>
    </PortalLayoutShell>
  );
}
