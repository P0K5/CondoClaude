'use client';

import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FilterBar, type FilterDefinition } from '@/components/common/FilterBar';
import { EmptyState } from '@/components/common/EmptyState';
import { Users, MoreVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PaginatedUsers, UserWithUnits } from '@/services/user.service';
import { getUserStatus } from '@/services/user.service';
import type { UserRole } from '@prisma/client';

interface OwnersClientProps {
  data: PaginatedUsers | null;
  currentPage: number;
  searchParams: {
    search: string;
    role: string;
    status: string;
  };
}

function getRoleBadgeVariant(role: UserRole): 'default' | 'secondary' | 'outline' {
  switch (role) {
    case 'ADMIN':
      return 'default';
    case 'OWNER':
      return 'default';
    case 'TENANT':
      return 'secondary';
    case 'VIEWER':
      return 'outline';
    default:
      return 'default';
  }
}

function getStatusBadgeVariant(status: string): 'success' | 'info' | 'outline' {
  switch (status) {
    case 'Active':
      return 'success';
    case 'Invited':
      return 'info';
    case 'Deactivated':
      return 'outline';
    default:
      return 'outline';
  }
}

export function OwnersClient({ data, currentPage, searchParams }: OwnersClientProps) {
  const t = useTranslations('owners');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const params = useSearchParams();

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 flex-1">
        <p className="text-destructive">{t('error')}</p>
      </div>
    );
  }

  const handleSearchChange = (value: string) => {
    const newParams = new URLSearchParams(params);
    if (value) {
      newParams.set('search', value);
    } else {
      newParams.delete('search');
    }
    newParams.set('page', '1');
    router.push(`/owners?${newParams.toString()}`);
  };

  const handleFilterChange = (filterId: string, value: string) => {
    const newParams = new URLSearchParams(params);
    if (value && value !== 'all') {
      newParams.set(filterId, value);
    } else {
      newParams.delete(filterId);
    }
    newParams.set('page', '1');
    router.push(`/owners?${newParams.toString()}`);
  };

  const handleReset = () => {
    router.push('/owners');
  };

  const filters: FilterDefinition[] = [
    {
      id: 'role',
      label: t('filters.roleFilter'),
      options: [
        { value: 'all', label: t('filters.allRoles') },
        { value: 'ADMIN', label: t('roles.ADMIN') },
        { value: 'OWNER', label: t('roles.OWNER') },
        { value: 'TENANT', label: t('roles.TENANT') },
        { value: 'VIEWER', label: t('roles.VIEWER') },
      ],
    },
    {
      id: 'status',
      label: t('filters.statusFilter'),
      options: [
        { value: 'all', label: t('filters.allStatuses') },
        { value: 'active', label: t('statusBadges.active') },
        { value: 'invited', label: t('statusBadges.invited') },
        { value: 'inactive', label: t('statusBadges.inactive') },
      ],
    },
  ];

  const filterValues = {
    role: searchParams.role || 'all',
    status: searchParams.status || 'all',
  };

  return (
    <div className="flex flex-col flex-1 gap-0">
      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        values={filterValues}
        onFilterChange={handleFilterChange}
        searchValue={searchParams.search}
        onSearchChange={handleSearchChange}
        onReset={handleReset}
        searchPlaceholder={t('filters.searchPlaceholder')}
      />

      {/* Content */}
      {data.users.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={<Users size={48} />}
            title={t('empty.title')}
            description={t('empty.description')}
            action={{
              label: t('inviteButton'),
              onClick: () => {
                // TODO: Open invite dialog
              },
            }}
          />
        </div>
      ) : (
        <>
          {/* Table */}
          <div className="flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.name')}</TableHead>
                  <TableHead>{t('table.email')}</TableHead>
                  <TableHead>{t('table.role')}</TableHead>
                  <TableHead>{t('table.units')}</TableHead>
                  <TableHead>{t('table.status')}</TableHead>
                  <TableHead className="text-right">{t('table.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((user: UserWithUnits) => {
                  const userStatus = getUserStatus(user);
                  const isPending = userStatus === 'Invited';
                  const unitIds = user.ownedUnits.map((u) => u.identifier).join(', ');

                  return (
                    <TableRow key={user.id} className={isPending ? 'opacity-60' : ''}>
                      <TableCell
                        className={cn('font-medium', isPending && 'text-muted-foreground')}
                      >
                        {user.name}
                      </TableCell>
                      <TableCell className={isPending ? 'text-muted-foreground' : ''}>
                        {user.email}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge variant={getRoleBadgeVariant(user.role)}>
                            {t(`roles.${user.role}`)}
                          </Badge>
                          {isPending && (
                            <Badge variant="info">
                              {t('statusBadges.invited')}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className={isPending ? 'text-muted-foreground' : ''}>
                        {unitIds || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(userStatus)}>
                          {t(`statusBadges.${userStatus.toLowerCase()}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                              <MoreVertical size={16} />
                              <span className="sr-only">{t('table.actions')}</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>{t('actions.view')}</DropdownMenuItem>
                            <DropdownMenuItem>{t('actions.edit')}</DropdownMenuItem>
                            <DropdownMenuItem>
                              {t('actions.changeRole')}
                            </DropdownMenuItem>
                            <DropdownMenuItem className="text-destructive">
                              {t('actions.deactivate')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between py-4 border-t border-border">
              <p className="text-sm text-muted-foreground">
                {tCommon('pagination.page')} {data.page} {tCommon('pagination.of')}{' '}
                {data.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === 1}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set('page', String(data.page - 1));
                    router.push(`/owners?${newParams.toString()}`);
                  }}
                >
                  {tCommon('pagination.previous')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page === data.totalPages}
                  onClick={() => {
                    const newParams = new URLSearchParams(params);
                    newParams.set('page', String(data.page + 1));
                    router.push(`/owners?${newParams.toString()}`);
                  }}
                >
                  {tCommon('pagination.next')}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
