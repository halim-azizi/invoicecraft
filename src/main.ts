import './styles.css';
import {
  ACCENT_SWATCHES,
  CURRENCIES,
  CurrencyCode,
  InvoiceDocKind,
  InvoiceDocument,
  calculateInvoiceTotals,
  createDefaultInvoice,
  deleteSavedInvoice,
  formatMoney,
  incrementInvoiceNumber,
  loadDefaultSender,
  loadSavedInvoices,
  loadTheme,
  saveDefaultSender,
  saveInvoiceDraft,
  saveTheme,
} from './invoice-model';
import { generateInvoicePdfBytes } from './invoice-pdf';

type TabMode = 'editor' | 'saved';

interface AppState {
  tab: TabMode;
  theme: 'dark' | 'light';
  doc: InvoiceDocument;
  saved: InvoiceDocument[];
  isExporting: boolean;
}

const state: AppState = {
  tab: 'editor',
  theme: loadTheme(),
  doc: createDefaultInvoice(loadDefaultSender()),
  saved: loadSavedInvoices(),
  isExporting: false,
};

let toastTimer: number | null = null;

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg: string): void {
  const existing = document.getElementById('ic-toast-el');
  if (existing) {
    existing.textContent = msg;
  } else {
    const el = document.createElement('div');
    el.id = 'ic-toast-el';
    el.className = 'ic-toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
  }
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    document.getElementById('ic-toast-el')?.remove();
  }, 2400);
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderA4PreviewHtml(): string {
  const d = state.doc;
  const totals = calculateInvoiceTotals(d);
  const acc = esc(d.accentColor || '#0d9488');

  return `
    <div class="ic-a4-sheet" data-testid="a4-preview">
      <div class="ic-a4-stripe" style="background: ${acc};"></div>
      <div class="ic-a4-body">
        <div class="ic-a4-top">
          <div class="ic-a4-sender-wrap">
            ${d.sender.logoDataUrl ? `<img class="ic-a4-logo" src="${d.sender.logoDataUrl}" alt="Company logo" />` : ''}
            <div>
              <div style="font-size:15px;font-weight:800;">${esc(d.sender.name || 'Your Business Name')}</div>
              <div style="color:#64748b;font-size:11.5px;white-space:pre-line;margin-top:3px;">${esc(d.sender.address)}</div>
              <div style="color:#64748b;font-size:11.5px;">${esc([d.sender.email, d.sender.phone].filter(Boolean).join(' · '))}</div>
              ${d.sender.taxId ? `<div style="color:#64748b;font-size:11px;">Tax / VAT ID: ${esc(d.sender.taxId)}</div>` : ''}
            </div>
          </div>
          <div>
            <div class="ic-a4-doc-kind" style="color:${acc};">${esc(d.kind)}</div>
            <div class="ic-a4-doc-num"># ${esc(d.number || '001')}</div>
          </div>
        </div>

        <div class="ic-a4-parties">
          <div>
            <div style="font-size:10px;font-weight:800;letter-spacing:0.06em;color:${acc};margin-bottom:4px;">BILL TO</div>
            ${d.clientCompany ? `<div style="font-weight:800;font-size:13px;">${esc(d.clientCompany)}</div>` : ''}
            ${d.clientName ? `<div style="font-weight:${d.clientCompany ? '500' : '800'};">${esc(d.clientName)}</div>` : ''}
            <div style="color:#64748b;font-size:11.5px;white-space:pre-line;">${esc(d.clientAddress)}</div>
            ${d.clientEmail ? `<div style="color:#64748b;font-size:11.5px;">${esc(d.clientEmail)}</div>` : ''}
            ${d.clientTaxId ? `<div style="color:#64748b;font-size:11px;">Tax / VAT ID: ${esc(d.clientTaxId)}</div>` : ''}
          </div>
          <div class="ic-a4-meta-box">
            <div class="ic-a4-meta-row"><span style="color:#64748b;">Issue Date</span><strong>${esc(d.issueDate || '-')}</strong></div>
            <div class="ic-a4-meta-row"><span style="color:#64748b;">Due Date</span><strong>${esc(d.dueDate || '-')}</strong></div>
            <div class="ic-a4-meta-row"><span style="color:#64748b;">Currency</span><strong>${esc(d.currency)}</strong></div>
          </div>
        </div>

        <table class="ic-a4-table">
          <thead>
            <tr style="background:${acc};">
              <th>Description</th>
              <th class="num">Qty</th>
              <th class="num">Rate</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${d.items
              .map(
                (item) => `
              <tr>
                <td>${esc(item.description || 'Item')}</td>
                <td class="num">${item.quantity}</td>
                <td class="num">${esc(formatMoney(item.unitPrice, d.currency))}</td>
                <td class="num"><strong>${esc(formatMoney(item.quantity * item.unitPrice, d.currency))}</strong></td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>

        <div class="ic-a4-bottom">
          <div style="flex:1;max-width:250px;">
            ${
              d.sender.paymentDetails.trim()
                ? `<div style="font-size:10px;font-weight:800;letter-spacing:0.06em;color:${acc};margin-bottom:4px;">PAYMENT DETAILS</div>
                   <div style="font-size:11px;color:#475569;white-space:pre-wrap;">${esc(d.sender.paymentDetails)}</div>`
                : ''
            }
          </div>
          <div class="ic-a4-totals">
            <div class="ic-a4-tot-row"><span>Subtotal</span><strong>${esc(formatMoney(totals.subtotal, d.currency))}</strong></div>
            ${
              totals.discountAmount > 0
                ? `<div class="ic-a4-tot-row"><span>Discount${d.discountMode === 'percent' ? ` (${d.discountValue}%)` : ''}</span><strong>-${esc(formatMoney(totals.discountAmount, d.currency))}</strong></div>`
                : ''
            }
            ${
              totals.taxAmount > 0
                ? `<div class="ic-a4-tot-row"><span>Tax / VAT (${d.taxRatePercent}%)</span><strong>${esc(formatMoney(totals.taxAmount, d.currency))}</strong></div>`
                : ''
            }
            ${
              totals.shippingAmount > 0
                ? `<div class="ic-a4-tot-row"><span>Additional Fee</span><strong>${esc(formatMoney(totals.shippingAmount, d.currency))}</strong></div>`
                : ''
            }
            <div class="ic-a4-tot-grand" style="background:${acc};" data-testid="preview-grand-total">
              <span>TOTAL DUE</span>
              <span>${esc(formatMoney(totals.grandTotal, d.currency))}</span>
            </div>
          </div>
        </div>

        ${
          d.notes.trim()
            ? `<div class="ic-a4-notes"><div style="font-size:10px;font-weight:800;letter-spacing:0.06em;color:${acc};margin-bottom:4px;">NOTES &amp; TERMS</div>${esc(d.notes)}</div>`
            : ''
        }
      </div>
    </div>`;
}

function updatePreviewOnly(): void {
  const host = document.getElementById('ic-preview-host');
  if (host) host.innerHTML = renderA4PreviewHtml();
  state.doc.items.forEach((item) => {
    const amtEl = document.getElementById(`amt-${item.id}`);
    if (amtEl) amtEl.textContent = formatMoney(item.quantity * item.unitPrice, state.doc.currency);
  });
}

function renderEditorView(): string {
  const d = state.doc;
  return `
    <div class="ic-workspace">
      <div class="ic-editor-col">
        <!-- Document & Brand -->
        <section class="ic-card">
          <h2 class="ic-card-title">
            <span>1. Document &amp; Branding</span>
            <button type="button" class="ic-btn ic-btn--sm" id="ic-new-btn">New Blank</button>
          </h2>
          <div class="ic-grid-3">
            <div class="ic-field">
              <label for="d-kind">Document Type</label>
              <select id="d-kind" class="ic-select" data-doc-field="kind">
                <option value="INVOICE" ${d.kind === 'INVOICE' ? 'selected' : ''}>Invoice</option>
                <option value="QUOTE" ${d.kind === 'QUOTE' ? 'selected' : ''}>Quote / Estimate</option>
                <option value="RECEIPT" ${d.kind === 'RECEIPT' ? 'selected' : ''}>Receipt</option>
              </select>
            </div>
            <div class="ic-field">
              <label for="d-num">Number</label>
              <input id="d-num" type="text" class="ic-input" data-doc-field="number" data-testid="invoice-number-input" value="${esc(d.number)}" />
            </div>
            <div class="ic-field">
              <label for="d-cur">Currency</label>
              <select id="d-cur" class="ic-select" data-doc-field="currency" data-testid="currency-select">
                ${(Object.keys(CURRENCIES) as CurrencyCode[])
                  .map(
                    (c) => `<option value="${c}" ${d.currency === c ? 'selected' : ''}>${CURRENCIES[c].label}</option>`,
                  )
                  .join('')}
              </select>
            </div>
            <div class="ic-field">
              <label for="d-issue">Issue Date</label>
              <input id="d-issue" type="date" class="ic-input" data-doc-field="issueDate" value="${esc(d.issueDate)}" />
            </div>
            <div class="ic-field">
              <label for="d-due">Due Date</label>
              <input id="d-due" type="date" class="ic-input" data-doc-field="dueDate" value="${esc(d.dueDate)}" />
            </div>
            <div class="ic-field">
              <label>Accent Color</label>
              <div class="ic-swatches">
                ${ACCENT_SWATCHES.map(
                  (sw) =>
                    `<button type="button" class="ic-swatch ${d.accentColor === sw.hex ? 'active' : ''}" data-accent="${sw.hex}" title="${sw.name}" aria-label="${sw.name}" style="background:${sw.hex}"></button>`,
                ).join('')}
                <input type="color" id="d-accent-picker" value="${esc(d.accentColor)}" aria-label="Custom accent color" style="width:28px;height:28px;border:none;background:none;cursor:pointer;" />
              </div>
            </div>
          </div>
          <div class="ic-actions" style="margin-top:12px;">
            <button type="button" class="ic-btn ic-btn--sm" id="ic-upload-logo-btn">Upload Logo (PNG/JPG)</button>
            <input type="file" id="ic-logo-input" class="sr-only" accept="image/png,image/jpeg" />
            ${
              d.sender.logoDataUrl
                ? `<button type="button" class="ic-btn ic-btn--sm ic-btn--danger" id="ic-remove-logo-btn">Remove Logo</button>`
                : ''
            }
          </div>
        </section>

        <!-- Sender / From -->
        <section class="ic-card">
          <h2 class="ic-card-title">
            <span>2. From (Your Business)</span>
            <button type="button" class="ic-btn ic-btn--sm" id="ic-save-sender-btn">Save as Default Profile</button>
          </h2>
          <div class="ic-grid-2">
            <div class="ic-field ic-field--full">
              <label for="s-name">Business / Your Name</label>
              <input id="s-name" type="text" class="ic-input" data-sender-field="name" value="${esc(d.sender.name)}" />
            </div>
            <div class="ic-field">
              <label for="s-email">Email</label>
              <input id="s-email" type="email" class="ic-input" data-sender-field="email" value="${esc(d.sender.email)}" />
            </div>
            <div class="ic-field">
              <label for="s-phone">Phone</label>
              <input id="s-phone" type="text" class="ic-input" data-sender-field="phone" value="${esc(d.sender.phone)}" />
            </div>
            <div class="ic-field">
              <label for="s-addr">Address</label>
              <input id="s-addr" type="text" class="ic-input" data-sender-field="address" value="${esc(d.sender.address)}" />
            </div>
            <div class="ic-field">
              <label for="s-tax">Tax / VAT ID (optional)</label>
              <input id="s-tax" type="text" class="ic-input" data-sender-field="taxId" value="${esc(d.sender.taxId)}" />
            </div>
            <div class="ic-field ic-field--full">
              <label for="s-pay">Bank / Payment Instructions (IBAN, SWIFT, PayPal)</label>
              <textarea id="s-pay" class="ic-textarea" data-sender-field="paymentDetails">${esc(d.sender.paymentDetails)}</textarea>
            </div>
          </div>
        </section>

        <!-- Client / Bill To -->
        <section class="ic-card">
          <h2 class="ic-card-title">3. Bill To (Client)</h2>
          <div class="ic-grid-2">
            <div class="ic-field">
              <label for="c-comp">Client Company</label>
              <input id="c-comp" type="text" class="ic-input" data-doc-field="clientCompany" value="${esc(d.clientCompany)}" />
            </div>
            <div class="ic-field">
              <label for="c-name">Contact Name</label>
              <input id="c-name" type="text" class="ic-input" data-doc-field="clientName" value="${esc(d.clientName)}" />
            </div>
            <div class="ic-field ic-field--full">
              <label for="c-addr">Client Address</label>
              <input id="c-addr" type="text" class="ic-input" data-doc-field="clientAddress" value="${esc(d.clientAddress)}" />
            </div>
            <div class="ic-field">
              <label for="c-email">Client Email</label>
              <input id="c-email" type="email" class="ic-input" data-doc-field="clientEmail" value="${esc(d.clientEmail)}" />
            </div>
            <div class="ic-field">
              <label for="c-tax">Client Tax / VAT ID</label>
              <input id="c-tax" type="text" class="ic-input" data-doc-field="clientTaxId" value="${esc(d.clientTaxId)}" />
            </div>
          </div>
        </section>

        <!-- Line Items & Totals -->
        <section class="ic-card">
          <h2 class="ic-card-title">
            <span>4. Line Items &amp; Tax</span>
            <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" id="ic-add-item-btn" data-testid="add-item-btn">+ Add Item</button>
          </h2>

          <div style="display:grid;grid-template-columns:minmax(0,1fr) 72px 92px 86px 32px;gap:8px;font-size:11px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">
            <span>Description</span><span style="text-align:right;">Qty</span><span style="text-align:right;">Rate</span><span style="text-align:right;">Amount</span><span></span>
          </div>

          ${d.items
            .map(
              (item) => `
            <div class="ic-item-row" data-item-id="${item.id}">
              <input type="text" class="ic-input" data-item-field="description" data-id="${item.id}" placeholder="Service or product description" value="${esc(item.description)}" />
              <input type="number" step="0.5" min="0" class="ic-input" style="text-align:right;" data-item-field="quantity" data-id="${item.id}" value="${item.quantity}" />
              <input type="number" step="0.01" min="0" class="ic-input" style="text-align:right;" data-item-field="unitPrice" data-id="${item.id}" value="${item.unitPrice}" />
              <div class="ic-item-amt" id="amt-${item.id}">${esc(formatMoney(item.quantity * item.unitPrice, d.currency))}</div>
              <button type="button" class="ic-btn ic-btn--sm ic-btn--danger" style="padding:6px;" data-remove-item="${item.id}" aria-label="Remove line item" ${d.items.length <= 1 ? 'disabled' : ''}>✕</button>
            </div>`,
            )
            .join('')}

          <div class="ic-grid-3" style="margin-top:14px;">
            <div class="ic-field">
              <label for="d-disc">Discount</label>
              <div style="display:flex;gap:6px;">
                <input id="d-disc" type="number" min="0" step="0.5" class="ic-input" data-doc-num="discountValue" value="${d.discountValue}" />
                <select class="ic-select" style="width:74px;" data-doc-field="discountMode" aria-label="Discount type">
                  <option value="percent" ${d.discountMode === 'percent' ? 'selected' : ''}>%</option>
                  <option value="fixed" ${d.discountMode === 'fixed' ? 'selected' : ''}>Flat</option>
                </select>
              </div>
            </div>
            <div class="ic-field">
              <label for="d-tax">Tax / VAT (%)</label>
              <input id="d-tax" type="number" min="0" max="100" step="0.5" class="ic-input" data-doc-num="taxRatePercent" data-testid="tax-rate-input" value="${d.taxRatePercent}" />
            </div>
            <div class="ic-field">
              <label for="d-ship">Additional Fee</label>
              <input id="d-ship" type="number" min="0" step="0.5" class="ic-input" data-doc-num="shippingAmount" value="${d.shippingAmount}" />
            </div>
          </div>

          <div class="ic-field" style="margin-top:12px;">
            <label for="d-notes">Notes &amp; Payment Terms</label>
            <textarea id="d-notes" class="ic-textarea" data-doc-field="notes">${esc(d.notes)}</textarea>
          </div>

          <div class="ic-actions" style="margin-top:12px;">
            <button type="button" class="ic-btn ic-btn--sm" id="ic-export-json-btn">Export JSON Backup</button>
            <button type="button" class="ic-btn ic-btn--sm" id="ic-import-json-btn">Import JSON</button>
            <input type="file" id="ic-json-input" class="sr-only" accept="application/json" />
          </div>
        </section>
      </div>

      <aside class="ic-preview-sticky">
        <div id="ic-preview-host">${renderA4PreviewHtml()}</div>
      </aside>
    </div>`;
}

function renderSavedView(): string {
  if (state.saved.length === 0) {
    return `
      <div class="ic-card" style="text-align:center;padding:48px 20px;">
        <h2 style="margin:0 0 8px;">No Saved Invoices Yet</h2>
        <p style="color:var(--text-muted);margin:0 0 16px;">Click <strong>Save Draft</strong> in the top bar to keep invoices &amp; quotes locally in your browser so you can clone them next month.</p>
        <button type="button" class="ic-btn ic-btn--primary" data-switch-tab="editor">Back to Editor</button>
      </div>`;
  }

  return `
    <div class="ic-saved-grid">
      ${state.saved
        .map((inv) => {
          const t = calculateInvoiceTotals(inv);
          return `
            <article class="ic-card" data-saved-id="${inv.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span style="font-weight:800;color:${esc(inv.accentColor)};font-size:12px;">${esc(inv.kind)} · #${esc(inv.number)}</span>
                <span style="font-size:11.5px;color:var(--text-muted);">${esc(inv.issueDate)}</span>
              </div>
              <div style="font-weight:700;font-size:15px;">${esc(inv.clientCompany || inv.clientName || 'Unnamed Client')}</div>
              <div style="font-size:18px;font-weight:800;margin:8px 0 14px;">${esc(formatMoney(t.grandTotal, inv.currency))}</div>
              <div class="ic-actions">
                <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-load-saved="${inv.id}">Open</button>
                <button type="button" class="ic-btn ic-btn--sm" data-clone-saved="${inv.id}">Clone Next #</button>
                <button type="button" class="ic-btn ic-btn--sm ic-btn--danger" data-del-saved="${inv.id}">Delete</button>
              </div>
            </article>`;
        })
        .join('')}
    </div>`;
}

function renderApp(): void {
  document.documentElement.setAttribute('data-theme', state.theme);
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <header class="ic-header">
      <div class="ic-header-inner">
        <a href="#top" class="ic-brand">
          <div class="ic-logo" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <path d="M14 2v6h6M8 13h8M8 17h5"/>
            </svg>
          </div>
          <div>
            <span class="ic-brand-title">InvoiceCraft</span>
            <span class="ic-brand-sub">Freelance Invoice, Quote &amp; Receipt Studio</span>
          </div>
        </a>

        <nav class="ic-tabs" aria-label="InvoiceCraft tabs">
          <button type="button" class="ic-tab ${state.tab === 'editor' ? 'active' : ''}" data-switch-tab="editor">Editor</button>
          <button type="button" class="ic-tab ${state.tab === 'saved' ? 'active' : ''}" data-switch-tab="saved" data-testid="tab-saved">Saved (${state.saved.length})</button>
        </nav>

        <div class="ic-actions">
          <button type="button" class="ic-btn ic-btn--sm" id="ic-save-draft-btn" data-testid="save-draft-btn">Save Draft</button>
          <button type="button" class="ic-btn ic-btn--sm" id="ic-print-btn">Print</button>
          <button type="button" class="ic-btn ic-btn--primary ic-btn--sm" id="ic-export-pdf-btn" data-testid="export-pdf-btn" ${state.isExporting ? 'disabled' : ''}>
            ${state.isExporting ? 'Generating PDF...' : 'Download A4 PDF'}
          </button>
          <button type="button" class="ic-btn ic-btn--icon" id="ic-theme-btn" aria-label="Toggle theme">
            ${state.theme === 'dark' ? '☀' : '☾'}
          </button>
          <a href="https://halim-azizi.github.io/#my-apps" class="ic-btn ic-btn--sm">← Portfolio</a>
        </div>
      </div>
    </header>

    <main class="ic-main">
      <div class="ic-privacy-bar">
        <div><strong>Zero Watermarks · 100% Local:</strong> Your client names, rates, and IBAN stay strictly inside your browser. Vector A4 PDFs generated locally via <code>pdf-lib</code>.</div>
        <div>Free &amp; Open Source · MIT</div>
      </div>

      ${state.tab === 'editor' ? renderEditorView() : renderSavedView()}
    </main>
  `;

  bindEvents();
}

