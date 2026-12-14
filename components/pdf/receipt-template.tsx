/**
 * PDF Receipt Template
 *
 * Uses @react-pdf/renderer to produce a professionally formatted payment receipt
 * following Portuguese condominium conventions (bilingual PT/EN labels, A4 format,
 * Helvetica font, minimal navy/black colour scheme).
 *
 * Exports:
 *  - ReceiptPDF        — React component for use with renderToStream / renderToBuffer
 *  - renderReceiptToBuffer — async helper that returns a Node.js Buffer (for email attachments)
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

export interface ReceiptCharge {
  description: string;
  /** e.g. "Mar 2026" */
  period: string;
  /** formatted, e.g. "€ 450,00" */
  amount: string;
}

export interface ReceiptPDFProps {
  receiptNumber: string;
  condominiumName: string;
  condominiumAddress: string;
  condominiumNif?: string;
  unitIdentifier: string;
  ownerName: string;
  ownerNif?: string;
  charges: ReceiptCharge[];
  /** formatted, e.g. "€ 900,00" */
  totalAmount: string;
  /** e.g. "Transferência Bancária / Bank Transfer" */
  paymentMethod: string;
  /** e.g. "22 de março de 2026" */
  paymentDate: string;
  registeredBy: string;
  /** e.g. "22/03/2026" */
  emissionDate: string;
}

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

const NAVY = "#1e3a5f";
const BLACK = "#000000";
const GREY = "#444444";
const RULE_COLOR = "#cccccc";

const FONT_FAMILY = "Helvetica";
const FONT_FAMILY_BOLD = "Helvetica-Bold";

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_FAMILY,
    fontSize: 10,
    color: BLACK,
    paddingTop: 40,
    paddingBottom: 40,
    paddingLeft: 48,
    paddingRight: 48,
    backgroundColor: "#ffffff",
  },

  // ── Header ────────────────────────────────────────────────────────────────
  headerSection: {
    marginBottom: 16,
  },
  condoName: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 16,
    color: NAVY,
    marginBottom: 3,
  },
  condoAddress: {
    fontSize: 10,
    color: GREY,
    marginBottom: 2,
  },
  condoNif: {
    fontSize: 10,
    color: GREY,
  },

  // ── Divider ───────────────────────────────────────────────────────────────
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: RULE_COLOR,
    borderBottomStyle: "solid",
    marginTop: 10,
    marginBottom: 10,
  },

  // ── Receipt title ─────────────────────────────────────────────────────────
  titleSection: {
    marginBottom: 4,
  },
  receiptTitle: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 13,
    color: NAVY,
    marginBottom: 4,
  },
  receiptNumber: {
    fontSize: 11,
    color: BLACK,
  },

  // ── Unit / Owner info ─────────────────────────────────────────────────────
  infoSection: {
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  infoLabel: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 10,
    color: BLACK,
    width: 140,
  },
  infoValue: {
    fontSize: 10,
    color: BLACK,
    flex: 1,
  },

  // ── Line items table ──────────────────────────────────────────────────────
  tableSection: {
    marginBottom: 4,
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: RULE_COLOR,
    borderBottomStyle: "solid",
    paddingBottom: 4,
    marginBottom: 4,
  },
  tableHeaderDescription: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 10,
    color: BLACK,
    flex: 3,
  },
  tableHeaderPeriod: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 10,
    color: BLACK,
    flex: 2,
    textAlign: "center",
  },
  tableHeaderAmount: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 10,
    color: BLACK,
    flex: 2,
    textAlign: "right",
  },
  tableRow: {
    flexDirection: "row",
    marginBottom: 3,
  },
  tableRowDescription: {
    fontSize: 10,
    color: BLACK,
    flex: 3,
  },
  tableRowPeriod: {
    fontSize: 10,
    color: BLACK,
    flex: 2,
    textAlign: "center",
  },
  tableRowAmount: {
    fontSize: 10,
    color: BLACK,
    flex: 2,
    textAlign: "right",
  },
  totalRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: RULE_COLOR,
    borderTopStyle: "solid",
    marginTop: 4,
    paddingTop: 4,
  },
  totalLabel: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 11,
    color: BLACK,
    flex: 5,
    textAlign: "right",
    paddingRight: 8,
  },
  totalAmount: {
    fontFamily: FONT_FAMILY_BOLD,
    fontSize: 11,
    color: BLACK,
    flex: 2,
    textAlign: "right",
  },

  // ── Payment info ──────────────────────────────────────────────────────────
  paymentSection: {
    marginBottom: 4,
  },

  // ── Footer ────────────────────────────────────────────────────────────────
  footerSection: {
    marginTop: 4,
  },
});

