"use client";

import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";

interface BreadcrumbLabel {
  label: string;
  href?: string;
}

interface BreadcrumbContextType {
  labels: Record<string, BreadcrumbLabel>;
  setLabel: (segment: string, label: string, href?: string) => void;
  setLabels: (labels: Record<string, BreadcrumbLabel>) => void;
  clear: () => void;
}

const BreadcrumbContext = createContext<BreadcrumbContextType | undefined>(
  undefined
);

export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [labels, setLabelsState] = useState<Record<string, BreadcrumbLabel>>({});

  const setLabel = useCallback((segment: string, label: string, href?: string) => {
    setLabelsState((prev) => ({
      ...prev,
      [segment]: { label, href },
    }));
  }, []);

  const setLabels = useCallback((newLabels: Record<string, BreadcrumbLabel>) => {
    setLabelsState(newLabels);
  }, []);

  const clear = useCallback(() => {
    setLabelsState({});
  }, []);

  return (
    <BreadcrumbContext.Provider value={{ labels, setLabel, setLabels, clear }}>
      {children}
    </BreadcrumbContext.Provider>
  );
}

export function useBreadcrumb() {
  const context = useContext(BreadcrumbContext);
  if (!context) {
    throw new Error(
      "useBreadcrumb must be used within BreadcrumbProvider"
    );
  }
  return context;
}
