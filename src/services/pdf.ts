import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateIST, formatDateTimeIST } from "@/lib/utils";
import type {
  Invoice,
  Receipt,
  School,
  StudentFeeAssignment,
  TransportAssignment,
  VanFeeRecord,
} from "@/types/database";
import {
  TERM_SLOTS,
  VAN_ACADEMIC_MONTHS,
  computeRawBalance,
  formatShortDateDot,
  formatStudentFullName,
  getInstallmentByNumber,
} from "@/lib/feeLedgerUtils";

export interface InvoicePaymentDetail {
  id: string;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  payment_date: string;
  receipts?: Array<{
    receipt_number: string;
  }>;
  payment_allocations?: Array<{
    allocated_amount: number;
    student_fee_assignments?: { title: string } | null;
    van_fee_records?: { billing_period_label: string } | null;
  }>;
}

/**
 * Formats currency safely for jsPDF's built-in Helvetica font
 * (avoids Unicode Rupee glyph rendering issues).
 */
function formatPdfCurrency(amount: number | string | null | undefined): string {
  const num = typeof amount === "string" ? parseFloat(amount) : (amount ?? 0);
  const safe = Number.isNaN(num) ? 0 : num;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `Rs. ${formatted}`;
}

let cachedLogoDataUrl: string | null = null;

async function loadSchoolLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch("/pyrow-logo.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

function drawSchoolHeader(
  doc: jsPDF,
  school: School | null,
  docTitle: string,
  accentRgb: [number, number, number],
  logoDataUrl?: string | null
) {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top accent bar
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, pageWidth, 6, "F");

  // School Logo (Left)
  const textStartX = logoDataUrl ? 40 : 14;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "PNG", 14, 11, 22, 22);
    } catch {
      // Ignore if image fails to embed
    }
  }

  // School Name & Details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(24, 24, 27);
  doc.text(school?.name || "PyrowEdu Pro", textStartX, 19.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Molding Young Minds (CBSE)", textStartX, 24.5);

  let y = 29;
  const addressParts = [school?.address, school?.city, school?.state].filter(Boolean);
  if (addressParts.length > 0) {
    const addrLines = doc.splitTextToSize(addressParts.join(", "), 85);
    doc.text(addrLines, textStartX, y);
    y += addrLines.length * 4;
  }
  const contactParts: string[] = [];
  if (school?.phone) contactParts.push(`Ph: ${school.phone}`);
  if (school?.email) contactParts.push(school.email);
  if (contactParts.length > 0) {
    doc.text(contactParts.join("  |  "), textStartX, y);
  }

  // Document Title (Right)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...accentRgb);
  doc.text(docTitle, pageWidth - 14, 19.5, { align: "right" });

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(14, 41, pageWidth - 14, 41);
}

function drawFooter(doc: jsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, pageHeight - 18, pageWidth - 14, pageHeight - 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text("This is a computer-generated document and does not require a physical signature.", 14, pageHeight - 11);
  doc.text("Powered by PyrowEdu Pro — A Pyrow Product", pageWidth - 14, pageHeight - 11, { align: "right" });
}

function buildInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[],
  logoDataUrl?: string | null
): jsPDF {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const accent: [number, number, number] = [109, 40, 217];

  drawSchoolHeader(doc, school, "FEE INVOICE", accent, logoDataUrl);

  // Invoice Metadata (Right under title)
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Invoice #: ${invoice.invoice_number}`, pageWidth - 14, 26, { align: "right" });
  doc.text(`Issue Date: ${formatDateIST(invoice.invoice_date)}`, pageWidth - 14, 31, { align: "right" });
  doc.text(`Due Date: ${formatDateIST(invoice.due_date)}`, pageWidth - 14, 36, { align: "right" });

  // Student & Status Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 46, pageWidth - 28, 24, 2, 2, "FD");

  const studentName = invoice.students
    ? `${invoice.students.first_name} ${invoice.students.last_name}`
    : "Student";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("BILLED TO", 19, 52);
  doc.text("INVOICE STATUS", pageWidth - 19, 52, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(studentName, 19, 58.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const classText = [invoice.students?.classes?.name, invoice.students?.sections?.name]
    .filter(Boolean)
    .join(" - ");
  doc.text(
    `Admission #: ${invoice.students?.admission_number || "-"}${classText ? `   |   Class: ${classText}` : ""}`,
    19,
    64.5
  );

  // Status badge text on right
  const statusLabel = invoice.status.toUpperCase();
  if (invoice.status === "paid") {
    doc.setTextColor(22, 163, 74);
  } else if (invoice.status === "partial") {
    doc.setTextColor(217, 119, 6);
  } else {
    doc.setTextColor(220, 38, 38);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(statusLabel, pageWidth - 19, 60, { align: "right" });

  // Fee Items Table
  const rows = (invoice.invoice_items ?? []).map((item, idx) => [
    String(idx + 1),
    item.description,
    formatPdfCurrency(item.amount),
    formatPdfCurrency(item.discount_amount),
    formatPdfCurrency(item.fine_amount),
    formatPdfCurrency(item.total_amount),
  ]);

  autoTable(doc, {
    startY: 76,
    head: [["#", "Fee Description", "Amount", "Discount", "Fine", "Total"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: accent, textColor: 255, fontStyle: "bold", fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;

  // Totals Summary Box (Right-aligned)
  const boxX = pageWidth - 94;
  const boxW = 80;
  let sy = finalY + 8;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(boxX, sy, boxW, 44, 2, 2, "FD");

  const drawSummaryRow = (label: string, val: string, yPos: number, bold = false, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 10 : 9);
    doc.setTextColor(...color);
    doc.text(label, boxX + 5, yPos);
    doc.text(val, boxX + boxW - 5, yPos, { align: "right" });
  };

  sy += 7;
  drawSummaryRow("Subtotal", formatPdfCurrency(invoice.subtotal), sy);
  sy += 6;
  drawSummaryRow("Discount", `-${formatPdfCurrency(invoice.discount_amount)}`, sy);
  sy += 6;
  drawSummaryRow("Fine / Arrears", `+${formatPdfCurrency(invoice.fine_amount)}`, sy);

  doc.setDrawColor(203, 213, 225);
  doc.line(boxX + 4, sy + 2.5, boxX + boxW - 4, sy + 2.5);
  sy += 8;
  drawSummaryRow("Total Amount", formatPdfCurrency(invoice.total_amount), sy, true, [15, 23, 42]);
  sy += 6;
  drawSummaryRow("Amount Paid", formatPdfCurrency(invoice.paid_amount), sy, true, [22, 163, 74]);
  sy += 6.5;
  drawSummaryRow(
    "Balance Due",
    formatPdfCurrency(invoice.balance_amount),
    sy,
    true,
    Number(invoice.balance_amount) > 0 ? [220, 38, 38] : [22, 163, 74]
  );

  // Payments & Paid Items Table
  if (payments && payments.length > 0) {
    const payRows = payments.map((p) => {
      const recNo = p.receipts?.[0]?.receipt_number || "Payment";
      const itemsText = (p.payment_allocations ?? [])
        .map((al) => {
          const label =
            al.student_fee_assignments?.title ||
            (al.van_fee_records?.billing_period_label
              ? `Van Fee (${al.van_fee_records.billing_period_label})`
              : "Fee Item");
          return `${label} (${formatPdfCurrency(al.allocated_amount)})`;
        })
        .join(", ");
      return [
        recNo,
        formatDateTimeIST(p.payment_date),
        p.payment_method.replace("_", " ").toUpperCase(),
        itemsText || "-",
        formatPdfCurrency(p.amount),
      ];
    });

    const payStartY = finalY + 60;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text("PAYMENT HISTORY & ALLOCATIONS", 14, payStartY - 3);

    autoTable(doc, {
      startY: payStartY,
      head: [["Receipt #", "Date & Time", "Method", "Applied To", "Paid"]],
      body: payRows,
      theme: "grid",
      headStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: "bold", fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        4: { halign: "right", fontStyle: "bold" },
      },
      margin: { left: 14, right: 14 },
    });
  }

  drawFooter(doc);
  return doc;
}

export async function downloadInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[]
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildInvoicePDF(invoice, school, payments, logoDataUrl);
  doc.save(`${invoice.invoice_number}.pdf`);
}

export async function printInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[]
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildInvoicePDF(invoice, school, payments, logoDataUrl);
  doc.autoPrint();
  const blobUrl = doc.output("bloburl");
  window.open(blobUrl, "_blank", "noopener,noreferrer");
}

export async function downloadReceiptPDF(
  receipt: Receipt & {
    students?: { admission_number: string; first_name: string; last_name: string };
    invoices?: { invoice_number: string } | null;
  },
  school: School | null
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const emerald: [number, number, number] = [22, 163, 74];

  drawSchoolHeader(doc, school, "PAYMENT RECEIPT", emerald, logoDataUrl);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Receipt #: ${receipt.receipt_number}`, pageWidth - 14, 26, { align: "right" });
  doc.text(`Date: ${formatDateIST(receipt.receipt_date)}`, pageWidth - 14, 31, { align: "right" });

  const studentName = receipt.students
    ? `${receipt.students.first_name} ${receipt.students.last_name}`
    : "-";

  autoTable(doc, {
    startY: 48,
    head: [["Receipt Details", ""]],
    body: [
      ["Receipt Number", receipt.receipt_number],
      ["Payment Date", formatDateIST(receipt.receipt_date)],
      ["Student Name", studentName],
      ["Admission Number", receipt.students?.admission_number || "-"],
      ["Invoice Reference", receipt.invoices?.invoice_number || "Direct Payment"],
      ["Payment Method", receipt.payment_method.replace("_", " ").toUpperCase()],
    ],
    theme: "grid",
    headStyles: { fillColor: emerald, textColor: 255, fontStyle: "bold", fontSize: 10 },
    bodyStyles: { fontSize: 9.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: "bold", fillColor: [248, 250, 252] },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(14, finalY + 8, pageWidth - 28, 16, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(21, 128, 61);
  doc.text("AMOUNT RECEIVED", 20, finalY + 18);
  doc.setFontSize(13);
  doc.text(formatPdfCurrency(receipt.amount), pageWidth - 20, finalY + 18, { align: "right" });

  drawFooter(doc);
  doc.save(`${receipt.receipt_number}.pdf`);
}

function buildLedgerInvoicePDF(
  assignment: StudentFeeAssignment,
  school: School | null,
  academicYearLabel = "2026-27",
  logoDataUrl?: string | null
): jsPDF {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const accent: [number, number, number] = [109, 40, 217];

  drawSchoolHeader(doc, school, "FEE INVOICE / RECEIPT", accent, logoDataUrl);

  const studentName = formatStudentFullName(assignment.students);
  const admNo = assignment.students?.admission_number || "-";
  const className = [assignment.students?.classes?.name, assignment.students?.sections?.name]
    .filter(Boolean)
    .join(" - ");
  const { netAmount, totalPaid, rawBalance, isAdvance, isSettled } = computeRawBalance(assignment);
  const oldBal = Number(assignment.old_balance_amount || 0);
  const isClosed = assignment.fee_tag === "account_closed";

  // Metadata right side under title
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Ref #: FEE-${admNo}-${academicYearLabel}`, pageWidth - 14, 26, { align: "right" });
  doc.text(`Academic Year: ${academicYearLabel}`, pageWidth - 14, 31, { align: "right" });
  doc.text(`Printed: ${formatDateIST(new Date().toISOString())}`, pageWidth - 14, 36, { align: "right" });

  // Student Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 46, pageWidth - 28, 25, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("STUDENT DETAILS", 19, 52);
  doc.text("ACCOUNT STATUS", pageWidth - 19, 52, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(studentName, 19, 58.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const tagNote = assignment.fee_tag === "scholarship" ? "   |   Scholarship" : "";
  doc.text(
    `Admission / Roll #: ${admNo}${className ? `   |   Class: ${className}` : ""}${tagNote}`,
    19,
    65
  );

  let statusText = "PENDING";
  let statusColor: [number, number, number] = [220, 38, 38];
  if (isClosed) {
    statusText = "A/C CLOSED";
    statusColor = [22, 163, 74];
  } else if (isAdvance) {
    statusText = "ADVANCE CREDIT";
    statusColor = [2, 132, 199];
  } else if (isSettled) {
    statusText = "PAID IN FULL";
    statusColor = [22, 163, 74];
  } else if (totalPaid > 0) {
    statusText = "PARTIALLY PAID";
    statusColor = [217, 119, 6];
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...statusColor);
  doc.text(statusText, pageWidth - 19, 59, { align: "right" });
  if (isClosed && assignment.account_closed_date) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Closed: ${formatShortDateDot(assignment.account_closed_date)}`, pageWidth - 19, 64.5, {
      align: "right",
    });
  }

  // Term-wise Payment Table
  const termRows = TERM_SLOTS.map((slot, idx) => {
    const inst = getInstallmentByNumber(assignment.fee_installments, slot.number);
    const paidAmt = Number(inst?.paid_amount || 0);
    const dateText = inst?.paid_date ? formatDateIST(inst.paid_date) : "-";
    return [
      String(idx + 1),
      slot.key,
      dateText,
      paidAmt > 0 ? "PAID" : "NOT PAID",
      paidAmt > 0 ? formatPdfCurrency(paidAmt) : "-",
    ];
  });

  autoTable(doc, {
    startY: 78,
    head: [["#", "Term / Installment", "Payment Date", "Status", "Amount Paid"]],
    body: termRows,
    theme: "striped",
    headStyles: { fillColor: accent, textColor: 255, fontStyle: "bold", fontSize: 9.5 },
    bodyStyles: { fontSize: 9.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 12, halign: "center" },
      1: { fontStyle: "bold" },
      2: { halign: "center" },
      3: { halign: "center" },
      4: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 130;

  // Totals Summary Box
  const boxX = pageWidth - 98;
  const boxW = 84;
  const boxH = oldBal > 0 ? 44 : 36;
  let sy = finalY + 10;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(boxX, sy, boxW, boxH, 2, 2, "FD");

  const drawRow = (
    label: string,
    val: string,
    yPos: number,
    bold = false,
    color: [number, number, number] = [51, 65, 85]
  ) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 10 : 9.5);
    doc.setTextColor(...color);
    doc.text(label, boxX + 5, yPos);
    doc.text(val, boxX + boxW - 5, yPos, { align: "right" });
  };

  sy += 8;
  drawRow("Total Annual Fee", formatPdfCurrency(netAmount), sy, false, [15, 23, 42]);
  if (oldBal > 0) {
    sy += 7;
    drawRow("Old Balance", formatPdfCurrency(oldBal), sy, false, [180, 83, 9]);
  }
  sy += 7;
  drawRow("Total Amount Paid", formatPdfCurrency(totalPaid), sy, true, [22, 163, 74]);
  doc.setDrawColor(203, 213, 225);
  doc.line(boxX + 4, sy + 3, boxX + boxW - 4, sy + 3);
  sy += 9;
  drawRow(
    isAdvance ? "Advance Credit" : "Balance Due",
    formatPdfCurrency(Math.abs(rawBalance)),
    sy,
    true,
    isAdvance ? [2, 132, 199] : rawBalance > 0 ? [220, 38, 38] : [22, 163, 74]
  );

  // Remarks on Left
  if (assignment.ledger_notes) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text("REMARKS / NOTES", 14, finalY + 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(assignment.ledger_notes, 80), 14, finalY + 24);
  }

  // Signature area
  const sigY = finalY + boxH + 34;
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 64, sigY);
  doc.line(pageWidth - 64, sigY, pageWidth - 14, sigY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Parent / Guardian Signature", 39, sigY + 5, { align: "center" });
  doc.text("Authorized Signatory / Cashier", pageWidth - 39, sigY + 5, { align: "center" });

  drawFooter(doc);
  return doc;
}

export async function printLedgerInvoicePDF(
  assignment: StudentFeeAssignment,
  school: School | null,
  academicYearLabel = "2026-27"
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildLedgerInvoicePDF(assignment, school, academicYearLabel, logoDataUrl);
  doc.autoPrint();
  const blobUrl = doc.output("bloburl");
  window.open(blobUrl, "_blank", "noopener,noreferrer");
}

export async function downloadLedgerInvoicePDF(
  assignment: StudentFeeAssignment,
  school: School | null,
  academicYearLabel = "2026-27"
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildLedgerInvoicePDF(assignment, school, academicYearLabel, logoDataUrl);
  const admNo = assignment.students?.admission_number || "student";
  doc.save(`${admNo}_Fee_Invoice_${academicYearLabel}.pdf`);
}

function buildVanFeeStatementPDF(
  ta: TransportAssignment,
  vanFees: VanFeeRecord[],
  startYear: number,
  school: School | null,
  logoDataUrl?: string | null
): jsPDF {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const emerald: [number, number, number] = [22, 163, 74];
  const ayLabel = `${startYear}-${String(startYear + 1).slice(2)}`;

  drawSchoolHeader(doc, school, "VAN FEE RECEIPT / STATEMENT", emerald, logoDataUrl);

  const displayName = ta.sibling_group_label || formatStudentFullName(ta.students);
  const displayClass = ta.sibling_classes_label || ta.students?.classes?.name || "-";
  const admNo = ta.students?.admission_number || "-";

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Ref #: VAN-${admNo}-${ayLabel}`, pageWidth - 14, 26, { align: "right" });
  doc.text(`Academic Year: ${ayLabel}`, pageWidth - 14, 31, { align: "right" });
  doc.text(`Printed: ${formatDateIST(new Date().toISOString())}`, pageWidth - 14, 36, { align: "right" });

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 46, pageWidth - 28, 22, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("STUDENT / SIBLING GROUP", 19, 52);
  doc.text("MONTHLY RATE", pageWidth - 19, 52, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(displayName, 19, 58.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Admission #: ${admNo}   |   Class: ${displayClass}`, 19, 64);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...emerald);
  doc.text(formatPdfCurrency(ta.monthly_fee), pageWidth - 19, 60, { align: "right" });

  const feeMap = new Map<string, VanFeeRecord>();
  for (const vf of vanFees) {
    if (vf.student_id === ta.student_id) {
      feeMap.set(`${vf.billing_year}-${vf.billing_month}`, vf);
    }
  }

  let totalPaid = 0;
  const rows = VAN_ACADEMIC_MONTHS.map((m, idx) => {
    const y = startYear + m.yearOffset;
    const rec = feeMap.get(`${y}-${m.month}`);
    const paid = Number(rec?.paid_amount || 0);
    totalPaid += paid;
    const status = paid === 0 ? "NOT PAID" : paid >= Number(ta.monthly_fee || 0) ? "PAID" : "PARTIAL";
    return [
      String(idx + 1),
      `${m.label} ${y}`,
      formatPdfCurrency(ta.monthly_fee),
      paid > 0 ? formatPdfCurrency(paid) : "-",
      status,
    ];
  });

  autoTable(doc, {
    startY: 75,
    head: [["#", "Month", "Standard Rate", "Amount Paid", "Status"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: emerald, textColor: 255, fontStyle: "bold", fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      2: { halign: "right" },
      3: { halign: "right", fontStyle: "bold" },
      4: { halign: "center" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(14, finalY + 8, pageWidth - 28, 16, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(21, 128, 61);
  doc.text(`TOTAL VAN FEE COLLECTED (${ayLabel})`, 20, finalY + 18);
  doc.setFontSize(13);
  doc.text(formatPdfCurrency(totalPaid), pageWidth - 20, finalY + 18, { align: "right" });

  drawFooter(doc);
  return doc;
}

export async function printVanFeeStatementPDF(
  ta: TransportAssignment,
  vanFees: VanFeeRecord[],
  startYear: number,
  school: School | null
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildVanFeeStatementPDF(ta, vanFees, startYear, school, logoDataUrl);
  doc.autoPrint();
  const blobUrl = doc.output("bloburl");
  window.open(blobUrl, "_blank", "noopener,noreferrer");
}

export async function downloadVanFeeStatementPDF(
  ta: TransportAssignment,
  vanFees: VanFeeRecord[],
  startYear: number,
  school: School | null
) {
  const logoDataUrl = await loadSchoolLogoDataUrl();
  const doc = buildVanFeeStatementPDF(ta, vanFees, startYear, school, logoDataUrl);
  const admNo = ta.students?.admission_number || "van";
  doc.save(`${admNo}_Van_Fee_Statement_${startYear}-${String(startYear + 1).slice(2)}.pdf`);
}