function bindEvents(): void {
  document.getElementById('ic-theme-btn')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveTheme(state.theme);
    renderApp();
  });

  document.querySelectorAll<HTMLElement>('[data-switch-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.getAttribute('data-switch-tab') as TabMode;
      renderApp();
    });
  });

  document.getElementById('ic-save-draft-btn')?.addEventListener('click', () => {
    state.saved = saveInvoiceDraft(state.doc);
    renderApp();
    showToast(`Saved ${state.doc.kind} #${state.doc.number} locally.`);
  });

  document.getElementById('ic-print-btn')?.addEventListener('click', () => window.print());

  document.getElementById('ic-export-pdf-btn')?.addEventListener('click', async () => {
    state.isExporting = true;
    renderApp();
    try {
      const pdfBytes = await generateInvoicePdfBytes(state.doc);
      const slug = `${state.doc.kind.toLowerCase()}-${state.doc.number || 'draft'}`.replace(
        /[^a-zA-Z0-9._-]/g,
        '-',
      );
      downloadBlob(new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' }), `${slug}.pdf`);
      showToast(`Exported crisp A4 PDF (${slug}.pdf)!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      state.isExporting = false;
      renderApp();
    }
  });

  document.getElementById('ic-new-btn')?.addEventListener('click', () => {
    state.doc = createDefaultInvoice(loadDefaultSender());
    renderApp();
    showToast('Started a fresh invoice.');
  });

  // Doc fields
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-doc-field]').forEach((el) => {
    const key = el.getAttribute('data-doc-field') as keyof InvoiceDocument;
    const handler = () => {
      (state.doc as unknown as Record<string, unknown>)[key] = el.value;
      if (key === 'kind') {
        const prefix =
          (el.value as InvoiceDocKind) === 'QUOTE'
            ? 'QUO'
            : (el.value as InvoiceDocKind) === 'RECEIPT'
              ? 'REC'
              : 'INV';
        state.doc.number = state.doc.number.replace(/^(INV|QUO|REC)/i, prefix);
        renderApp();
      } else if (key === 'currency' || key === 'discountMode') {
        renderApp();
      } else {
        updatePreviewOnly();
      }
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });

  document.querySelectorAll<HTMLInputElement>('[data-doc-num]').forEach((el) => {
    const key = el.getAttribute('data-doc-num') as 'discountValue' | 'taxRatePercent' | 'shippingAmount';
    el.addEventListener('input', () => {
      state.doc[key] = Math.max(0, Number(el.value) || 0);
      updatePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-sender-field]').forEach((el) => {
    const key = el.getAttribute('data-sender-field') as keyof InvoiceDocument['sender'];
    el.addEventListener('input', () => {
      (state.doc.sender as unknown as Record<string, unknown>)[key] = el.value;
      updatePreviewOnly();
    });
  });

  document.getElementById('ic-save-sender-btn')?.addEventListener('click', () => {
    saveDefaultSender(state.doc.sender);
    showToast('Saved your business profile as default for future invoices!');
  });

  document.querySelectorAll<HTMLElement>('[data-accent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.doc.accentColor = btn.getAttribute('data-accent') || '#0d9488';
      renderApp();
    });
  });

  (document.getElementById('d-accent-picker') as HTMLInputElement | null)?.addEventListener('input', (e) => {
    state.doc.accentColor = (e.target as HTMLInputElement).value;
    updatePreviewOnly();
  });

  const logoInput = document.getElementById('ic-logo-input') as HTMLInputElement | null;
  document.getElementById('ic-upload-logo-btn')?.addEventListener('click', () => logoInput?.click());
  logoInput?.addEventListener('change', () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.doc.sender.logoDataUrl = String(reader.result || '');
      renderApp();
      showToast('Logo added to invoice & PDF!');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('ic-remove-logo-btn')?.addEventListener('click', () => {
    state.doc.sender.logoDataUrl = null;
    renderApp();
  });

  // Line items
  document.getElementById('ic-add-item-btn')?.addEventListener('click', () => {
    state.doc.items.push({
      id: `li_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      description: '',
      quantity: 1,
      unitPrice: 0,
    });
    renderApp();
  });

  document.querySelectorAll<HTMLInputElement>('[data-item-field]').forEach((el) => {
    const id = el.getAttribute('data-id');
    const field = el.getAttribute('data-item-field') as 'description' | 'quantity' | 'unitPrice';
    el.addEventListener('input', () => {
      const target = state.doc.items.find((i) => i.id === id);
      if (!target) return;
      if (field === 'description') {
        target.description = el.value;
      } else {
        target[field] = Math.max(0, Number(el.value) || 0);
      }
      updatePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-remove-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-remove-item');
      if (state.doc.items.length <= 1) return;
      state.doc.items = state.doc.items.filter((i) => i.id !== id);
      renderApp();
    });
  });

  // JSON Backup / Restore
  document.getElementById('ic-export-json-btn')?.addEventListener('click', () => {
    downloadBlob(
      new Blob([JSON.stringify(state.doc, null, 2)], { type: 'application/json' }),
      `${state.doc.number || 'invoice'}.json`,
    );
    showToast('Exported JSON invoice backup.');
  });

  const jsonInput = document.getElementById('ic-json-input') as HTMLInputElement | null;
  document.getElementById('ic-import-json-btn')?.addEventListener('click', () => jsonInput?.click());
  jsonInput?.addEventListener('change', async () => {
    const f = jsonInput.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as InvoiceDocument;
      if (!parsed.items || !Array.isArray(parsed.items)) throw new Error('Invalid invoice JSON.');
      state.doc = parsed;
      renderApp();
      showToast(`Imported invoice #${parsed.number}.`);
    } catch {
      showToast('Could not import JSON — invalid invoice format.');
    }
    jsonInput.value = '';
  });

  // Saved invoices actions
  document.querySelectorAll<HTMLElement>('[data-load-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = state.saved.find((s) => s.id === btn.getAttribute('data-load-saved'));
      if (!found) return;
      state.doc = JSON.parse(JSON.stringify(found)) as InvoiceDocument;
      state.tab = 'editor';
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-clone-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = state.saved.find((s) => s.id === btn.getAttribute('data-clone-saved'));
      if (!found) return;
      const cloned = JSON.parse(JSON.stringify(found)) as InvoiceDocument;
      cloned.id = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      cloned.number = incrementInvoiceNumber(cloned.number);
      cloned.issueDate = new Date().toISOString().slice(0, 10);
      state.doc = cloned;
      state.tab = 'editor';
      renderApp();
      showToast(`Cloned as #${cloned.number}.`);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-del-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.saved = deleteSavedInvoice(btn.getAttribute('data-del-saved') || '');
      renderApp();
      showToast('Deleted saved draft.');
    });
  });
}

renderApp();
