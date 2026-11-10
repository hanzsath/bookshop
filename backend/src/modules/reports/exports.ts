import ExcelJS from 'exceljs';
import { prisma } from '../../config/database.js';
import { getSalesByCompanyData } from './sales-by-company-data.js';

interface BusinessInfo {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

async function getBusinessInfo(): Promise<BusinessInfo> {
  const setting = await prisma.appSetting.findUnique({
    where: { key: 'business_info' },
  });
  const value = (setting?.value as any) ?? {};
  return {
    name: value.name ?? 'Kumari Enterprise',
    tagline: value.tagline ?? null,
    address: value.address ?? null,
    phone: value.phone ?? null,
    email: value.email ?? null,
  };
}

const BRAND = {
  dark: '0F172A',
  muted: '64748B',
  header: 'F1F5F9',
  border: 'E2E8F0',
  greyFill: 'E5E7EB',
  white: 'FFFFFF',
};

// ----------------------------------------------------------------
// Shared: write head block into the workbook starting at row 1
// Returns the row index to start data on.
// ----------------------------------------------------------------
function writeHeadBlock(
  ws: ExcelJS.Worksheet,
  business: BusinessInfo,
  reportTitle: string,
  from: string,
  to: string,
  totalColumns: number,
  exportedAt: Date
): number {
  const lastColLetter = ws.getColumn(totalColumns).letter;

  // Row 1: business name
  ws.mergeCells(`A1:${lastColLetter}1`);
  const c1 = ws.getCell('A1');
  c1.value = business.name;
  c1.font = { size: 18, bold: true, color: { argb: BRAND.dark } };
  c1.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 28;

  // Row 2: contact line (address · phone · email)
  ws.mergeCells(`A2:${lastColLetter}2`);
  const contact = [business.address, business.phone, business.email]
    .filter(Boolean)
    .join('   ·   ');
  const c2 = ws.getCell('A2');
  c2.value = contact;
  c2.font = { size: 10, color: { argb: BRAND.muted } };
  c2.alignment = { vertical: 'middle' };

  // Row 3: blank spacer

  // Row 4: report title
  ws.mergeCells(`A4:${lastColLetter}4`);
  const c4 = ws.getCell('A4');
  c4.value = reportTitle;
  c4.font = { size: 13, bold: true, color: { argb: BRAND.dark } };
  c4.alignment = { vertical: 'middle' };
  ws.getRow(4).height = 20;

  // Row 5: date range
  ws.mergeCells(`A5:${lastColLetter}5`);
  const c5 = ws.getCell('A5');
  c5.value = `Date range: ${from}  →  ${to}`;
  c5.font = { size: 10, color: { argb: BRAND.muted } };

  // Row 6: exported timestamp
  ws.mergeCells(`A6:${lastColLetter}6`);
  const c6 = ws.getCell('A6');
  const ts = exportedAt.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  c6.value = `Exported: ${ts}`;
  c6.font = { size: 10, color: { argb: BRAND.muted } };

  // Row 7: blank spacer

  return 8; // data starts on row 8 (header row)
}

// ----------------------------------------------------------------
// Company matrix export
// ----------------------------------------------------------------
export async function buildCompanyMatrixWorkbook(
  companyId: string,
  from: string,
  to: string
): Promise<{ buffer: Buffer; filename: string; rowCount: number } | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
  });
  if (!company) throw new Error('Company not found');

  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);

  // Fetch all completed sales in the range for this company, with items.
  const sales = await prisma.sale.findMany({
    where: {
      companyId,
      status: 'completed',
      completedAt: { gte: fromDate, lte: toDate },
    },
    include: {
      student: { select: { id: true, studentNumber: true, fullName: true } },
      items: {
        include: {
          item: {
            select: { id: true, sku: true, nameSi: true, nameEn: true },
          },
        },
      },
    },
    orderBy: [{ student: { studentNumber: 'asc' } }],
  });

  if (sales.length === 0) {
    return null;
  }

  // Aggregate:
  //   students = unique students with at least one sale in range
  //   items    = unique items sold (in any of those sales)
  //   matrix   = { studentId -> { itemId -> total qty } }
  const studentsMap = new Map<
    string,
    { id: string; studentNumber: string; fullName: string }
  >();
  const itemsMap = new Map<
    string,
    { id: string; sku: string; nameSi: string; nameEn: string }
  >();
  const matrix = new Map<string, Map<string, number>>();

  for (const sale of sales) {
    studentsMap.set(sale.student.id, sale.student);
    const studentRow = matrix.get(sale.student.id) ?? new Map<string, number>();
    for (const line of sale.items) {
      itemsMap.set(line.item.id, line.item);
      const current = studentRow.get(line.item.id) ?? 0;
      studentRow.set(line.item.id, current + line.quantity);
    }
    matrix.set(sale.student.id, studentRow);
  }

  const students = Array.from(studentsMap.values()).sort((a, b) =>
    a.studentNumber.localeCompare(b.studentNumber, undefined, {
      numeric: true,
    })
  );
  const items = Array.from(itemsMap.values()).sort((a, b) =>
    a.nameEn.localeCompare(b.nameEn)
  );

  // Build workbook
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kumari Enterprise Bookshop';
  wb.created = new Date();
  const ws = wb.addWorksheet('Matrix');

  const totalColumns = 2 + items.length; // Student No | Name | items...
  const business = await getBusinessInfo();
  const title = `Student × Item Matrix — ${company.name} (${company.code})`;
  const dataStartRow = writeHeadBlock(
    ws,
    business,
    title,
    from,
    to,
    totalColumns,
    new Date()
  );

  // Header row
  const headerRow = ws.getRow(dataStartRow);
  headerRow.getCell(1).value = 'Student No';
  headerRow.getCell(2).value = 'Student Name';
  items.forEach((item, idx) => {
    headerRow.getCell(3 + idx).value = item.nameEn;
  });

  headerRow.height = 22;
  for (let c = 1; c <= totalColumns; c++) {
    const cell = headerRow.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c > 2 ? 'center' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.border } },
      bottom: { style: 'thin', color: { argb: BRAND.border } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
  }

  // Data rows
  let dataRow = dataStartRow + 1;
  const columnTotals = new Array(items.length).fill(0);

  for (const student of students) {
    const row = ws.getRow(dataRow);
    row.getCell(1).value = student.studentNumber;
    row.getCell(2).value = student.fullName.trim() || 'No name recorded';

    const studentRow = matrix.get(student.id)!;
    items.forEach((item, idx) => {
      const qty = studentRow.get(item.id) ?? 0;
      const cell = row.getCell(3 + idx);
      if (qty > 0) {
        cell.value = qty;
        columnTotals[idx] += qty;
      } else {
        // Grey fill + blank text for "not purchased"
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: BRAND.greyFill },
        };
      }
    });

    // Style row
    for (let c = 1; c <= totalColumns; c++) {
      const cell = row.getCell(c);
      cell.font = { size: 10, color: { argb: BRAND.dark } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c > 2 ? 'center' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: BRAND.border } },
        bottom: { style: 'thin', color: { argb: BRAND.border } },
        left: { style: 'thin', color: { argb: BRAND.border } },
        right: { style: 'thin', color: { argb: BRAND.border } },
      };
    }

    dataRow++;
  }

  // Column totals row
  const totalRow = ws.getRow(dataRow);
  totalRow.getCell(1).value = 'TOTAL';
  totalRow.getCell(2).value = `${students.length} students`;
  items.forEach((_, idx) => {
    totalRow.getCell(3 + idx).value = columnTotals[idx];
  });

  for (let c = 1; c <= totalColumns; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c > 2 ? 'center' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.dark } },
      bottom: { style: 'thin', color: { argb: BRAND.dark } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
  }

  // Column widths
  ws.getColumn(1).width = 14;
  ws.getColumn(2).width = 24;
  items.forEach((item, idx) => {
    // Width based on item name, capped
    const nameLen = Math.min(item.nameEn.length + 2, 22);
    ws.getColumn(3 + idx).width = Math.max(nameLen, 10);
  });

  // Freeze first two columns and header row
  ws.views = [
    {
      state: 'frozen',
      xSplit: 2,
      ySplit: dataStartRow,
      topLeftCell: `C${dataStartRow + 1}`,
    },
  ];

  const buffer = await wb.xlsx.writeBuffer();

  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `${safeName}_${company.code}_Matrix_${from}_to_${to}.xlsx`;

  return {
    buffer: Buffer.from(buffer),
    filename,
    rowCount: students.length,
  };
}

