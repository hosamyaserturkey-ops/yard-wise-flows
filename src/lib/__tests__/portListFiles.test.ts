import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import * as XLSX from "xlsx";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { parsePortRows, rowsFromSheet } from "@/lib/portDataImport";

// The port-list upload reads whole files with XLSX.read, as PortListImport
// does. These build real files (an .xlsx from another writer, and an old
// binary .xls) so a change of spreadsheet library can't silently break either.

const serial = (iso: string) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;

const HEADER = ["Container Id", "Size", "Vessel Arrival Date", "Free Days"];
const EXPECTED = [
  { container_number: "ZONU0248142", container_type: "20GP", port_arrival_date: "2026-09-20", free_days: 21 },
  { container_number: "TEMU4267243", container_type: "40HC", port_arrival_date: "2026-02-03", free_days: 14 },
];

/** Reads the file the way the upload screen does. */
const importFile = (file: ArrayBuffer) => {
  const workbook = XLSX.read(file);
  return parsePortRows(rowsFromSheet(workbook.Sheets[workbook.SheetNames[0]]), { defaultLine: "WOM" });
};

describe("port list files", () => {
  it("reads an .xlsx saved by another program, with real date cells", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("List");
    ws.addRow(HEADER);
    ws.addRow(["ZONU0248142", 20, new Date(Date.UTC(2026, 8, 20)), 21]);
    ws.addRow(["TEMU4267243", "40HC", new Date(Date.UTC(2026, 1, 3)), 14]);
    ws.getColumn(3).numFmt = "dd/mm/yyyy";
    const buf = await wb.xlsx.writeBuffer();
    const parsed = importFile(new Uint8Array(buf as ArrayBuffer).slice().buffer);
    expect(parsed.errors).toEqual([]);
    expect(parsed.records).toEqual(EXPECTED.map((e) => expect.objectContaining(e)));
  });

  it("still reads an old binary .xls", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      HEADER,
      ["ZONU0248142", 20, serial("2026-09-20"), 21],
      ["TEMU4267243", "40HC", serial("2026-02-03"), 14],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "List");
    const xls: ArrayBuffer = XLSX.write(book, { bookType: "xls", type: "array" });
    // A BIFF8 file opens with the OLE compound-document signature.
    expect(Array.from(new Uint8Array(xls).slice(0, 4))).toEqual([0xd0, 0xcf, 0x11, 0xe0]);
    const parsed = importFile(xls);
    expect(parsed.errors).toEqual([]);
    expect(parsed.records).toEqual(EXPECTED.map((e) => expect.objectContaining(e)));
  });
});
