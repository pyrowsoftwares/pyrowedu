import XLSX from "xlsx-js-style";
import type { StudentFeeAssignment, TransportAssignment, VanFeeRecord } from "@/types/database";
import {
  VAN_ACADEMIC_MONTHS,
  computeRawBalance,
  formatShortDateDot,
  formatStudentFullName,
  getInstallmentByNumber,
} from "@/lib/feeLedgerUtils";

function styleLedgerSheet(
  ws: XLSX.WorkSheet,
  rowCount: number,
  colCount: number,
  headerHex: string,
  totalHex: string,
  numericCols: number[] = []
) {
  const thinBorder = {
    top: { style: "thin", color: { rgb: "CBD5E1" } },
    bottom: { style: "thin", color: { rgb: "CBD5E1" } },
    left: { style: "thin", color: { rgb: "CBD5E1" } },
    right: { style: "thin", color: { rgb: "CBD5E1" } },
  };
  const headerBorder = {
    top: { style: "medium", color: { rgb: headerHex } },
    bottom: { style: "medium", color: { rgb: headerHex } },
    left: { style: "thin", color: { rgb: "FFFFFF" } },
    right: { style: "thin", color: { rgb: "FFFFFF" } },
  };

  for (let R = 0; R < rowCount; R++) {
    const isHeader = R === 0;
    const isTotal = rowCount > 2 && R === rowCount - 1;
    for (let C = 0; C < colCount; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[addr]) ws[addr] = { t: "s", v: "" };
      const cell = ws[addr];
      const isNum = numericCols.includes(C);

      if (isHeader) {
        cell.s = {
          fill: { fgColor: { rgb: headerHex } },
          font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10 },
          alignment: { horizontal: "center", vertical: "center", wrapText: true },
          border: headerBorder,
        };
      } else if (isTotal) {
        cell.s = {
          fill: { fgColor: { rgb: totalHex } },
          font: { bold: true, color: { rgb: "0F172A" }, sz: 10 },
          alignment: { horizontal: isNum ? "right" : C === 1 ? "left" : "center", vertical: "center" },
          border: {
            top: { style: "medium", color: { rgb: headerHex } },
            bottom: { style: "double", color: { rgb: headerHex } },
            left: { style: "thin", color: { rgb: "CBD5E1" } },
            right: { style: "thin", color: { rgb: "CBD5E1" } },
          },
        };
      } else {
        cell.s = {
          font: { color: { rgb: "1E293B" }, sz: 10 },
          fill: R % 2 === 0 ? { fgColor: { rgb: "F8FAFC" } } : undefined,
          alignment: { horizontal: isNum ? "right" : C === 0 ? "center" : "left", vertical: "center" },
          border: thinBorder,
        };
      }
    }
  }

  const rows: Array<{ hpt: number }> = [];
  for (let R = 0; R < rowCount; R++) {
    rows.push({ hpt: R === 0 ? 26 : R === rowCount - 1 ? 22 : 19 });
  }
  ws["!rows"] = rows;
}

