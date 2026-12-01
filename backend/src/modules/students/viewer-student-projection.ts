interface ViewerStudentSale {
  id: string;
  saleNumber: string;
  status: string;
  createdAt: Date | string;
  subtotal: unknown;
  packingCharge: unknown;
  grandTotal: unknown;
  items: Array<{ quantity: number; item: { nameEn: string } }>;
}

export interface ViewerStudentInput {
  id: string;
  studentNumber: string;
  barcode: string | null;
  fullName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  createdAt: Date | string;
  company: { name: string; code: string };
  sales: ViewerStudentSale[];
}

export function projectViewerStudent(student: ViewerStudentInput) {
  return {
    id: student.id,
    studentNumber: student.studentNumber,
    barcode: student.barcode,
    fullName: student.fullName,
    phone: student.phone,
    email: student.email,
    address: student.address,
    notes: student.notes,
    createdAt: student.createdAt,
    company: { name: student.company.name, code: student.company.code },
    sales: student.sales.map((sale) => ({
      id: sale.id,
      saleNumber: sale.saleNumber,
      status: sale.status,
      createdAt: sale.createdAt,
      subtotal: sale.subtotal,
      packingCharge: sale.packingCharge,
      grandTotal: sale.grandTotal,
      items: sale.items.map(({ quantity, item }) => ({
        quantity,
        item: { nameEn: item.nameEn },
      })),
    })),
  };
}
