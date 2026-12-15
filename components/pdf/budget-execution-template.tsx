/**
 * PDF Budget Execution Template
 *
 * Uses @react-pdf/renderer to produce a budget execution report in A4 portrait format,
 * following the same design tokens as balance-sheet-template.tsx.
 */

import React from "react";
import {
  Document,
  Page,
  View,
  Text,
  StyleSheet,
  renderToBuffer,
  type DocumentProps,
} from "@react-pdf/renderer";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface BudgetExecutionCategoryLine {
  name: string;
  group: string | null;
  isSystem: boolean;
  planned: string;
  actual: string;
  variance: string;
  percentUsed: number;
}

export interface BudgetExecutionIncomeLine {
  source: string;
  invoiced: string;
  collected: string;
  outstanding: string;
}

export interface BudgetExecutionPDFProps {
  condominiumName: string;
  condominiumAddress: string;
  condominiumNif?: string;
  fiscalYear: number;
  generatedDate: string;
  categoryLines: BudgetExecutionCategoryLine[];
  totalPlanned: string;
  totalActual: string;
  totalVariance: string;
  incomeLines: BudgetExecutionIncomeLine[];
  totalCollected: string;
  reserveFundOpening: string;
  reserveFundContributions: string;
  reserveFundClosing: string;
  netPosition: string;
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

const NAVY = "#1e3a5f";
const BLACK = "#000000";
const GREY = "#6b7280";
const LIGHT_GREY = "#f3f4f6";
const MUTED_BG = "#f9fafb";

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9,
    paddingTop: 32,
    paddingBottom: 32,
    paddingHorizontal: 36,
    color: BLACK,
  },
  // Header
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  headerLeft: { flex: 1 },
  condoName: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    marginBottom: 2,
  },
  condoAddress: { fontSize: 8, color: GREY },
  headerRight: { textAlign: "right" },
  reportTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    marginBottom: 2,
  },
  generatedDate: { fontSize: 7, color: GREY },
  // Section headers
  sectionHeader: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 14,
    marginBottom: 4,
    paddingBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: NAVY,
  },
  // Table
  tableHeader: {
    flexDirection: "row",
    backgroundColor: NAVY,
    paddingVertical: 3,
    paddingHorizontal: 4,
    marginBottom: 0,
  },
  tableHeaderText: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: "#ffffff",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 2.5,
    paddingHorizontal: 4,
  },
  tableRowAlt: {
    flexDirection: "row",
    paddingVertical: 2.5,
    paddingHorizontal: 4,
    backgroundColor: LIGHT_GREY,
  },
  tableRowSystem: {
    flexDirection: "row",
    paddingVertical: 2.5,
    paddingHorizontal: 4,
    backgroundColor: MUTED_BG,
  },
  tableRowTotal: {
    flexDirection: "row",
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: BLACK,
    marginTop: 1,
  },
  tableGroupHeader: {
    flexDirection: "row",
    paddingVertical: 2,
    paddingHorizontal: 4,
    backgroundColor: "#e5e7eb",
  },
  tableGroupHeaderText: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: GREY,
  },
  // Column widths
  colName: { flex: 3 },
  colMoney: { flex: 2, textAlign: "right" },
  colPercent: { flex: 1, textAlign: "right" },
  // Cell text
  cellText: { fontSize: 8 },
  cellTextBold: { fontSize: 8, fontFamily: "Helvetica-Bold" },
  cellTextMuted: { fontSize: 8, color: GREY, fontFamily: "Helvetica-Oblique" },
  // Income table
  colSource: { flex: 3 },
  colIncome: { flex: 2, textAlign: "right" },
  // Summary
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  summaryLabel: { fontSize: 8 },
  summaryValue: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
  },
  netPositionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderTopWidth: 1.5,
    borderTopColor: BLACK,
    marginTop: 2,
  },
  netPositionLabel: { fontSize: 9, fontFamily: "Helvetica-Bold" },
  netPositionValue: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
  },
});

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function BudgetExecutionPDF({
  condominiumName,
  condominiumAddress,
  condominiumNif,
  fiscalYear,
  generatedDate,
  categoryLines,
  totalPlanned,
  totalActual,
  totalVariance,
  incomeLines,
  totalCollected,
  reserveFundOpening,
  reserveFundContributions,
  reserveFundClosing,
  netPosition,
}: BudgetExecutionPDFProps): React.ReactElement<DocumentProps> {
  // Group categories by group field
  const grouped = new Map<string | null, BudgetExecutionCategoryLine[]>();
  for (const line of categoryLines) {
    const key = line.isSystem ? null : (line.group ?? "");
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(line);
  }

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={styles.condoName}>{condominiumName}</Text>
            {condominiumNif && (
              <Text style={styles.condoAddress}>NIF: {condominiumNif}</Text>
            )}
            <Text style={styles.condoAddress}>{condominiumAddress}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.reportTitle}>
              Budget Execution Report / Relatório de Execução
            </Text>
            <Text style={styles.condoAddress}>
              Fiscal Year / Ano Fiscal: {fiscalYear}
            </Text>
            <Text style={styles.generatedDate}>
              Generated / Gerado: {generatedDate}
            </Text>
          </View>
        </View>

        {/* Expense Categories Section */}
        <Text style={styles.sectionHeader}>
          Expense Categories / Categorias de Despesa
        </Text>

        {categoryLines.length === 0 ? (
          <Text style={{ fontSize: 8, color: GREY, marginTop: 4 }}>
            No budget categories defined for this fiscal year.
          </Text>
        ) : (
          <>
            {/* Table header */}
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, styles.colName]}>
                Category
              </Text>
              <Text style={[styles.tableHeaderText, styles.colMoney]}>
                Planned
              </Text>
              <Text style={[styles.tableHeaderText, styles.colMoney]}>
                Actual
              </Text>
              <Text style={[styles.tableHeaderText, styles.colMoney]}>
                Variance
              </Text>
              <Text style={[styles.tableHeaderText, styles.colPercent]}>%</Text>
            </View>

            {/* Category rows */}
            {(() => {
              const rows: React.ReactElement[] = [];
              let rowIdx = 0;
              grouped.forEach((lines, groupKey) => {
                if (groupKey !== null && groupKey !== "") {
                  rows.push(
                    <View
                      key={`group-${groupKey}`}
                      style={styles.tableGroupHeader}
                    >
                      <Text style={[styles.tableGroupHeaderText, { flex: 1 }]}>
                        {groupKey}
                      </Text>
                    </View>,
                  );
                }
                for (const line of lines) {
                  const isAlt = rowIdx % 2 === 1;
                  const rowStyle = line.isSystem
                    ? styles.tableRowSystem
                    : isAlt
                      ? styles.tableRowAlt
                      : styles.tableRow;
                  const nameStyle = line.isSystem
                    ? styles.cellTextMuted
                    : styles.cellText;
                  rows.push(
                    <View key={line.name} style={rowStyle}>
                      <Text style={[nameStyle, styles.colName]}>
                        {line.isSystem ? `${line.name} (catch-all)` : line.name}
                      </Text>
                      <Text style={[styles.cellText, styles.colMoney]}>
                        {line.planned}
                      </Text>
                      <Text style={[styles.cellText, styles.colMoney]}>
                        {line.actual}
                      </Text>
                      <Text style={[styles.cellText, styles.colMoney]}>
                        {line.variance}
                      </Text>
                      <Text style={[styles.cellText, styles.colPercent]}>
                        {line.isSystem && Number(line.planned) === 0
                          ? "—"
                          : `${line.percentUsed.toFixed(1)}%`}
                      </Text>
                    </View>,
                  );
                  rowIdx++;
                }
              });
              return rows;
            })()}

            {/* Totals row */}
            <View style={styles.tableRowTotal}>
              <Text style={[styles.cellTextBold, styles.colName]}>Total</Text>
              <Text style={[styles.cellTextBold, styles.colMoney]}>
                {totalPlanned}
              </Text>
              <Text style={[styles.cellTextBold, styles.colMoney]}>
                {totalActual}
              </Text>
              <Text style={[styles.cellTextBold, styles.colMoney]}>
                {totalVariance}
              </Text>
              <Text style={[styles.cellText, styles.colPercent]}></Text>
            </View>
          </>
        )}

        {/* Income Section */}
        <Text style={styles.sectionHeader}>
          Income Summary / Resumo de Receitas
        </Text>
        <View style={styles.tableHeader}>
          <Text style={[styles.tableHeaderText, styles.colSource]}>
            Source / Fonte
          </Text>
          <Text style={[styles.tableHeaderText, styles.colIncome]}>
            Invoiced / Faturado
          </Text>
          <Text style={[styles.tableHeaderText, styles.colIncome]}>
            Collected / Cobrado
          </Text>
          <Text style={[styles.tableHeaderText, styles.colIncome]}>
            Outstanding / Em Dívida
          </Text>
        </View>
        {incomeLines.map((line, i) => (
          <View
            key={line.source}
            style={i % 2 === 0 ? styles.tableRow : styles.tableRowAlt}
          >
            <Text style={[styles.cellText, styles.colSource]}>
              {line.source}
            </Text>
            <Text style={[styles.cellText, styles.colIncome]}>
              {line.invoiced}
            </Text>
            <Text style={[styles.cellText, styles.colIncome]}>
              {line.collected}
            </Text>
            <Text style={[styles.cellText, styles.colIncome]}>
              {line.outstanding}
            </Text>
          </View>
        ))}
        <View style={styles.tableRowTotal}>
          <Text style={[styles.cellTextBold, styles.colSource]}>
            Total Collected
          </Text>
          <Text style={[styles.cellText, styles.colIncome]}></Text>
          <Text style={[styles.cellTextBold, styles.colIncome]}>
            {totalCollected}
          </Text>
          <Text style={[styles.cellText, styles.colIncome]}></Text>
        </View>

        {/* Reserve Fund Section */}
        <Text style={styles.sectionHeader}>
          Reserve Fund / Fundo de Reserva
        </Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>
            Opening Balance / Saldo Inicial
          </Text>
          <Text style={styles.summaryValue}>{reserveFundOpening}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>
            Contributions This Year / Contribuições no Ano
          </Text>
          <Text style={styles.summaryValue}>{reserveFundContributions}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Disbursements / Desembolsos</Text>
          <Text style={styles.summaryValue}>€ 0,00</Text>
        </View>
        <View
          style={[
            styles.summaryRow,
            { borderTopWidth: 0.5, borderTopColor: GREY, marginTop: 2 },
          ]}
        >
          <Text style={[styles.summaryLabel, { fontFamily: "Helvetica-Bold" }]}>
            Closing Balance / Saldo Final
          </Text>
          <Text style={[styles.summaryValue]}>{reserveFundClosing}</Text>
        </View>

        {/* Net Position */}
        <View style={styles.netPositionRow}>
          <Text style={styles.netPositionLabel}>
            Net Position / Posição Líquida
          </Text>
          <Text style={styles.netPositionValue}>{netPosition}</Text>
        </View>
      </Page>
    </Document>
  );
}

// ---------------------------------------------------------------------------
// Render helper
// ---------------------------------------------------------------------------

export async function renderBudgetExecutionToBuffer(
  props: BudgetExecutionPDFProps,
): Promise<Buffer> {
  return renderToBuffer(<BudgetExecutionPDF {...props} />);
}