// ----------------------------------------------------------------
// Item performance export
// ----------------------------------------------------------------
export async function buildItemsPerformanceWorkbook(
  from: string,
  to: string,
  companyIds?: string[]
): Promise<{ buffer: Buffer; filename: string; rowCount: number }> {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);

  const saleItems = await prisma.saleItem.findMany({
    where: {
      sale: {
        companyId: companyIds ? { in: companyIds } : undefined,
        status: 'completed',
        completedAt: { gte: fromDate, lte: toDate },
      },
    },
    include: {
      item: {
        select: {
          id: true,
          sku: true,
          nameSi: true,
          nameEn: true,
        },
      },
    },
  });

  // Aggregate per item
  const map = new Map<
    string,
    {
      sku: string;
      nameSi: string;
      nameEn: string;
      quantity: number;
      revenue: number;
      cost: number;
    }
  >();

  for (const si of saleItems) {
    const existing = map.get(si.itemId);
    const revenue = Number(si.lineTotal);
    const cost = Number(si.unitCost) * si.quantity;
    if (existing) {
      existing.quantity += si.quantity;
      existing.revenue += revenue;
      existing.cost += cost;
    } else {
      map.set(si.itemId, {
        sku: si.item.sku,
        nameSi: si.item.nameSi,
        nameEn: si.item.nameEn,
        quantity: si.quantity,
        revenue,
        cost,
      });
    }
  }

  const rows = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kumari Enterprise Bookshop';
  wb.created = new Date();
  const ws = wb.addWorksheet('Item Performance');

  const totalColumns = 8;
  const business = await getBusinessInfo();
  const dataStartRow = writeHeadBlock(
    ws,
    business,
    companyIds ? 'Item Performance Report — Assigned Companies' : 'Item Performance Report — All Companies',
    from,
    to,
    totalColumns,
    new Date()
  );

  // Header
  const headers = [
    'SKU',
    'Sinhala Name',
    'English Name',
    'Qty Sold',
    'Revenue (Rs)',
    'Cost (Rs)',
    'Profit (Rs)',
    'Margin %',
  ];
  const headerRow = ws.getRow(dataStartRow);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx >= 3 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.border } },
      bottom: { style: 'thin', color: { argb: BRAND.border } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
  });
  headerRow.height = 22;

  // Data rows
  let dataRow = dataStartRow + 1;
  let totalQty = 0;
  let totalRev = 0;
  let totalCost = 0;
  let totalProfit = 0;

  for (const r of rows) {
    const profit = r.revenue - r.cost;
    const margin = r.revenue > 0 ? (profit / r.revenue) * 100 : 0;
    totalQty += r.quantity;
    totalRev += r.revenue;
    totalCost += r.cost;
    totalProfit += profit;

    const row = ws.getRow(dataRow);
    row.getCell(1).value = r.sku;
    row.getCell(2).value = r.nameSi;
    row.getCell(3).value = r.nameEn;
    row.getCell(4).value = r.quantity;
    row.getCell(5).value = round2(r.revenue);
    row.getCell(6).value = round2(r.cost);
    row.getCell(7).value = round2(profit);
    row.getCell(8).value = round2(margin);

    for (let c = 1; c <= totalColumns; c++) {
      const cell = row.getCell(c);
      cell.font = { size: 10, color: { argb: BRAND.dark } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 4 ? 'right' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: BRAND.border } },
        bottom: { style: 'thin', color: { argb: BRAND.border } },
        left: { style: 'thin', color: { argb: BRAND.border } },
        right: { style: 'thin', color: { argb: BRAND.border } },
      };
      if (c >= 5 && c <= 7) {
        cell.numFmt = '#,##0.00';
      }
      if (c === 8) {
        cell.numFmt = '0.0"%"';
      }
    }
    dataRow++;
  }

  // Total row
  const totalRow = ws.getRow(dataRow);
  totalRow.getCell(1).value = 'TOTAL';
  totalRow.getCell(2).value = '';
  totalRow.getCell(3).value = `${rows.length} items`;
  totalRow.getCell(4).value = totalQty;
  totalRow.getCell(5).value = round2(totalRev);
  totalRow.getCell(6).value = round2(totalCost);
  totalRow.getCell(7).value = round2(totalProfit);
  totalRow.getCell(8).value =
    totalRev > 0 ? round2((totalProfit / totalRev) * 100) : 0;

  for (let c = 1; c <= totalColumns; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c >= 4 ? 'right' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.dark } },
      bottom: { style: 'thin', color: { argb: BRAND.dark } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
    if (c >= 5 && c <= 7) cell.numFmt = '#,##0.00';
    if (c === 8) cell.numFmt = '0.0"%"';
  }

  // Column widths
  ws.getColumn(1).width = 14;
  ws.getColumn(2).width = 26;
  ws.getColumn(3).width = 26;
  ws.getColumn(4).width = 10;
  ws.getColumn(5).width = 14;
  ws.getColumn(6).width = 14;
  ws.getColumn(7).width = 14;
  ws.getColumn(8).width = 10;

  // Freeze header row
  ws.views = [
    {
      state: 'frozen',
      ySplit: dataStartRow,
      topLeftCell: `A${dataStartRow + 1}`,
    },
  ];

  const buffer = await wb.xlsx.writeBuffer();

  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');
  const filename = `${safeName}_Items_${from}_to_${to}.xlsx`;

  return {
    buffer: Buffer.from(buffer),
    filename,
    rowCount: rows.length,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}