export function exportSchoolFeesWorkbook(
  assignments: StudentFeeAssignment[],
  academicYearLabel = "2026-27",
  vanData?: {
    transportAssignments: TransportAssignment[];
    vanFees: VanFeeRecord[];
    startYear: number;
  }
) {
  const wb = XLSX.utils.book_new();

  // Group assignments by class name ordered by display_order
  const classGroups = new Map<string, { order: number; rows: StudentFeeAssignment[] }>();
  for (const a of assignments) {
    const className = a.students?.classes?.name || "Unassigned";
    const order = a.students?.classes?.display_order ?? 99;
    const entry = classGroups.get(className) ?? { order, rows: [] };
    entry.rows.push(a);
    classGroups.set(className, entry);
  }

  const sortedClasses = [...classGroups.entries()].sort((a, b) => a[1].order - b[1].order);

  for (const [className, group] of sortedClasses) {
    const sortedRows = [...group.rows].sort((a, b) => {
      const ra = parseInt(a.students?.roll_number || "9999", 10);
      const rb = parseInt(b.students?.roll_number || "9999", 10);
      if (ra !== rb) return ra - rb;
      return formatStudentFullName(a.students).localeCompare(formatStudentFullName(b.students));
    });

    const aoa: Array<Array<string | number | { f: string }>> = [
      [
        "S.NO",
        "NAME OF THE STUDENT",
        "TOTAL AMOUNT",
        "INITIAL",
        "DATE",
        "TERM-I",
        "DATE",
        "TERM-II",
        "DATE",
        "TERM-III",
        "DATE",
        "TOTAL",
        "BALANCE",
        "REMARKS",
        "OLD BAL",
      ],
    ];

    sortedRows.forEach((a, idx) => {
      const r = idx + 2;
      const t1 = getInstallmentByNumber(a.fee_installments, 1);
      const t2 = getInstallmentByNumber(a.fee_installments, 2);
      const t3 = getInstallmentByNumber(a.fee_installments, 3);
      const t4 = getInstallmentByNumber(a.fee_installments, 4);
      const { netAmount } = computeRawBalance(a);

      let remark = a.ledger_notes || "";
      if (!remark) {
        if (a.fee_tag === "account_closed") remark = "A/C Closed";
        else if (a.fee_tag === "scholarship") remark = "Scholar";
      }

      aoa.push([
        idx + 1,
        formatStudentFullName(a.students),
        netAmount,
        Number(t1?.paid_amount || 0) || "",
        formatShortDateDot(t1?.paid_date),
        Number(t2?.paid_amount || 0) || "",
        formatShortDateDot(t2?.paid_date),
        Number(t3?.paid_amount || 0) || "",
        formatShortDateDot(t3?.paid_date),
        Number(t4?.paid_amount || 0) || "",
        formatShortDateDot(t4?.paid_date),
        { f: `D${r}+F${r}+H${r}+J${r}` },
        { f: `C${r}-L${r}` },
        remark,
        Number(a.old_balance_amount || 0) || "",
      ]);
    });

    if (sortedRows.length > 0) {
      const last = sortedRows.length + 1;
      aoa.push([
        "",
        "TOTAL",
        { f: `SUM(C2:C${last})` },
        { f: `SUM(D2:D${last})` },
        "",
        { f: `SUM(F2:F${last})` },
        "",
        { f: `SUM(H2:H${last})` },
        "",
        { f: `SUM(J2:J${last})` },
        "",
        { f: `SUM(L2:L${last})` },
        { f: `SUM(M2:M${last})` },
        "",
        { f: `SUM(O2:O${last})` },
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    styleLedgerSheet(ws, aoa.length, 15, "4F46E5", "EEF2FF", [2, 3, 5, 7, 9, 11, 12, 14]);
    ws["!cols"] = [
      { wch: 6 },
      { wch: 26 },
      { wch: 13 },
      { wch: 10 },
      { wch: 11 },
      { wch: 10 },
      { wch: 11 },
      { wch: 10 },
      { wch: 11 },
      { wch: 10 },
      { wch: 11 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, className.slice(0, 31));
  }

  if (vanData) {
    appendVanFeeSheet(wb, vanData.transportAssignments, vanData.vanFees, vanData.startYear);
  }

  XLSX.writeFile(wb, `FEES_${academicYearLabel}.xlsx`);
}

export function appendVanFeeSheet(
  wb: XLSX.WorkBook,
  transportAssignments: TransportAssignment[],
  vanFees: VanFeeRecord[],
  startYear: number
) {
  const feeMap = new Map<string, number>();
  for (const vf of vanFees) {
    const key = `${vf.student_id}-${vf.billing_year}-${vf.billing_month}`;
    feeMap.set(key, (feeMap.get(key) ?? 0) + Number(vf.paid_amount || 0));
  }

  const aoa: Array<Array<string | number | { f: string }>> = [
    [
      "SI NO",
      "NAME OF THE STUDENT",
      "CLASS",
      "AMOUNT",
      ...VAN_ACADEMIC_MONTHS.map((m) => m.short),
      "TOTAL PAID",
    ],
  ];

  transportAssignments.forEach((ta, idx) => {
    const r = idx + 2;
    const displayName = ta.sibling_group_label || formatStudentFullName(ta.students);
    const displayClass = ta.sibling_classes_label || ta.students?.classes?.name || "-";
    const monthCells = VAN_ACADEMIC_MONTHS.map((m) => {
      const y = startYear + m.yearOffset;
      const amt = feeMap.get(`${ta.student_id}-${y}-${m.month}`) ?? 0;
      return amt > 0 ? amt : "";
    });
    aoa.push([
      idx + 1,
      displayName,
      displayClass,
      Number(ta.monthly_fee || 0),
      ...monthCells,
      { f: `SUM(E${r}:N${r})` },
    ]);
  });

  if (transportAssignments.length > 0) {
    const last = transportAssignments.length + 1;
    aoa.push([
      "",
      "TOTAL",
      "",
      { f: `SUM(D2:D${last})` },
      { f: `SUM(E2:E${last})` },
      { f: `SUM(F2:F${last})` },
      { f: `SUM(G2:G${last})` },
      { f: `SUM(H2:H${last})` },
      { f: `SUM(I2:I${last})` },
      { f: `SUM(J2:J${last})` },
      { f: `SUM(K2:K${last})` },
      { f: `SUM(L2:L${last})` },
      { f: `SUM(M2:M${last})` },
      { f: `SUM(N2:N${last})` },
      { f: `SUM(O2:O${last})` },
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  styleLedgerSheet(ws, aoa.length, 15, "15803D", "ECFDF5", [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  ws["!cols"] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 12 },
    { wch: 10 },
    ...VAN_ACADEMIC_MONTHS.map(() => ({ wch: 8 })),
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "VAN FEE");
}

export function exportVanFeesWorkbook(
  transportAssignments: TransportAssignment[],
  vanFees: VanFeeRecord[],
  startYear: number
) {
  const wb = XLSX.utils.book_new();
  appendVanFeeSheet(wb, transportAssignments, vanFees, startYear);
  XLSX.writeFile(wb, `VAN_FEE_${startYear}-${String(startYear + 1).slice(2)}.xlsx`);
}
