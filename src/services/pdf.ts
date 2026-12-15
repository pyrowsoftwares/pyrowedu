import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateIST, formatDateTimeIST } from "@/lib/utils";
import type { Invoice, Receipt, School } from "@/types/database";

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

function drawSchoolHeader(doc: jsPDF, school: School | null, docTitle: string, accentRgb: [number, number, number]) {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top accent bar
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, pageWidth, 6, "F");

  // School Name & Details (Left)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(24, 24, 27);
  doc.text(school?.name || "PyrowEdu Pro School", 14, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  let y = 26;
  const addressParts = [school?.address, school?.city, school?.state].filter(Boolean);
  if (addressParts.length > 0) {
    const addrLines = doc.splitTextToSize(addressParts.join(", "), 105);
    doc.text(addrLines, 14, y);
    y += addrLines.length * 4.2;
  }
  const contactParts: string[] = [];
  if (school?.phone) contactParts.push(`Ph: ${school.phone}`);
  if (school?.email) contactParts.push(school.email);
  if (contactParts.length > 0) {
    doc.text(contactParts.join("  |  "), 14, y);
  }

  // Document Title (Right)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...accentRgb);
  doc.text(docTitle, pageWidth - 14, 20, { align: "right" });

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
  doc.text("Powered by PyrowEdu Pro", pageWidth - 14, pageHeight - 11, { align: "right" });
}

function buildInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[]
): jsPDF {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const accent: [number, number, number] = [109, 40, 217];

  drawSchoolHeader(doc, school, "FEE INVOICE", accent);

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

export function downloadInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[]
) {
  const doc = buildInvoicePDF(invoice, school, payments);
  doc.save(`${invoice.invoice_number}.pdf`);
}

export function printInvoicePDF(
  invoice: Invoice,
  school: School | null,
  payments?: InvoicePaymentDetail[]
) {
  const doc = buildInvoicePDF(invoice, school, payments);
  doc.autoPrint();
  const blobUrl = doc.output("bloburl");
  window.open(blobUrl, "_blank");
}

export function downloadReceiptPDF(
  receipt: Receipt & {
    students?: { admission_number: string; first_name: string; last_name: string };
    invoices?: { invoice_number: string } | null;
  },
  school: School | null
) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const emerald: [number, number, number] = [22, 163, 74];

  drawSchoolHeader(doc, school, "PAYMENT RECEIPT", emerald);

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
