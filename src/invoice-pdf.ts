import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import {
  InvoiceDocument,
  calculateInvoiceTotals,
  formatMoney,
} from './invoice-model';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 46;

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Normalizes characters outside WinAnsi encoding so pdf-lib standard fonts never throw.
 */
function safePdfText(str: string): string {
  return str
    .replace(/\u20ac/g, 'EUR ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = safePdfText(text);
  const paragraphs = safe.split(/\r?\n/);
  const out: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        line = candidate;
      } else {
        if (line) out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out.length > 0 ? out : [''];
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; isPng: boolean } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);
  if (!match) return null;
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, isPng: match[1].toLowerCase().includes('png') };
}

/**
 * Generates a crisp, selectable-text, multi-page-safe A4 vector PDF invoice with zero watermarks.
 */
export async function generateInvoicePdfBytes(doc: InvoiceDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${doc.kind} ${doc.number}`);
  pdf.setAuthor(safePdfText(doc.sender.name || 'InvoiceCraft'));
  pdf.setCreator('InvoiceCraft');

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const accent = hexToRgb(doc.accentColor || '#0d9488');
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.39, 0.45, 0.54);
  const border = rgb(0.86, 0.89, 0.93);
  const softFill = rgb(0.96, 0.97, 0.99);

  let page: PDFPage = pdf.addPage([A4_WIDTH, A4_HEIGHT]);
  const contentW = A4_WIDTH - MARGIN_X * 2;

  // Top brand accent stripe
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 10,
    width: A4_WIDTH,
    height: 10,
    color: accent,
  });

  let y = A4_HEIGHT - 48;

  // Optional logo (top-left)
  let headerLeftTextX = MARGIN_X;
  if (doc.sender.logoDataUrl) {
    const parsedLogo = dataUrlToBytes(doc.sender.logoDataUrl);
    if (parsedLogo) {
      try {
        const embedded = parsedLogo.isPng
          ? await pdf.embedPng(parsedLogo.bytes)
          : await pdf.embedJpg(parsedLogo.bytes);
        const maxLogoH = 44;
        const maxLogoW = 120;
        const scale = Math.min(maxLogoW / embedded.width, maxLogoH / embedded.height, 1);
        const lw = embedded.width * scale;
        const lh = embedded.height * scale;
        page.drawImage(embedded, { x: MARGIN_X, y: y - lh + 14, width: lw, height: lh });
        headerLeftTextX = MARGIN_X + lw + 14;
      } catch {
        // Ignore invalid logo bytes safely
      }
    }
  }

  // Sender title on left, Document Type & Number right-aligned
  const senderTitle = safePdfText(doc.sender.name || 'Your Business Name');
  page.drawText(senderTitle, { x: headerLeftTextX, y, size: 15, font: bold, color: ink });

  const kindText = safePdfText(doc.kind);
  const kindW = bold.widthOfTextAtSize(kindText, 24);
  page.drawText(kindText, {
    x: A4_WIDTH - MARGIN_X - kindW,
    y: y - 2,
    size: 24,
    font: bold,
    color: accent,
  });

  const numLine = safePdfText(`# ${doc.number}`);
  const numW = bold.widthOfTextAtSize(numLine, 10.5);
  page.drawText(numLine, {
    x: A4_WIDTH - MARGIN_X - numW,
    y: y - 20,
    size: 10.5,
    font: bold,
    color: muted,
  });

  // Sender details
  let senderY = y - 18;
  const senderLines = [
    ...wrapText(doc.sender.address, regular, 9.5, 250),
    doc.sender.email,
    doc.sender.phone,
    doc.sender.taxId ? `Tax / VAT ID: ${doc.sender.taxId}` : '',
  ].filter((l) => l.trim().length > 0);

  for (const line of senderLines) {
    page.drawText(safePdfText(line), {
      x: headerLeftTextX,
      y: senderY,
      size: 9.5,
      font: regular,
      color: muted,
    });
    senderY -= 13;
  }

  y = Math.min(senderY, y - 54) - 18;

  // Divider line
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: A4_WIDTH - MARGIN_X, y },
    thickness: 1,
    color: border,
  });
  y -= 22;

  // Bill To (left) + Dates & Currency Box (right)
  const billStartY = y;
  page.drawText('BILL TO', { x: MARGIN_X, y, size: 8.5, font: bold, color: accent });
  y -= 15;
  if (doc.clientCompany.trim()) {
    page.drawText(safePdfText(doc.clientCompany), { x: MARGIN_X, y, size: 11.5, font: bold, color: ink });
    y -= 14;
  }
  if (doc.clientName.trim()) {
    page.drawText(safePdfText(doc.clientName), {
      x: MARGIN_X,
      y,
      size: 10.5,
      font: doc.clientCompany.trim() ? regular : bold,
      color: ink,
    });
    y -= 14;
  }
  const clientLines = [
    ...wrapText(doc.clientAddress, regular, 9.5, 260),
    doc.clientEmail,
    doc.clientTaxId ? `Tax / VAT ID: ${doc.clientTaxId}` : '',
  ].filter((l) => l.trim().length > 0);

  for (const line of clientLines) {
    page.drawText(safePdfText(line), { x: MARGIN_X, y, size: 9.5, font: regular, color: muted });
    y -= 13;
  }

  // Right metadata box
  const metaBoxW = 190;
  const metaBoxX = A4_WIDTH - MARGIN_X - metaBoxW;
  const metaBoxH = 66;
  page.drawRectangle({
    x: metaBoxX,
    y: billStartY - metaBoxH + 10,
    width: metaBoxW,
    height: metaBoxH,
    color: softFill,
    borderColor: border,
    borderWidth: 1,
  });

  const drawMetaRow = (label: string, val: string, rowY: number) => {
    page.drawText(label, { x: metaBoxX + 12, y: rowY, size: 9, font: bold, color: muted });
    const vText = safePdfText(val);
    const vW = regular.widthOfTextAtSize(vText, 9.5);
    page.drawText(vText, {
      x: metaBoxX + metaBoxW - 12 - vW,
      y: rowY,
      size: 9.5,
      font: bold,
      color: ink,
    });
  };

  drawMetaRow('Issue Date:', doc.issueDate || '-', billStartY - 8);
  drawMetaRow('Due Date:', doc.dueDate || '-', billStartY - 26);
  drawMetaRow('Currency:', doc.currency, billStartY - 44);

  y = Math.min(y, billStartY - metaBoxH) - 18;

  // Line Items Table Header
  const colDescX = MARGIN_X + 10;
  const colQtyRight = MARGIN_X + contentW - 180;
  const colRateRight = MARGIN_X + contentW - 95;
  const colAmtRight = MARGIN_X + contentW - 10;
  const descMaxW = colQtyRight - colDescX - 24;

  const drawTableHeader = (targetPage: PDFPage, headerY: number) => {
    targetPage.drawRectangle({
      x: MARGIN_X,
      y: headerY - 20,
      width: contentW,
      height: 24,
      color: accent,
    });
    const textY = headerY - 12;
    const white = rgb(1, 1, 1);
    targetPage.drawText('DESCRIPTION', { x: colDescX, y: textY, size: 8.5, font: bold, color: white });
    const qW = bold.widthOfTextAtSize('QTY', 8.5);
    targetPage.drawText('QTY', { x: colQtyRight - qW, y: textY, size: 8.5, font: bold, color: white });
    const rW = bold.widthOfTextAtSize('RATE', 8.5);
    targetPage.drawText('RATE', { x: colRateRight - rW, y: textY, size: 8.5, font: bold, color: white });
    const aW = bold.widthOfTextAtSize('AMOUNT', 8.5);
    targetPage.drawText('AMOUNT', { x: colAmtRight - aW, y: textY, size: 8.5, font: bold, color: white });
    return headerY - 28;
  };

  y = drawTableHeader(page, y);

  // Rows
  doc.items.forEach((item, idx) => {
    const descLines = wrapText(item.description || 'Item', regular, 9.5, descMaxW);
    const rowH = Math.max(22, descLines.length * 13 + 10);

    if (y - rowH < 120) {
      page = pdf.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - 50;
      y = drawTableHeader(page, y);
    }

    if (idx % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH + 6,
        width: contentW,
        height: rowH,
        color: softFill,
      });
    }

    let lineY = y - 10;
    for (const dl of descLines) {
      page.drawText(dl, { x: colDescX, y: lineY, size: 9.5, font: regular, color: ink });
      lineY -= 13;
    }

    const qtyStr = String(item.quantity);
    const rateStr = formatMoney(item.unitPrice, doc.currency, true);
    const amtStr = formatMoney(item.quantity * item.unitPrice, doc.currency, true);
    const numY = y - 10;

    page.drawText(qtyStr, {
      x: colQtyRight - regular.widthOfTextAtSize(qtyStr, 9.5),
      y: numY,
      size: 9.5,
      font: regular,
      color: ink,
    });
    page.drawText(rateStr, {
      x: colRateRight - regular.widthOfTextAtSize(rateStr, 9.5),
      y: numY,
      size: 9.5,
      font: regular,
      color: ink,
    });
    page.drawText(amtStr, {
      x: colAmtRight - bold.widthOfTextAtSize(amtStr, 9.5),
      y: numY,
      size: 9.5,
      font: bold,
      color: ink,
    });

    y -= rowH;
    page.drawLine({
      start: { x: MARGIN_X, y: y + 6 },
      end: { x: A4_WIDTH - MARGIN_X, y: y + 6 },
      thickness: 0.5,
      color: border,
    });
  });

  // Totals block
  const totals = calculateInvoiceTotals(doc);
  if (y < 190) {
    page = pdf.addPage([A4_WIDTH, A4_HEIGHT]);
    y = A4_HEIGHT - 60;
  }

  y -= 16;
  const totalsX = A4_WIDTH - MARGIN_X - 220;
  const totalsRight = A4_WIDTH - MARGIN_X - 10;

  const drawTotalRow = (label: string, val: string, isGrand = false) => {
    if (isGrand) {
      page.drawRectangle({
        x: totalsX - 8,
        y: y - 8,
        width: 228,
        height: 26,
        color: accent,
      });
      page.drawText(label, { x: totalsX, y: y + 1, size: 11, font: bold, color: rgb(1, 1, 1) });
      const w = bold.widthOfTextAtSize(val, 11.5);
      page.drawText(val, { x: totalsRight - w, y: y + 1, size: 11.5, font: bold, color: rgb(1, 1, 1) });
      y -= 30;
    } else {
      page.drawText(label, { x: totalsX, y, size: 9.5, font: regular, color: muted });
      const w = bold.widthOfTextAtSize(val, 9.5);
      page.drawText(val, { x: totalsRight - w, y, size: 9.5, font: bold, color: ink });
      y -= 16;
    }
  };

  const totalsStartY = y;
  drawTotalRow('Subtotal', formatMoney(totals.subtotal, doc.currency, true));
  if (totals.discountAmount > 0) {
    const discLabel =
      doc.discountMode === 'percent' ? `Discount (${doc.discountValue}%)` : 'Discount';
    drawTotalRow(discLabel, `-${formatMoney(totals.discountAmount, doc.currency, true)}`);
  }
  if (totals.taxAmount > 0) {
    drawTotalRow(`Tax / VAT (${doc.taxRatePercent}%)`, formatMoney(totals.taxAmount, doc.currency, true));
  }
  if (totals.shippingAmount > 0) {
    drawTotalRow('Additional Fee', formatMoney(totals.shippingAmount, doc.currency, true));
  }
  y -= 4;
  drawTotalRow('TOTAL DUE', formatMoney(totals.grandTotal, doc.currency, true), true);

  // Payment details on left aligned with totals
  let payY = totalsStartY;
  if (doc.sender.paymentDetails.trim()) {
    page.drawText('PAYMENT DETAILS', { x: MARGIN_X, y: payY, size: 8.5, font: bold, color: accent });
    payY -= 14;
    const payLines = wrapText(doc.sender.paymentDetails, regular, 9, 245);
    for (const pl of payLines) {
      page.drawText(pl, { x: MARGIN_X, y: payY, size: 9, font: regular, color: muted });
      payY -= 12.5;
    }
  }

  // Notes footer
  const notesYStart = Math.min(y, payY) - 18;
  if (doc.notes.trim() && notesYStart > 55) {
    page.drawLine({
      start: { x: MARGIN_X, y: notesYStart + 10 },
      end: { x: A4_WIDTH - MARGIN_X, y: notesYStart + 10 },
      thickness: 0.7,
      color: border,
    });
    page.drawText('NOTES & TERMS', { x: MARGIN_X, y: notesYStart - 4, size: 8.5, font: bold, color: accent });
    let ny = notesYStart - 18;
    const noteLines = wrapText(doc.notes, regular, 9, contentW);
    for (const nl of noteLines) {
      if (ny < 30) break;
      page.drawText(nl, { x: MARGIN_X, y: ny, size: 9, font: regular, color: muted });
      ny -= 12.5;
    }
  }

  return pdf.save();
}
