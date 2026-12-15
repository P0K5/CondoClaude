/**
 * PDF Balance Sheet Template
 *
 * Uses @react-pdf/renderer to produce a professionally formatted balance sheet
 * report in A4 landscape format, following Portuguese condominium conventions.
 *
 * Mirrors the style of receipt-template.tsx (Helvetica, navy/black colour scheme).
 *
 * Exports:
 *  - BalanceSheetPDF              — React component for use with renderToStream
 *  - renderBalanceSheetToBuffer   — async helper returning a Node.js Buffer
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

export interface BalanceSheetRevenueLineProps {
  label: string;
  /** formatted, e.g. "€ 27.000,00" or "+€ 120,00" or "−€ 45,00" */
  amount: string;
}

export interface BalanceSheetExpenseLineProps {
  category: string;
  amount: string;
}

export interface BalanceSheetPDFProps {
  condominiumName: string;
  condominiumAddress: string;
  condominiumNif?: string;
  /** e.g. "January to December 2026" */
  periodLabel: string;
  /** e.g. "2026-04-29" */
  generatedDate: string;
  revenueLines: BalanceSheetRevenueLineProps[];
  totalRevenue: string;
  expenseLines: BalanceSheetExpenseLineProps[];
  totalExpenses: string;
  netBalance: string;
  reserveFundBalance: string;
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

const NAVY = "#1e3a5f";
const BLACK = "#000000";
const GREY = "#444444";
const RULE_COLOR = "#cccccc";
const SECTION_BG = "#f5f7fa";

const FONT_FAMILY = "Helvetica";
const FONT_FAMILY_BOLD = "Helvetica-Bold";

// ---------------------------------------------------------------------------
// Styles (A4 landscape)
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_FAMILY,
    fontSize: 9,
    color: BLACK,
    paddingTop: 36,
    paddingBottom: 36,
    paddingLeft: 48,
    paddingRight: 48,
    backgroundColor: "#ffffff",
  },

  // ── Header ────────────────────────────────────────────────────────────────
  headerSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerLeft: {
    flex: 1,
  },
  headerRight: {
    alignItems: "flex-end",
  },
  condoName: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 14,
    color: NAVY,
    marginBottom: 2,
  },
  condoAddress: {
    fontSize: 9,
    color: GREY,
    marginBottom: 1,
  },
  condoNif: {
    fontSize: 9,
    color: GREY,
  },
  reportTitle: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 12,
    color: NAVY,
    marginBottom: 2,
    textAlign: "right",
  },
  reportPeriod: {
    fontSize: 9,
    color: GREY,
    textAlign: "right",
    marginBottom: 1,
  },
  reportGenerated: {
    fontSize: 8,
    color: GREY,
    textAlign: "right",
  },

  // ── Divider ───────────────────────────────────────────────────────────────
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: RULE_COLOR,
    borderBottomStyle: "solid",
    marginTop: 8,
    marginBottom: 8,
  },
  thickDivider: {
    borderBottomWidth: 2,
    borderBottomColor: NAVY,
    borderBottomStyle: "solid",
    marginTop: 8,
    marginBottom: 8,
  },

  // ── Two-column layout ──────────────────────────────────────────────────────
  twoColumn: {
    flexDirection: "row",
    gap: 24,
  },
  column: {
    flex: 1,
  },

  // ── Section heading ────────────────────────────────────────────────────────
  sectionHeading: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 9,
    color: NAVY,
    backgroundColor: SECTION_BG,
    paddingVertical: 3,
    paddingHorizontal: 4,
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },

  // ── Line item row ──────────────────────────────────────────────────────────
  lineRow: {
    flexDirection: "row",
    marginBottom: 2,
    paddingHorizontal: 4,
  },
  lineLabel: {
    fontSize: 9,
    color: BLACK,
    flex: 1,
  },
  lineAmount: {
    fontSize: 9,
    color: BLACK,
    textAlign: "right",
    minWidth: 80,
  },

  // ── Subtotal row ───────────────────────────────────────────────────────────
  subtotalRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: RULE_COLOR,
    borderTopStyle: "solid",
    marginTop: 3,
    paddingTop: 3,
    paddingHorizontal: 4,
    marginBottom: 2,
  },
  subtotalLabel: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 9,
    color: BLACK,
    flex: 1,
  },
  subtotalAmount: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 9,
    color: BLACK,
    textAlign: "right",
    minWidth: 80,
  },

  // ── Net balance section (bottom) ───────────────────────────────────────────
  netBalanceSection: {
    marginTop: 8,
    backgroundColor: SECTION_BG,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  netBalanceRow: {
    flexDirection: "row",
    marginBottom: 3,
  },
  netBalanceLabel: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 11,
    color: NAVY,
    flex: 1,
  },
  netBalanceAmount: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 11,
    color: NAVY,
    textAlign: "right",
    minWidth: 100,
  },
  reserveFundLabel: {
    fontSize: 9,
    color: GREY,
    flex: 1,
  },
  reserveFundAmount: {
    fontSize: 9,
    color: GREY,
    textAlign: "right",
    minWidth: 100,
  },

  // ── Footer ────────────────────────────────────────────────────────────────
  footer: {
    position: "absolute",
    bottom: 20,
    left: 48,
    right: 48,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: {
    fontSize: 7,
    color: GREY,
  },
});

