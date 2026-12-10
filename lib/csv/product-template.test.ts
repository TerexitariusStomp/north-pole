import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildProductTemplate, parseProductTemplate } from "./product-template";

describe("product price provenance template", () => {
  it("reads a supplied source and verification date without inventing either", async () => {
    const workbook = new ExcelJS.Workbook();
    const original = await buildProductTemplate();
    await workbook.xlsx.load(original.buffer.slice(original.byteOffset, original.byteOffset + original.byteLength) as ArrayBuffer);
    const sheet = workbook.worksheets[0]!;
    sheet.getCell(2, 9).value = "Provider price list";
    sheet.getCell(2, 10).value = "2026-12-01";
    const output = await workbook.xlsx.writeBuffer();
    const rows = await parseProductTemplate(Buffer.from(output));

    expect(rows[0]?.priceSource).toBe("Provider price list");
    expect(rows[0]?.priceVerifiedAt?.toISOString()).toContain("2026-12-01");
  });

  it("leaves the evidence blank when importing an older eight-column template", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Products");
    sheet.addRow(["Name", "Variety", "Format", "Price", "Price/kg", "Category", "Icon", "Notes"]);
    sheet.addRow(["Rice", "", "1 lb", 2, "", "Staple", "", ""]);
    const output = await workbook.xlsx.writeBuffer();
    const rows = await parseProductTemplate(Buffer.from(output));

    expect(rows[0]?.priceSource).toBeNull();
    expect(rows[0]?.priceVerifiedAt).toBeNull();
  });
});
