import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateIST, formatINR } from "@/lib/utils";
import type { Invoice, Receipt, School } from "@/types/database";

export function downloadInvoicePDF(invoice: Invoice, school: School | null) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.setTextColor(124, 58, 237); // PyrowEdu Violet
  doc.text(school?.name || "PyrowEdu Pro School", 14, 20);

  doc.setFontSize(9);
  doc.setTextColor(113, 113, 122);
  doc.text("PyrowEdu Pro — Smart School Management, Simplified.", 14, 25);
  if (school?.address) doc.text(school.address, 14, 30);
  doc.text(
    `Phone: ${school?.phone || "-"}  |  Email: ${school?.email || "-"}`,
    14,
    35
  );

  doc.setFontSize(14);
  doc.setTextColor(124, 58, 237);
  doc.text("FEE INVOICE", 155, 20);
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(`Invoice #: ${invoice.invoice_number}`, 140, 27);
  doc.text(`Date: ${formatDateIST(invoice.invoice_date)}`, 140, 32);
  doc.text(`Status: ${invoice.status.toUpperCase()}`, 140, 37);

  const studentName = invoice.students
    ? `${invoice.students.first_name} ${invoice.students.last_name}`
    : "Student";
  doc.text(`Student: ${studentName}`, 14, 48);
  doc.text(`Admission #: ${invoice.students?.admission_number || "-"}`, 14, 53);
  doc.text(
    `Class: ${invoice.students?.classes?.name || "-"} ${invoice.students?.sections?.name || ""}`,
    14,
    58
  );

  const rows = (invoice.invoice_items ?? []).map((item, idx) => [
    String(idx + 1),
    item.description,
    formatINR(item.amount),
    formatINR(item.discount_amount),
    formatINR(item.fine_amount),
    formatINR(item.total_amount),
  ]);

  autoTable(doc, {
    startY: 66,
    head: [["#", "Fee Description", "Amount", "Discount", "Fine", "Total"]],
    body: rows,
    theme: "grid",
    headStyles: { fillColor: [124, 58, 237] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(10);
  doc.text(`Subtotal: ${formatINR(invoice.subtotal)}`, 140, finalY + 10);
  doc.text(`Discount: -${formatINR(invoice.discount_amount)}`, 140, finalY + 16);
  doc.text(`Fine: +${formatINR(invoice.fine_amount)}`, 140, finalY + 22);
  doc.setFontSize(11);
  doc.text(`Total: ${formatINR(invoice.total_amount)}`, 140, finalY + 30);
  doc.text(`Paid: ${formatINR(invoice.paid_amount)}`, 140, finalY + 36);
  doc.setTextColor(220, 38, 38);
  doc.text(`Balance Due: ${formatINR(invoice.balance_amount)}`, 140, finalY + 42);

  doc.save(`${invoice.invoice_number}.pdf`);
}

export function downloadReceiptPDF(
  receipt: Receipt & {
    students?: { admission_number: string; first_name: string; last_name: string };
    invoices?: { invoice_number: string } | null;
  },
  school: School | null
) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.setTextColor(124, 58, 237);
  doc.text(school?.name || "PyrowEdu Pro School", 14, 20);
  doc.setFontSize(9);
  doc.setTextColor(113, 113, 122);
  doc.text("PyrowEdu Pro — Smart School Management, Simplified.", 14, 25);
  if (school?.address) doc.text(school.address, 14, 30);

  doc.setFontSize(14);
  doc.setTextColor(22, 163, 74);
  doc.text("PAYMENT RECEIPT", 145, 20);

  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(`Receipt #: ${receipt.receipt_number}`, 14, 44);
  doc.text(`Date: ${formatDateIST(receipt.receipt_date)}`, 14, 50);
  doc.text(
    `Student: ${receipt.students ? `${receipt.students.first_name} ${receipt.students.last_name}` : "-"}`,
    14,
    56
  );
  doc.text(`Admission #: ${receipt.students?.admission_number || "-"}`, 14, 62);
  doc.text(`Invoice #: ${receipt.invoices?.invoice_number || "Direct Payment"}`, 14, 68);
  doc.text(`Payment Method: ${receipt.payment_method.toUpperCase()}`, 14, 74);

  doc.setFontSize(14);
  doc.setTextColor(124, 58, 237);
  doc.text(`Amount Paid: ${formatINR(receipt.amount)}`, 14, 88);

  doc.save(`${receipt.receipt_number}.pdf`);
}