// ---------------------------------------------------------------------------
// BalanceSheetPDF component
// ---------------------------------------------------------------------------

export function BalanceSheetPDF(
  props: BalanceSheetPDFProps,
): React.ReactElement<DocumentProps> {
  const {
    condominiumName,
    condominiumAddress,
    condominiumNif,
    periodLabel,
    generatedDate,
    revenueLines,
    totalRevenue,
    expenseLines,
    totalExpenses,
    netBalance,
    reserveFundBalance,
  } = props;

  return (
    <Document
      title={`Balance Sheet — ${periodLabel}`}
      author={condominiumName}
      subject="Balance Sheet / Balanço Financeiro"
      creator="CondoClaude"
      producer="CondoClaude"
      language="pt"
    >
      <Page size="A4" orientation="landscape" style={styles.page}>
        {/* ── Header ──────────────────────────────────────────────────────── */}
        <View style={styles.headerSection}>
          <View style={styles.headerLeft}>
            <Text style={styles.condoName}>{condominiumName}</Text>
            <Text style={styles.condoAddress}>{condominiumAddress}</Text>
            {condominiumNif ? (
              <Text style={styles.condoNif}>NIF: {condominiumNif}</Text>
            ) : null}
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.reportTitle}>
              BALANÇO FINANCEIRO / BALANCE SHEET
            </Text>
            <Text style={styles.reportPeriod}>{periodLabel}</Text>
            <Text style={styles.reportGenerated}>
              Gerado em / Generated: {generatedDate}
            </Text>
          </View>
        </View>

        <View style={styles.thickDivider} />

        {/* ── Two-column layout: Revenue | Expenses ───────────────────────── */}
        <View style={styles.twoColumn}>
          {/* ── REVENUE column ──────────────────────────────────────────── */}
          <View style={styles.column}>
            <Text style={styles.sectionHeading}>Receitas / Revenue</Text>

            {revenueLines.map((line, index) => (
              <View key={index} style={styles.lineRow}>
                <Text style={styles.lineLabel}>{line.label}</Text>
                <Text style={styles.lineAmount}>{line.amount}</Text>
              </View>
            ))}

            <View style={styles.subtotalRow}>
              <Text style={styles.subtotalLabel}>
                Total Receitas / Total Revenue
              </Text>
              <Text style={styles.subtotalAmount}>{totalRevenue}</Text>
            </View>
          </View>

          {/* ── EXPENSES column ─────────────────────────────────────────── */}
          <View style={styles.column}>
            <Text style={styles.sectionHeading}>Despesas / Expenses</Text>

            {expenseLines.map((line, index) => (
              <View key={index} style={styles.lineRow}>
                <Text style={styles.lineLabel}>{line.category}</Text>
                <Text style={styles.lineAmount}>{line.amount}</Text>
              </View>
            ))}

            <View style={styles.subtotalRow}>
              <Text style={styles.subtotalLabel}>
                Total Despesas / Total Expenses
              </Text>
              <Text style={styles.subtotalAmount}>{totalExpenses}</Text>
            </View>
          </View>
        </View>

        <View style={styles.divider} />

        {/* ── Net balance + reserve fund ───────────────────────────────────── */}
        <View style={styles.netBalanceSection}>
          <View style={styles.netBalanceRow}>
            <Text style={styles.netBalanceLabel}>
              Saldo Líquido / Net Balance
            </Text>
            <Text style={styles.netBalanceAmount}>{netBalance}</Text>
          </View>
          <View style={styles.netBalanceRow}>
            <Text style={styles.reserveFundLabel}>
              Fundo de Reserva / Reserve Fund Balance
            </Text>
            <Text style={styles.reserveFundAmount}>{reserveFundBalance}</Text>
          </View>
        </View>

        {/* ── Footer ──────────────────────────────────────────────────────── */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            CondoClaude — Gestão de Condomínios
          </Text>
          <Text style={styles.footerText}>{generatedDate}</Text>
        </View>
      </Page>
    </Document>
  );
}

// ---------------------------------------------------------------------------
// renderBalanceSheetToBuffer
// ---------------------------------------------------------------------------

/**
 * Render the balance sheet PDF into a Node.js Buffer.
 */
export async function renderBalanceSheetToBuffer(
  props: BalanceSheetPDFProps,
): Promise<Buffer> {
  return renderToBuffer(<BalanceSheetPDF {...props} />);
}
