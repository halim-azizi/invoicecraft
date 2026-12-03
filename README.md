# InvoiceCraft — Free Freelance Invoice & Quote PDF Studio

A completely free, privacy-first, zero-watermark, zero-account web app for creating branded freelance invoices, quotes, and receipts with live A4 preview and crisp vector PDF export directly inside your browser.

## Features
- **Invoice, Quote & Receipt Modes**: Auto-prefixes document numbers (`INV-`, `QUO-`, `REC-`) and supports cloning past drafts with auto-incremented numbers.
- **Multi-Currency & Exact Totals**: `EUR`, `USD`, `GBP`, `CHF`, `MKD` with live Subtotal, Percentage/Flat Discount, Tax/VAT %, Additional Fee, and Grand Total Due.
- **Custom Branding & Default Profile**: Upload a local PNG/JPG logo, choose brand accent colors, and save your business & IBAN/SWIFT payment details locally as default.
- **Zero-Watermark Vector A4 PDF Export**: Generates clean, multi-page-safe, selectable-text A4 PDFs locally via `pdf-lib` plus clean `@media print` support and JSON backup/restore.

## Development & Build
```bash
npm install
npm run dev            # Local dev server (http://localhost:4204)
npm test               # Run Vitest unit suite
npm run build          # Production build -> dist/
npm run build:gh-pages # Production build for https://halim-azizi.github.io/invoicecraft/
```

## License
MIT ([LICENSE](LICENSE))
