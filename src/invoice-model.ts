export type InvoiceDocKind = 'INVOICE' | 'QUOTE' | 'RECEIPT';
export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'CHF' | 'MKD';
export type DiscountMode = 'percent' | 'fixed';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface SenderProfile {
  name: string;
  address: string;
  email: string;
  phone: string;
  taxId: string;
  paymentDetails: string;
  logoDataUrl: string | null;
}

export interface InvoiceDocument {
  id: string;
  kind: InvoiceDocKind;
  number: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  accentColor: string;
  sender: SenderProfile;
  clientName: string;
  clientCompany: string;
  clientAddress: string;
  clientEmail: string;
  clientTaxId: string;
  items: InvoiceLineItem[];
  discountMode: DiscountMode;
  discountValue: number;
  taxRatePercent: number;
  shippingAmount: number;
  notes: string;
  updatedAt: number;
}

export interface InvoiceTotals {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  shippingAmount: number;
  grandTotal: number;
}

export const CURRENCIES: Record<CurrencyCode, { symbol: string; label: string; pdfPrefix: string }> = {
  EUR: { symbol: '€', label: 'EUR (€)', pdfPrefix: 'EUR ' },
  USD: { symbol: '$', label: 'USD ($)', pdfPrefix: '$' },
  GBP: { symbol: '£', label: 'GBP (£)', pdfPrefix: 'GBP ' },
  CHF: { symbol: 'CHF ', label: 'CHF', pdfPrefix: 'CHF ' },
  MKD: { symbol: 'MKD ', label: 'MKD', pdfPrefix: 'MKD ' },
};

export const ACCENT_SWATCHES = [
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Royal Blue', hex: '#1d4ed8' },
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Slate', hex: '#0f172a' },
  { name: 'Crimson', hex: '#be123c' },
];

function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function createDefaultInvoice(savedSender?: SenderProfile | null): InvoiceDocument {
  const year = new Date().getFullYear();
  return {
    id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'INVOICE',
    number: `INV-${year}-001`,
    issueDate: todayIso(0),
    dueDate: todayIso(14),
    currency: 'EUR',
    accentColor: '#0d9488',
    sender: savedSender
      ? { ...savedSender }
      : {
          name: 'Halim Azizi Software Engineering',
          address: 'Tetovo, North Macedonia',
          email: 'halimazizi111@hotmail.com',
          phone: '+389 72 652 113',
          taxId: '',
          paymentDetails: 'Bank Transfer (SEPA / SWIFT)\nIBAN: MK07 XXXX XXXX XXXX XXX\nReference: Include Invoice Number',
          logoDataUrl: null,
        },
    clientName: 'Alex Morgan',
    clientCompany: 'Acme Digital GmbH',
    clientAddress: 'Friedrichstrasse 114, 10117 Berlin, Germany',
    clientEmail: 'billing@acmedigital.example',
    clientTaxId: 'DE123456789',
    items: [
      {
        id: 'li_1',
        description: 'Senior Front-End & Angular Architecture Consulting (Sprint 1)',
        quantity: 40,
        unitPrice: 65,
      },
      {
        id: 'li_2',
        description: 'Automated Playwright E2E Suite & CI/CD Pipeline Setup',
        quantity: 12,
        unitPrice: 65,
      },
    ],
    discountMode: 'percent',
    discountValue: 0,
    taxRatePercent: 0,
    shippingAmount: 0,
    notes: 'Thank you for your business. Please remit payment within 14 days of the invoice date.',
    updatedAt: Date.now(),
  };
}

function roundMoney(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

export function calculateInvoiceTotals(doc: InvoiceDocument): InvoiceTotals {
  const subtotal = roundMoney(
    doc.items.reduce(
      (sum, item) => sum + Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.unitPrice) || 0),
      0,
    ),
  );

  const rawDiscount = Math.max(0, Number(doc.discountValue) || 0);
  const discountAmount = roundMoney(
    doc.discountMode === 'percent'
      ? Math.min(subtotal, subtotal * (Math.min(100, rawDiscount) / 100))
      : Math.min(subtotal, rawDiscount),
  );

  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  const taxRate = Math.max(0, Math.min(100, Number(doc.taxRatePercent) || 0));
  const taxAmount = roundMoney(taxableAmount * (taxRate / 100));
  const shippingAmount = roundMoney(Math.max(0, Number(doc.shippingAmount) || 0));
  const grandTotal = roundMoney(taxableAmount + taxAmount + shippingAmount);

  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxAmount,
    shippingAmount,
    grandTotal,
  };
}

export function formatMoney(amount: number, currency: CurrencyCode, forPdf = false): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const cfg = CURRENCIES[currency];
  if (forPdf) {
    return `${cfg.pdfPrefix}${formatted}`;
  }
  return `${cfg.symbol}${formatted}`;
}

export function incrementInvoiceNumber(current: string): string {
  const match = current.match(/^(.*?)(\d+)$/);
  if (!match) return `${current}-2`;
  const prefix = match[1];
  const numStr = match[2];
  const next = String(Number(numStr) + 1).padStart(numStr.length, '0');
  return `${prefix}${next}`;
}

const SENDER_KEY = 'invoicecraft.sender.v1';
const SAVED_KEY = 'invoicecraft.saved.v1';
const THEME_KEY = 'invoicecraft.theme.v1';

export function loadDefaultSender(): SenderProfile | null {
  try {
    const raw = localStorage.getItem(SENDER_KEY);
    return raw ? (JSON.parse(raw) as SenderProfile) : null;
  } catch {
    return null;
  }
}

export function saveDefaultSender(sender: SenderProfile): void {
  try {
    localStorage.setItem(SENDER_KEY, JSON.stringify(sender));
  } catch {
    // ignore quota errors
  }
}

export function loadSavedInvoices(): InvoiceDocument[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InvoiceDocument[]) : [];
  } catch {
    return [];
  }
}

export function saveInvoiceDraft(doc: InvoiceDocument): InvoiceDocument[] {
  const copy: InvoiceDocument = { ...doc, updatedAt: Date.now() };
  const next = [copy, ...loadSavedInvoices().filter((d) => d.id !== copy.id)].slice(0, 50);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteSavedInvoice(id: string): InvoiceDocument[] {
  const next = loadSavedInvoices().filter((d) => d.id !== id);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadTheme(): 'dark' | 'light' {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
