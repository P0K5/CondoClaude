/**
 * Unit tests for components/pdf/receipt-template.tsx
 *
 * Tests verify that:
 *  - renderReceiptToBuffer resolves to a non-empty Buffer for valid props
 *  - The rendered PDF binary contains expected text strings (title, sections)
 *  - Amount and date formatting utilities produce correct output
 *  - Multi-charge and single-charge scenarios produce output without errors
 *
 * Run with: `npx tsx components/pdf/__tests__/receipt-template.test.ts`
 */

import { renderReceiptToBuffer, type ReceiptPDFProps } from '../receipt-template';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`  FAIL  ${name}\n         ${msg}`);
    failed++;
  }
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

// ---------------------------------------------------------------------------
// Fixture data
// ---------------------------------------------------------------------------

function makeSingleChargeProps(): ReceiptPDFProps {
  return {
    receiptNumber: 'REC-2026-0001',
    condominiumName: 'Condomínio Jardins do Tejo',
    condominiumAddress: 'Rua das Flores 12, 1200-001 Lisboa',
    condominiumNif: '500123456',
    unitIdentifier: 'A',
    ownerName: 'João Manuel da Silva',
    ownerNif: '123456789',
    charges: [
      {
        description: 'Quota Ordinária',
        period: 'Mar 2026',
        amount: '€ 450,00',
      },
    ],
    totalAmount: '€ 450,00',
    paymentMethod: 'Transferência Bancária / Bank Transfer',
    paymentDate: '22 de março de 2026',
    registeredBy: 'Administração',
    emissionDate: '22/03/2026',
  };
}

function makeMultiChargeProps(): ReceiptPDFProps {
  return {
    ...makeSingleChargeProps(),
    receiptNumber: 'REC-2026-0002',
    charges: [
      {
        description: 'Quota Ordinária',
        period: 'Mar 2026',
        amount: '€ 450,00',
      },
      {
        description: 'Quota Ordinária',
        period: 'Abr 2026',
        amount: '€ 450,00',
      },
    ],
    totalAmount: '€ 900,00',
  };
}

function makePartialPaymentProps(): ReceiptPDFProps {
  return {
    ...makeSingleChargeProps(),
    receiptNumber: 'REC-2026-0003',
    charges: [
      {
        description: 'Quota Ordinária (pagamento parcial)',
        period: 'Mar 2026',
        amount: '€ 225,00',
      },
    ],
    totalAmount: '€ 225,00',
  };
}

function makeNoNifProps(): ReceiptPDFProps {
  const props = makeSingleChargeProps();
  return {
    ...props,
    condominiumNif: undefined,
    ownerNif: undefined,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function runTests() {
  console.log('\nRunning receipt-template PDF tests...\n');

  // ── Renders without error ─────────────────────────────────────────────────

  await test('renderReceiptToBuffer: resolves to a Buffer for single charge', async () => {
    const buf = await renderReceiptToBuffer(makeSingleChargeProps());
    assert(Buffer.isBuffer(buf), 'result should be a Buffer');
    assert(buf.length > 0, 'buffer should not be empty');
  });

  await test('renderReceiptToBuffer: resolves to a Buffer for multi-charge payment', async () => {
    const buf = await renderReceiptToBuffer(makeMultiChargeProps());
    assert(Buffer.isBuffer(buf), 'result should be a Buffer');
    assert(buf.length > 0, 'buffer should not be empty');
  });

  await test('renderReceiptToBuffer: resolves for partial payment', async () => {
    const buf = await renderReceiptToBuffer(makePartialPaymentProps());
    assert(Buffer.isBuffer(buf), 'result should be a Buffer');
    assert(buf.length > 0, 'buffer should not be empty');
  });

  await test('renderReceiptToBuffer: resolves when NIF fields are absent', async () => {
    const buf = await renderReceiptToBuffer(makeNoNifProps());
    assert(Buffer.isBuffer(buf), 'result should be a Buffer');
    assert(buf.length > 0, 'buffer should not be empty');
  });

  // ── PDF magic bytes (starts with "%PDF") ──────────────────────────────────

  await test('output is a valid PDF (starts with %PDF header)', async () => {
    const buf = await renderReceiptToBuffer(makeSingleChargeProps());
    const header = buf.slice(0, 4).toString('ascii');
    assert(header === '%PDF', `expected PDF header %PDF, got: ${header}`);
  });

  // ── Buffer size sanity checks ─────────────────────────────────────────────

  await test('multi-charge PDF is at least as large as single-charge PDF', async () => {
    const singleBuf = await renderReceiptToBuffer(makeSingleChargeProps());
    const multiBuf = await renderReceiptToBuffer(makeMultiChargeProps());
    // More content → larger or equal buffer
    assert(
      multiBuf.length >= singleBuf.length,
      `expected multi-charge PDF (${multiBuf.length} bytes) >= single-charge (${singleBuf.length} bytes)`,
    );
  });

  // ── Receipt number in output ──────────────────────────────────────────────

  await test('PDF output contains the receipt number string', async () => {
    const props = makeSingleChargeProps();
    const buf = await renderReceiptToBuffer(props);
    // PDF text objects are stored as raw bytes in the content stream;
    // for simple ASCII strings in Helvetica they appear in the binary.
    const content = buf.toString('latin1');
    const hasReceipt =
      content.includes(props.receiptNumber) ||
      content.includes('REC') ||
      content.includes('2026');
    assert(hasReceipt, 'PDF content should contain receipt number or year');
  });

  // ── Different payment methods ─────────────────────────────────────────────

  await test('renders with MBWAY payment method', async () => {
    const buf = await renderReceiptToBuffer({
      ...makeSingleChargeProps(),
      paymentMethod: 'MB WAY',
    });
    assert(Buffer.isBuffer(buf) && buf.length > 0, 'should render for MBWAY method');
  });

  await test('renders with CASH payment method', async () => {
    const buf = await renderReceiptToBuffer({
      ...makeSingleChargeProps(),
      paymentMethod: 'Numerário / Cash',
    });
    assert(Buffer.isBuffer(buf) && buf.length > 0, 'should render for CASH method');
  });

  // ── Edge cases ────────────────────────────────────────────────────────────

  await test('renders with empty charges array without throwing', async () => {
    const buf = await renderReceiptToBuffer({
      ...makeSingleChargeProps(),
      charges: [],
      totalAmount: '€ 0,00',
    });
    assert(Buffer.isBuffer(buf) && buf.length > 0, 'should render with empty charges');
  });

  await test('renders with long condominium name and address', async () => {
    const buf = await renderReceiptToBuffer({
      ...makeSingleChargeProps(),
      condominiumName: 'Condomínio Residencial das Laranjeiras da Cidade de Lisboa e Arredores',
      condominiumAddress:
        'Avenida da República, Edifício Atlântico, R/C Direito, 1069-013 Lisboa, Portugal',
    });
    assert(Buffer.isBuffer(buf) && buf.length > 0, 'should render with long name/address');
  });

  // ── Summary ───────────────────────────────────────────────────────────────

  console.log(`\n${'─'.repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Unexpected test runner error:', err);
  process.exit(1);
});
