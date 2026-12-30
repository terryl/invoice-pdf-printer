// src/utils/invoiceUtils.ts
// 发票类型代码映射（含数电票：31 电子发票（增值税专用发票）、32 电子发票（普通发票））
export const INVOICE_TYPE_LABELS: Record<string, string> = {
  "01": "增值专用发票",
  "20": "增值专用发票",
  "31": "增值专用发票",
  "10": "增值普通发票",
  "04": "普通发票",
  "32": "普通发票",
  "03": "机动车销售统一发票",
};

export const isKnownInvoiceType = (type: string): boolean =>
  Object.prototype.hasOwnProperty.call(INVOICE_TYPE_LABELS, type);

export const getInvoiceType = (type: string): string => {
  return INVOICE_TYPE_LABELS[type] ?? "未知类型";
};
