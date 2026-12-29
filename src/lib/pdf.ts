const PAGE_WIDTH_PT = 841.89
const PAGE_HEIGHT_PT = 595.28
const MARGIN_PT = 28.35

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

export function buildA4LandscapePdf(jpeg: Uint8Array, imageWidth: number, imageHeight: number): Blob {
  const maxW = PAGE_WIDTH_PT - MARGIN_PT * 2
  const maxH = PAGE_HEIGHT_PT - MARGIN_PT * 2
  const scale = Math.min(maxW / imageWidth, maxH / imageHeight)
  const drawW = imageWidth * scale
  const drawH = imageHeight * scale
  const x = (PAGE_WIDTH_PT - drawW) / 2
  const y = (PAGE_HEIGHT_PT - drawH) / 2
  const content = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im0 Do\nQ\n`

  const objects: Uint8Array[] = [
    encode('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    encode('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    encode(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${PAGE_HEIGHT_PT}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>\nendobj\n`,
    ),
    encode(`4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`),
    concat([
      encode(
        `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      ),
      jpeg,
      encode('\nendstream\nendobj\n'),
    ]),
  ]

  const header = encode('%PDF-1.4\n')
  const offsets = [0]
  let cursor = header.length
  for (const object of objects) {
    offsets.push(cursor)
    cursor += object.length
  }
  const xrefStart = cursor
  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF',
    '',
  ].join('\n')

  const bytes = concat([header, ...objects, encode(xref)])
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'application/pdf' })
}

export const A4_LANDSCAPE_PAGE = {
  widthPt: PAGE_WIDTH_PT,
  heightPt: PAGE_HEIGHT_PT,
} as const
