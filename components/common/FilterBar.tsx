"use client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export interface FilterDefinition {
  /**
   * Unique identifier for the filter
   */
  id: string;
  /**
   * Display label for the filter
   */
  label: string;
  /**
   * Available options for the filter
   */
  options: Array<{ value: string; label: string }>;
}

interface FilterBarProps {
  /**
   * Filter definitions (dropdowns)
   */
  filters: FilterDefinition[];
  /**
   * Current filter values
   */
  values: Record<string, string>;
  /**
   * Callback when filter changes
   */
  onFilterChange: (filterId: string, value: string) => void;
  /**
   * Search value
   */
  searchValue?: string;
  /**
   * Callback when search value changes
   */
  onSearchChange?: (value: string) => void;
  /**
   * Callback when reset button is clicked
   */
  onReset?: () => void;
  /**
   * Search input placeholder
   */
  searchPlaceholder?: string;
  /**
   * Optional className for styling
   */
  className?: string;
}

/**
 * FilterBar component
 * Horizontal bar with search input, filter dropdowns, and reset button
 * Used consistently across all listing pages
 */
export function FilterBar({
  filters,
  values,
  onFilterChange,
  searchValue = "",
  onSearchChange,
  onReset,
  searchPlaceholder,
  className,
}: FilterBarProps) {
  const t = useTranslations("common.components.filterBar");
  const hasActiveFilters = Object.values(values).some((v) => v);

  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row gap-3 items-stretch sm:items-center py-4 border-b border-border",
        className
      )}
    >
      {/* Search Input */}
      {onSearchChange && (
        <Input
          type="text"
          placeholder={searchPlaceholder || t("searchPlaceholder")}
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          className="flex-1 min-w-0 sm:min-w-48"
          aria-label="Search input"
        />
      )}

      {/* Filter Dropdowns */}
      {filters.map((filter) => (
        <Select
          key={filter.id}
          value={values[filter.id] || ""}
          onValueChange={(value: string) => onFilterChange(filter.id, value)}
        >
          <SelectTrigger className="w-full sm:w-48" aria-label={`Filter by ${filter.label}`}>
            <SelectValue placeholder={filter.label} />
          </SelectTrigger>
          <SelectContent>
            {filter.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}

      {/* Reset Button */}
      {(hasActiveFilters || searchValue) && onReset && (
        <Button
          variant="outline"
          size="sm"
          onClick={onReset}
          className="flex items-center gap-2 whitespace-nowrap"
          aria-label={t("reset")}
        >
          <X size={16} />
          {t("reset")}
        </Button>
      )}
    </div>
  );
}