// ----------------------------------------------------------------
// Sales by company export (.xlsx)
// ----------------------------------------------------------------
export async function buildSalesByCompanyWorkbook(
  from: string,
  to: string,
  companyIds?: string[]
): Promise<{ buffer: Buffer; filename: string; rowCount: number }> {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T23:59:59.999Z`);
  const data = await getSalesByCompanyData(fromDate, toDate, companyIds);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kumari Enterprise Bookshop';
  wb.created = new Date();

  const ws = wb.addWorksheet('Sales by Company');
  const totalColumns = 7;
  const business = await getBusinessInfo();
  const dataStartRow = writeHeadBlock(
    ws,
    business,
    'Sales by Company Report',
    from,
    to,
    totalColumns,
    new Date()
  );

  const headers = [
    'Company',
    'Company Code',
    'Sales',
    'Items Revenue (Rs)',
    'Packing Revenue (Rs)',
    'Total Revenue (Rs)',
    'Average Sale (Rs)',
  ];

  const headerRow = ws.getRow(dataStartRow);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: index >= 2 ? 'right' : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.border } },
      bottom: { style: 'thin', color: { argb: BRAND.border } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
  });
  headerRow.height = 30;

  let dataRow = dataStartRow + 1;

  for (const company of data.rows) {
    const row = ws.getRow(dataRow);
    [
      company.companyName,
      company.companyCode,
      company.salesCount,
      company.itemsRevenue,
      company.packingRevenue,
      company.totalRevenue,
      company.avgSaleValue,
    ].forEach((value, index) => {
      row.getCell(index + 1).value = value;
    });

    for (let column = 1; column <= totalColumns; column++) {
      const cell = row.getCell(column);
      cell.font = { size: 10, color: { argb: BRAND.dark } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: column >= 3 ? 'right' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: BRAND.border } },
        bottom: { style: 'thin', color: { argb: BRAND.border } },
        left: { style: 'thin', color: { argb: BRAND.border } },
        right: { style: 'thin', color: { argb: BRAND.border } },
      };
      if (column >= 4) cell.numFmt = '#,##0.00';
    }
    dataRow++;
  }

  const totalRow = ws.getRow(dataRow);
  [
    'TOTAL',
    `${data.rows.length} companies`,
    data.totals.salesCount,
    data.totals.itemsRevenue,
    data.totals.packingRevenue,
    data.totals.totalRevenue,
    null,
  ].forEach((value, index) => {
    totalRow.getCell(index + 1).value = value;
  });

  for (let column = 1; column <= totalColumns; column++) {
    const cell = totalRow.getCell(column);
    cell.font = { bold: true, size: 10, color: { argb: BRAND.dark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: BRAND.header },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: column >= 3 ? 'right' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.dark } },
      bottom: { style: 'thin', color: { argb: BRAND.dark } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } },
    };
    if (column >= 4 && column <= 6) cell.numFmt = '#,##0.00';
  }

  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 12;
  ws.getColumn(4).width = 20;
  ws.getColumn(5).width = 21;
  ws.getColumn(6).width = 20;
  ws.getColumn(7).width = 19;

  ws.views = [{
    state: 'frozen',
    ySplit: dataStartRow,
    topLeftCell: `A${dataStartRow + 1}`,
  }];

  const buffer = await wb.xlsx.writeBuffer();
  const safeName = business.name.replace(/[^a-zA-Z0-9]+/g, '-');

  return {
    buffer: Buffer.from(buffer),
    filename: `${safeName}_Sales_By_Company_${from}_to_${to}.xlsx`,
    rowCount: data.rows.length,
  };
}
