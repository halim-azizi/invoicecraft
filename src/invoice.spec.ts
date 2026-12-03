import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  calculateInvoiceTotals,
  createDefaultInvoice,
  formatMoney,
  incrementInvoiceNumber,
} from './invoice-model';
import { generateInvoicePdfBytes } from './invoice-pdf';

describe('InvoiceCraft math & numbering', () => {
  it('computes subtotal, percentage discount, VAT/tax, fee, and grand total accurately', () => {
    const doc = createDefaultInvoice();
    doc.items = [
      { id: '1', description: 'Design', quantity: 10, unitPrice: 100 }, // 1000
      { id: '2', description: 'Dev', quantity: 5, unitPrice: 80 }, // 400
    ];
    doc.discountMode = 'percent';
    doc.discountValue = 10; // -140 -> 1260
    doc.taxRatePercent = 18; // +226.80 -> 1486.80
    doc.shippingAmount = 13.2; // +13.20 -> 1500.00

    const totals = calculateInvoiceTotals(doc);
    expect(totals.subtotal).toBe(1400);
    expect(totals.discountAmount).toBe(140);
    expect(totals.taxableAmount).toBe(1260);
    expect(totals.taxAmount).toBe(226.8);
    expect(totals.grandTotal).toBe(1500);
  });

  it('increments padded invoice numbers and formats multi-currency labels', () => {
    expect(incrementInvoiceNumber('INV-2026-009')).toBe('INV-2026-010');
    expect(incrementInvoiceNumber('QUO-2026-001')).toBe('QUO-2026-002');
    expect(formatMoney(1250.5, 'EUR')).toBe('€1,250.50');
    expect(formatMoney(1250.5, 'USD', true)).toBe('$1,250.50');
  });

  it('generates a valid selectable-text A4 vector PDF with pdf-lib', async () => {
    const doc = createDefaultInvoice();
    doc.taxRatePercent = 18;
    const bytes = await generateInvoicePdfBytes(doc);
    expect(bytes.length).toBeGreaterThan(1500);

    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    const { width, height } = parsed.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
    expect(parsed.getTitle()).toContain(doc.number);
  });

  it('automatically paginates onto multiple A4 pages when many line items are added', async () => {
    const doc = createDefaultInvoice();
    doc.items = Array.from({ length: 32 }, (_, idx) => ({
      id: `item_${idx}`,
      description: `Consulting milestone #${idx + 1} with detailed deliverables`,
      quantity: 2,
      unitPrice: 75,
    }));
    const bytes = await generateInvoicePdfBytes(doc);
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(2);
  });
});