// ---------------------------------------------------------------------------
// ReceiptPDF component
// ---------------------------------------------------------------------------

export function ReceiptPDF(
  props: ReceiptPDFProps,
): React.ReactElement<DocumentProps> {
  const {
    receiptNumber,
    condominiumName,
    condominiumAddress,
    condominiumNif,
    unitIdentifier,
    ownerName,
    ownerNif,
    charges,
    totalAmount,
    paymentMethod,
    paymentDate,
    registeredBy,
    emissionDate,
  } = props;

  return (
    <Document
      title={`Recibo ${receiptNumber}`}
      author={condominiumName}
      subject="Recibo de Pagamento / Payment Receipt"
      creator="CondoClaude"
      producer="CondoClaude"
      language="pt"
    >
      <Page size="A4" style={styles.page}>
        {/* ── Header: Condominium info ─────────────────────────────────── */}
        <View style={styles.headerSection}>
          <Text style={styles.condoName}>{condominiumName}</Text>
          <Text style={styles.condoAddress}>{condominiumAddress}</Text>
          {condominiumNif ? (
            <Text style={styles.condoNif}>NIF: {condominiumNif}</Text>
          ) : null}
        </View>

        <View style={styles.divider} />

        {/* ── Receipt title & number ───────────────────────────────────── */}
        <View style={styles.titleSection}>
          <Text style={styles.receiptTitle}>
            RECIBO DE PAGAMENTO / PAYMENT RECEIPT
          </Text>
          <Text style={styles.receiptNumber}>Nº {receiptNumber}</Text>
        </View>

        <View style={styles.divider} />

        {/* ── Unit / Owner info ────────────────────────────────────────── */}
        <View style={styles.infoSection}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Fração / Unit:</Text>
            <Text style={styles.infoValue}>{unitIdentifier}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Proprietário / Owner:</Text>
            <Text style={styles.infoValue}>{ownerName}</Text>
          </View>
          {ownerNif ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>NIF:</Text>
              <Text style={styles.infoValue}>{ownerNif}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.divider} />

        {/* ── Line items table ─────────────────────────────────────────── */}
        <View style={styles.tableSection}>
          {/* Table header */}
          <View style={styles.tableHeader}>
            <Text style={styles.tableHeaderDescription}>
              Descrição / Description
            </Text>
            <Text style={styles.tableHeaderPeriod}>Período / Period</Text>
            <Text style={styles.tableHeaderAmount}>Valor / Amount</Text>
          </View>

          {/* Table rows */}
          {charges.map((charge, index) => (
            <View key={index} style={styles.tableRow}>
              <Text style={styles.tableRowDescription}>
                {charge.description}
              </Text>
              <Text style={styles.tableRowPeriod}>{charge.period}</Text>
              <Text style={styles.tableRowAmount}>{charge.amount}</Text>
            </View>
          ))}

          {/* Total row */}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total:</Text>
            <Text style={styles.totalAmount}>{totalAmount}</Text>
          </View>
        </View>

        <View style={styles.divider} />

        {/* ── Payment method & date ────────────────────────────────────── */}
        <View style={styles.paymentSection}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Método / Method:</Text>
            <Text style={styles.infoValue}>{paymentMethod}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Data / Date:</Text>
            <Text style={styles.infoValue}>{paymentDate}</Text>
          </View>
        </View>

        <View style={styles.divider} />

        {/* ── Footer ──────────────────────────────────────────────────── */}
        <View style={styles.footerSection}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Registado por / Registered by:</Text>
            <Text style={styles.infoValue}>{registeredBy}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>
              Data de emissão / Emission date:
            </Text>
            <Text style={styles.infoValue}>{emissionDate}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

// ---------------------------------------------------------------------------
// renderReceiptToBuffer — for email attachments (Issue #58)
// ---------------------------------------------------------------------------

/**
 * Render the receipt PDF into a Node.js Buffer.
 * Use this when you need the PDF as a binary attachment (e.g. for Resend).
 */
export async function renderReceiptToBuffer(
  props: ReceiptPDFProps,
): Promise<Buffer> {
  return renderToBuffer(<ReceiptPDF {...props} />);
}
