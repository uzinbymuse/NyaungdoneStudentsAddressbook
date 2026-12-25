import { zipStore } from "./xlsx-mini";
import type { BookEntryLines } from "./book-entry";

export { buildEntryLines } from "./book-entry";
export type { BookEntryLines } from "./book-entry";

// Shared address-book layout data + a zero-dependency .docx writer so
// the admin can download an editable Word file of the B6 pocket book
// (same people, same order, same fields as the print page). A .docx
// is a ZIP of XML parts; we reuse the stored-ZIP writer from
// xlsx-mini instead of adding a dependency. Entry lines themselves
// live in book-entry.ts (pure, also used by the member Print Proof).

// Group consecutive items (already sorted) under a heading — region
// for domestic, country for international.
export function groupByHeading<T>(
  items: T[],
  headingOf: (item: T) => string
): { heading: string; items: T[] }[] {
  const groups: { heading: string; items: T[] }[] = [];
  for (const item of items) {
    const heading = headingOf(item);
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// .docx writer (B6 pocket book)
// ---------------------------------------------------------------------------

export interface BookGroup {
  heading: string;
  entries: BookEntryLines[];
  // Optional letter subheadings inside the group (region order).
  subgroups?: { heading: string; entries: BookEntryLines[] }[];
}

export interface AddressBookDocxInput {
  domesticGroups: BookGroup[];
  internationalGroups: BookGroup[];
  domesticCount: number;
  internationalCount: number;
  // Back-of-book name indexes (names only), in book order.
  indexes?: { title: string; groups: { heading: string; names: string[] }[] }[];
  logoPng?: Buffer | null;
}

const FONT = "Pyidaungsu";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface RunOpts {
  sizePt?: number;
  bold?: boolean;
  color?: string;
}

function run(text: string, opts: RunOpts = {}): string {
  const size = Math.round((opts.sizePt ?? 11) * 2); // half-points
  const rPr =
    `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/>` +
    (opts.bold ? "<w:b/><w:bCs/>" : "") +
    (opts.color ? `<w:color w:val="${opts.color}"/>` : "") +
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`;
  return `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

interface ParaOpts {
  align?: "center" | "left";
  spacingBeforePt?: number;
  spacingAfterPt?: number;
  lineMultiple?: number;
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  bottomBorder?: { color: string; sizeEighthsPt: number };
  styleId?: string;
}

function para(runsXml: string, opts: ParaOpts = {}): string {
  const parts: string[] = [];
  if (opts.styleId) parts.push(`<w:pStyle w:val="${opts.styleId}"/>`);
  if (opts.keepNext) parts.push("<w:keepNext/>");
  if (opts.keepLines) parts.push("<w:keepLines/>");
  if (opts.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  if (opts.bottomBorder) {
    parts.push(
      `<w:pBdr><w:bottom w:val="single" w:sz="${opts.bottomBorder.sizeEighthsPt}" w:space="4" w:color="${opts.bottomBorder.color}"/></w:pBdr>`
    );
  }
  const before = Math.round((opts.spacingBeforePt ?? 0) * 20);
  const after = Math.round((opts.spacingAfterPt ?? 0) * 20);
  const line = Math.round((opts.lineMultiple ?? 1.75) * 240);
  parts.push(
    `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`
  );
  if (opts.align) parts.push(`<w:jc w:val="${opts.align}"/>`);
  return `<w:p><w:pPr>${parts.join("")}</w:pPr>${runsXml}</w:p>`;
}

function logoParagraph(png: Buffer): string {
  // PNG IHDR: width/height are big-endian uint32 at bytes 16..24.
  let cx = 30 * 36000; // 30mm in EMU (36000 EMU per mm)
  let cy = cx;
  if (png.length > 24 && png.toString("ascii", 1, 4) === "PNG") {
    const w = png.readUInt32BE(16);
    const h = png.readUInt32BE(20);
    if (w > 0 && h > 0) cy = Math.round((cx * h) / w);
  }
  const drawing =
    `<w:r><w:drawing>` +
    `<wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="1" name="logo"/>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  return para(drawing, { align: "center", spacingAfterPt: 18 });
}

function entryParagraphs(e: BookEntryLines): string[] {
  const lines: { xml: string; opts: ParaOpts }[] = [];
  lines.push({
    xml:
      run("- ") +
      run(e.name, { sizePt: 12, bold: true }) +
      (e.detailLine ? run(` ${e.detailLine}`) : ""),
    opts: {},
  });
  if (e.monasteryLine) lines.push({ xml: run(e.monasteryLine), opts: {} });
  if (e.addressLine || e.phone) {
    lines.push({
      xml:
        (e.addressLine ? run(e.addressLine) : "") +
        (e.addressLine && e.phone ? run("၊ ") : "") +
        (e.phone ? run(`ဖုန်း: ${e.phone}`, { sizePt: 11.5, bold: true }) : ""),
      opts: {},
    });
  }

  return lines.map((l, i) => {
    const last = i === lines.length - 1;
    return para(l.xml, {
      ...l.opts,
      keepLines: true,
      keepNext: !last,
      spacingAfterPt: last ? 5 : 0,
      bottomBorder: last ? { color: "D6D3D1", sizeEighthsPt: 4 } : undefined,
    });
  });
}

function sectionXml(title: string, count: number, groups: BookGroup[]): string[] {
  const out: string[] = [];
  // Divider page.
  out.push(
    para(run(title, { sizePt: 19, bold: true }), {
      align: "center",
      pageBreakBefore: true,
      spacingBeforePt: 120,
      lineMultiple: 1.7,
    })
  );
  out.push(
    para(run(`(${count} ဦး)`, { sizePt: 12, color: "57534E" }), { align: "center" })
  );
  groups.forEach((g, gi) => {
    out.push(
      para(
        run(g.heading, { sizePt: 12.5, bold: true, color: "78350F" }) +
          run(`  (${g.entries.length} ဦး)`, { sizePt: 10, color: "78716C" }),
        {
          styleId: "Heading2",
          pageBreakBefore: gi === 0, // entries start on a fresh page after the divider
          spacingBeforePt: gi === 0 ? 0 : 10,
          spacingAfterPt: 2,
          keepNext: true,
          keepLines: true,
          bottomBorder: { color: "92400E", sizeEighthsPt: 12 },
        }
      )
    );
    if (g.subgroups && g.subgroups.length > 0) {
      for (const sub of g.subgroups) {
        out.push(
          para(
            run(sub.heading, { sizePt: 11, bold: true, color: "92400E" }) +
              run(`  (${sub.entries.length} ဦး)`, { sizePt: 9.5, color: "78716C" }),
            {
              spacingBeforePt: 8,
              spacingAfterPt: 2,
              keepNext: true,
              keepLines: true,
            }
          )
        );
        for (const e of sub.entries) out.push(...entryParagraphs(e));
      }
    } else {
      for (const e of g.entries) out.push(...entryParagraphs(e));
    }
  });
  return out;
}

export function buildAddressBookDocx(input: AddressBookDocxInput): Buffer {
  const total = input.domesticCount + input.internationalCount;
  const body: string[] = [];

  // Cover page.
  body.push(para("", { spacingBeforePt: 51 })); // ~18mm
  if (input.logoPng) body.push(logoParagraph(input.logoPng));
  body.push(
    para(run("ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက်", { sizePt: 20, bold: true }), {
      align: "center",
      lineMultiple: 1.7,
    })
  );
  body.push(
    para(run("ဗဟန်း-ညောင်တုန်းနွယ်ဖွား လိပ်စာစာအုပ်", { sizePt: 17, bold: true }), {
      align: "center",
      spacingBeforePt: 14,
      lineMultiple: 1.7,
    })
  );
  body.push(
    para(
      run(`ပြည်တွင်း ${input.domesticCount} ဦး · ပြည်ပ ${input.internationalCount} ဦး`, {
        sizePt: 11.5,
        color: "57534E",
      }),
      { align: "center", spacingBeforePt: 12 }
    )
  );
  body.push(
    para(run(`စုစုပေါင်း ${total} ဦး`, { sizePt: 11.5, color: "57534E" }), { align: "center" })
  );
  body.push(
    para(run("(ဗဟန်း-ညောင်တုန်းနွယ်ဖွားအတွက်သာ)", { sizePt: 10.5, color: "78716C" }), {
      align: "center",
      spacingBeforePt: 28,
    })
  );

  body.push(...sectionXml("အပိုင်း (၁) — ပြည်တွင်း", input.domesticCount, input.domesticGroups));
  body.push(...sectionXml("အပိုင်း (၂) — ပြည်ပ", input.internationalCount, input.internationalGroups));
  for (const index of input.indexes ?? []) {
    body.push(
      para(run(index.title, { sizePt: 15, bold: true }), {
        align: "center",
        pageBreakBefore: true,
        lineMultiple: 1.7,
      })
    );
    for (const g of index.groups) {
      body.push(
        para(
          run(g.heading, { sizePt: 11.5, bold: true, color: "78350F" }) +
            run(`  (${g.names.length} ဦး)`, { sizePt: 9.5, color: "78716C" }),
          {
            styleId: "Heading2",
            spacingBeforePt: 10,
            spacingAfterPt: 2,
            keepNext: true,
            keepLines: true,
            bottomBorder: { color: "92400E", sizeEighthsPt: 6 },
          }
        )
      );
      body.push(
        para(run(g.names.join("၊ "), { sizePt: 10.5 }), { lineMultiple: 1.9 })
      );
    }
  }

  // Closing note: suggestions to the admin.
  body.push(
    para(
      run(
        "Web စာရင်း (သို့) Print လိပ်စာစာအုပ်အတွက် အကြံပေးရန်၊ လိုအပ်ချက် အသိပေးရန် ရှိပါက Admin ထံ Telegram @upanna သို့ ဆက်သွယ်ပေးပါ။",
        { sizePt: 11, color: "44403C" }
      ),
      { align: "center", pageBreakBefore: true, spacingBeforePt: 156, lineMultiple: 1.9 }
    )
  );

  // B6 trim 125 × 176 mm; margins match the print page
  // (top 11mm, sides 12mm, bottom 13mm). Twips: 1mm ≈ 56.69.
  // titlePg: cover gets no header/footer, so the watermark and page
  // number start from the second page.
  const sectPr =
    `<w:sectPr>` +
    `<w:headerReference w:type="even" r:id="rIdHeaderEven"/>` +
    `<w:headerReference w:type="default" r:id="rIdHeader"/>` +
    `<w:footerReference w:type="default" r:id="rIdFooter"/>` +
    `<w:pgSz w:w="7087" w:h="9979"/>` +
    `<w:pgMar w:top="624" w:right="680" w:bottom="737" w:left="680" w:header="340" w:footer="340" w:gutter="0"/>` +
    `<w:titlePg/>` +
    `</w:sectPr>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>${body.join("")}${sectPr}</w:body></w:document>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr>` +
    `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}" w:eastAsia="${FONT}"/>` +
    `<w:sz w:val="22"/><w:szCs w:val="22"/>` +
    `</w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="420" w:lineRule="auto"/></w:pPr></w:pPrDefault>` +
    `</w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
    `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>` +
    `<w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>` +
    `</w:styles>`;

  const footerXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:color w:val="78716C"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>` +
    `<w:fldChar w:fldCharType="begin"/></w:r>` +
    `<w:r><w:rPr><w:color w:val="78716C"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>` +
    `<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>` +
    `<w:r><w:rPr><w:color w:val="78716C"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>` +
    `<w:fldChar w:fldCharType="end"/></w:r>` +
    `</w:p></w:ftr>`;

  // Running head by page parity, like a bound book: even (left/
  // verso) pages carry ပတ္တမြားရတုအထိမ်းအအမှတ် at the left, odd
  // (right/recto) pages carry ဗဟန်း-ညောင်တုန်းနွယ်ဖွားများ at the
  // right. Needs evenAndOddHeaders in settings.xml. The watermark
  // is a VML picture shape behind the text, centered, washed out
  // with Word's gain/blacklevel preset — only when the logo is
  // available.
  let watermarkPict = "";
  if (input.logoPng) {
    const widthPt = Math.round(78 * 2.83465); // 78mm
    let heightPt = widthPt;
    const png = input.logoPng;
    if (png.length > 24 && png.toString("ascii", 1, 4) === "PNG") {
      const w = png.readUInt32BE(16);
      const h = png.readUInt32BE(20);
      if (w > 0 && h > 0) heightPt = Math.round((widthPt * h) / w);
    }
    watermarkPict =
      `<w:p><w:r><w:pict>` +
      `<v:shape id="Watermark" o:spid="_x0000_s2049" type="#_x0000_t75" ` +
      `style="position:absolute;left:0;top:0;width:${widthPt}pt;height:${heightPt}pt;` +
      `z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;` +
      `mso-position-vertical:center;mso-position-vertical-relative:margin">` +
      `<v:imagedata r:id="rIdWatermark" o:title="logo" gain="19661f" blacklevel="22938f"/>` +
      `</v:shape>` +
      `</w:pict></w:r></w:p>`;
  }
  const headerRun = (text: string) =>
    `<w:r><w:rPr><w:color w:val="78716C"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>` +
    `<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const headerPart = (align: "left" | "right", text: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:v="urn:schemas-microsoft-com:vml" ` +
    `xmlns:o="urn:schemas-microsoft-com:office:office">` +
    `<w:p><w:pPr><w:jc w:val="${align}"/>` +
    `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    headerRun(text) +
    `</w:p>` +
    watermarkPict +
    `</w:hdr>`;
  // Default header = odd (right) pages; even header = left pages.
  const headerXml = headerPart("right", "ဗဟန်း-ညောင်တုန်းနွယ်ဖွားများ");
  const headerEvenXml = headerPart("left", "ပတ္တမြားရတုအထိမ်းအအမှတ်");
  const settingsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:evenAndOddHeaders/>` +
    `</w:settings>`;

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    (input.logoPng ? `<Default Extension="png" ContentType="image/png"/>` : "") +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>` +
    `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>` +
    `<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>` +
    `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>` +
    `</Types>`;

  const rootRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>` +
    `<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>` +
    `<Relationship Id="rIdHeaderEven" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>` +
    `<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>` +
    (input.logoPng
      ? `<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>`
      : "") +
    `</Relationships>`;

  const headerRels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdWatermark" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>` +
    `</Relationships>`;

  const files: Array<{ path: string; data: Buffer }> = [
    { path: "[Content_Types].xml", data: Buffer.from(contentTypes, "utf8") },
    { path: "_rels/.rels", data: Buffer.from(rootRels, "utf8") },
    { path: "word/document.xml", data: Buffer.from(documentXml, "utf8") },
    { path: "word/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    { path: "word/footer1.xml", data: Buffer.from(footerXml, "utf8") },
    { path: "word/header1.xml", data: Buffer.from(headerXml, "utf8") },
    { path: "word/header2.xml", data: Buffer.from(headerEvenXml, "utf8") },
    { path: "word/settings.xml", data: Buffer.from(settingsXml, "utf8") },
    { path: "word/_rels/document.xml.rels", data: Buffer.from(docRels, "utf8") },
  ];
  if (input.logoPng) {
    files.push({ path: "word/media/logo.png", data: input.logoPng });
    files.push({ path: "word/_rels/header1.xml.rels", data: Buffer.from(headerRels, "utf8") });
    files.push({ path: "word/_rels/header2.xml.rels", data: Buffer.from(headerRels, "utf8") });
  }

  return zipStore(files);
}
