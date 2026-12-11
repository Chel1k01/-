import PdfPrinter from "pdfmake";
import type { Content, Size, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";

export type ReportTable = {
  title: string;
  headers: string[];
  widths: number[];
  pdfWidths: Size[];
  rows: (string | number)[][];
};

const numbers = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const date = (value: string) => value.split("-").reverse().join(".");

function section(table: ReportTable): Content {
  const emptyCells = table.headers.slice(1).map(() => "");
  const title: TableCell[] = [
    { text: table.title, style: "section", border: [false, false, false, false], colSpan: table.headers.length }, ...emptyCells
  ];
  const header: TableCell[] = table.headers.map(text => ({ text, style: "tableHeading" }));
  const rows: TableCell[][] = table.rows.map(row => row.map(value => ({
    text: typeof value === "number" ? numbers.format(value) : /^\d{4}-\d{2}-\d{2}$/.test(value) ? date(value) : value,
    alignment: typeof value === "number" ? "right" : "left"
  })));
  if (!rows.length) rows.push([{ text: "Нет данных за период.", colSpan: header.length }, ...emptyCells]);
  return {
    margin: [0, 6, 0, 0],
    layout: {
      hLineWidth: row => row === 0 ? 0 : 0.5, vLineWidth: () => 0.5,
      hLineColor: () => "#a6b2bf", vLineColor: () => "#a6b2bf",
      paddingTop: () => 5, paddingBottom: () => 5, paddingLeft: () => 7, paddingRight: () => 7
    },
    table: { headerRows: 2, widths: table.pdfWidths, body: [title, header, ...rows] }
  };
}

export async function renderReportPdf(from: string, to: string, tables: ReportTable[]) {
  const fontFiles = require("pdfmake/build/vfs_fonts.js") as Record<string, string>;
  const printer = new PdfPrinter({
    Roboto: {
      normal: Buffer.from(fontFiles["Roboto-Regular.ttf"], "base64"),
      bold: Buffer.from(fontFiles["Roboto-Medium.ttf"], "base64")
    }
  });
  const definition: TDocumentDefinitions = {
    pageSize: "A4",
    pageMargins: [38, 38, 38, 43],
    info: { title: "Отчёт автосервиса", author: "АвтоКонтур" },
    defaultStyle: { font: "Roboto", fontSize: 10, color: "#172936", lineHeight: 1.12 },
    styles: {
      label: { fontSize: 11, bold: true, color: "#29486c", margin: [0, 0, 0, 6] },
      title: { fontSize: 23, bold: true, margin: [0, 0, 0, 7] },
      period: { fontSize: 11, color: "#405268", margin: [0, 0, 0, 5] },
      context: { fontSize: 9, color: "#405268", margin: [0, 0, 0, 7] },
      section: { fontSize: 13, bold: true },
      tableHeading: { bold: true, fillColor: "#e8edf3" }
    },
    footer: (page, total) => ({
      margin: [38, 12, 38, 0], fontSize: 9, color: "#405268",
      columns: [{ text: "АвтоКонтур" }, { text: `${page} из ${total}`, alignment: "right" }]
    }),
    content: [
      { text: "АвтоКонтур", style: "label" },
      { text: "Отчёт по работе автосервиса", style: "title" },
      { text: `Период с ${date(from)} по ${date(to)}`, style: "period" },
      { text: "Заявки и загрузка учитываются по дате визита. Выручка и отмены учитываются по дате события. Время московское.", style: "context" },
      ...tables.map(section)
    ]
  };
  const document = printer.createPdfKitDocument(definition);
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.once("end", () => resolve(Buffer.concat(chunks)));
    document.once("error", reject);
    document.end();
  });
}
