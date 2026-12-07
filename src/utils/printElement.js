/**
 * Print ONLY a specific visible DOM element (Receipt, Quotation, Invoice,
 * Return Voucher, Barcode Labels, Shift Z-Report, or Business Report)
 * inside an isolated hidden iframe — never printing the sidebar, top bar,
 * modal backdrop, or surrounding application chrome.
 */
export function printElement(selectorOrEl, options = {}) {
  const {
    title = 'Fringe Business System',
    fontFamily = '',
    headerHtml = '',
    pageMargin = '12mm'
  } = options

  const target =
    typeof selectorOrEl === 'string'
      ? document.querySelector(selectorOrEl)
      : selectorOrEl

  if (!target) {
    window.print()
    return
  }

  // Clone element and remove any explicit .no-print children
  const clone = target.cloneNode(true)
  clone.querySelectorAll('.no-print, button, .pane-toolbar input').forEach((node) => {
    node.remove()
  })

  // Collect all active stylesheets and <style> tags (preserving Vue scoped styles)
  const styleMarkup = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join('\n')

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.visibility = 'hidden'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(`<!DOCTYPE html>
<html data-theme="light">
<head>
  <meta charset="utf-8" />
  <title>${String(title).replace(/</g, '&lt;')}</title>
  ${styleMarkup}
  <style>
    @page {
      margin: ${pageMargin};
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #0f172a !important;
      height: auto !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      ${fontFamily ? `font-family: ${fontFamily} !important;` : ''}
    }
    ${fontFamily ? `body * { font-family: ${fontFamily} !important; }` : ''}
    .print-isolated-root {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #0f172a !important;
      overflow: visible !important;
      box-shadow: none !important;
      border: none !important;
    }
    .print-isolated-root .printable-sheet,
    .print-isolated-root .printable-receipt,
    .print-isolated-root .report-body,
    .print-isolated-root .z-receipt {
      padding: 0 !important;
      margin: 0 !important;
      overflow: visible !important;
      max-height: none !important;
      height: auto !important;
      box-shadow: none !important;
      background: #ffffff !important;
      color: #0f172a !important;
    }
    .print-doc-header {
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 2px solid #0f172a;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .print-doc-header h1 {
      margin: 0;
      font-size: 16pt;
      font-weight: 800;
      color: #0f172a;
    }
    .print-doc-header p {
      margin: 3px 0 0;
      font-size: 9.5pt;
      color: #475569;
    }
    .print-doc-meta {
      text-align: right;
      font-size: 8.5pt;
      color: #475569;
    }
    .no-print {
      display: none !important;
    }
    table {
      page-break-inside: auto;
    }
    tr {
      page-break-inside: avoid;
      page-break-after: auto;
    }
  </style>
</head>
<body data-theme="light">
  <div class="print-isolated-root" data-theme="light">
    ${headerHtml}
    ${clone.outerHTML}
  </div>
</body>
</html>`)
  doc.close()

  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe)
        }
      }, 1000)
    }
  }

  // Wait briefly for styles/fonts to settle before opening the print dialog
  setTimeout(triggerPrint, 220)
}

