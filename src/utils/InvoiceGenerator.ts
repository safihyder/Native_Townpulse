import { jsPDF } from 'jspdf';
import RNFS from 'react-native-fs';
import { TOWNPULSE_LOGO_BASE64 } from './townpulseInvoiceLogo';
import { buildInvoiceLineItems, InvoiceItem } from './invoiceLineItems';

type InvoiceTax = {
  name?: string;
  code?: string;
  amount?: number;
  rate?: number;
  isWaived?: boolean;
};

export interface InvoiceOrderData {
  orderId: string;
  createdAt: string;
  status?: string;
  paymentMode: string;
  paymentStatus?: string;
  paidAmount?: number;
  items: InvoiceItem[];
  pricing: {
    itemsTotal?: number;
    packagingFeeTotal?: number;
    platformFee?: number;
    deliveryFee?: number;
    taxTotal?: number;
    discountTotal?: number;
    promoDiscount?: number;
    grandTotal?: number;
    appliedCustomerTaxes?: InvoiceTax[];
  };
  promoCode?: string;
  coupon?: string | { code?: string };
  restaurantName?: string;
  cancellation?: {
    isCancelled?: boolean;
    cancelledAt?: string;
    reasonCode?: string;
    reason?: string;
    refund?: { amount?: number; status?: string };
  };
  refundReason?: string;
  refundStatus?: string;
  refundedAmount?: number;
}

const money = (value?: number) => `Rs ${Number(value || 0).toFixed(2)}`;

export const generateInvoicePdf = async (order: InvoiceOrderData): Promise<string> => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  let y = 52;

  const addPageHeader = () => {
    doc.setFillColor(198, 40, 40);
    doc.rect(0, 0, pageWidth, 39, 'F');
    doc.addImage(`data:image/jpeg;base64,${TOWNPULSE_LOGO_BASE64}`, 'JPEG', margin, 8, 24, 24);
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('TownPulse', margin + 30, 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Delivering Happiness', margin + 30, 25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('ORDER INVOICE', pageWidth - margin, 21, { align: 'right' });
    y = 51;
  };

  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 22) {
      doc.addPage();
      addPageHeader();
    }
  };

  const addTextBlock = (text: string, x: number, maxWidth: number, fontSize = 9) => {
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    const height = Math.max(5, lines.length * 4.5);
    ensureSpace(height);
    doc.text(lines, x, y);
    y += height;
  };

  addPageHeader();

  const orderStatus = (order.status || 'PLACED').replace(/_/g, ' ').toUpperCase();
  const orderDate = new Date(order.createdAt);
  const formattedDate = Number.isNaN(orderDate.getTime())
    ? 'Date unavailable'
    : orderDate.toLocaleString();
  const couponCode =
    order.promoCode || (typeof order.coupon === 'string' ? order.coupon : order.coupon?.code);
  const paymentMode = ['CASH', 'COD'].includes(order.paymentMode?.toUpperCase())
    ? 'CASH ON DELIVERY'
    : order.paymentMode || 'CASH';

  doc.setFillColor(250, 250, 250);
  doc.roundedRect(margin, y, contentWidth, 30, 3, 3, 'F');
  doc.setTextColor(90, 90, 90);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('ORDER', margin + 5, y + 7);
  doc.text('DATE', margin + 5, y + 18);
  doc.text('PAYMENT', margin + 88, y + 7);
  doc.text('STATUS', margin + 88, y + 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(45, 45, 45);
  doc.text(`#${order.orderId}`, margin + 27, y + 7);
  doc.text(formattedDate, margin + 27, y + 18);
  doc.text(paymentMode, margin + 113, y + 7);
  doc.text(orderStatus, margin + 113, y + 18);
  y += 38;

  if (order.restaurantName) {
    doc.setTextColor(90, 90, 90);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Restaurant', margin, y);
    doc.setTextColor(45, 45, 45);
    doc.setFont('helvetica', 'bold');
    doc.text(order.restaurantName, margin + 27, y);
    y += 10;
  }

  doc.setFillColor(198, 40, 40);
  doc.roundedRect(margin, y, contentWidth, 9, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('ITEM', margin + 4, y + 6);
  doc.text('QTY', margin + 117, y + 6, { align: 'center' });
  doc.text('UNIT', margin + 141, y + 6, { align: 'right' });
  doc.text('TOTAL', pageWidth - margin - 4, y + 6, { align: 'right' });
  y += 13;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const lines = buildInvoiceLineItems(order.items);
  for (const [index, item] of lines.entries()) {
    const nameLines = doc.splitTextToSize(item.name, 88) as string[];
    const detailLines = item.details.flatMap(detail => doc.splitTextToSize(detail, 96) as string[]);
    const rowHeight = Math.max(9, nameLines.length * 4.2 + detailLines.length * 4);
    ensureSpace(rowHeight + 2);
    if (index % 2 === 0) {
      doc.setFillColor(250, 250, 250);
      doc.rect(margin, y - 4, contentWidth, rowHeight + 2, 'F');
    }
    doc.setTextColor(45, 45, 45);
    doc.setFont('helvetica', 'bold');
    doc.text(nameLines, margin + 4, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(item.quantity), margin + 117, y, { align: 'center' });
    doc.text(money(item.unitPrice), margin + 141, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(money(item.total), pageWidth - margin - 4, y, { align: 'right' });
    if (detailLines.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(115, 115, 115);
      doc.text(detailLines, margin + 7, y + nameLines.length * 4.2);
      doc.setFontSize(9);
    }
    y += rowHeight + 2;
  }

  ensureSpace(64);
  y += 2;
  doc.setDrawColor(225, 225, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  const summaryRows: Array<{ label: string; amount?: number }> = [
    { label: 'Items subtotal', amount: order.pricing?.itemsTotal },
    { label: 'Packaging fee', amount: order.pricing?.packagingFeeTotal },
    { label: 'Platform fee', amount: order.pricing?.platformFee },
    { label: 'Delivery fee', amount: order.pricing?.deliveryFee },
    { label: 'Taxes & charges', amount: order.pricing?.taxTotal },
  ];

  for (const row of summaryRows) {
    if (row.amount === undefined && row.label !== 'Taxes & charges') continue;
    ensureSpace(7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(85, 85, 85);
    doc.text(row.label, pageWidth - margin - 62, y);
    doc.text(money(row.amount), pageWidth - margin - 4, y, { align: 'right' });
    y += 6;
  }

  for (const tax of order.pricing?.appliedCustomerTaxes || []) {
    if (!tax.name && !tax.code) continue;
    ensureSpace(6);
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(`  ${tax.name || tax.code}${tax.rate != null ? ` (${tax.rate}%)` : ''}`, pageWidth - margin - 62, y);
    doc.text(tax.isWaived ? 'Waived' : money(tax.amount), pageWidth - margin - 4, y, {
      align: 'right',
    });
    y += 5;
  }

  const discount = order.pricing?.discountTotal ?? order.pricing?.promoDiscount;
  if (couponCode || (discount !== undefined && discount > 0)) {
    ensureSpace(7);
    doc.setTextColor(22, 130, 75);
    doc.setFontSize(9);
    doc.text(
      `${discount === undefined ? 'Coupon applied' : 'Coupon discount'}${couponCode ? ` (${couponCode})` : ''}`,
      pageWidth - margin - 62,
      y,
    );
    if (discount !== undefined) {
      doc.text(`- ${money(discount)}`, pageWidth - margin - 4, y, { align: 'right' });
    }
    y += 7;
  }

  ensureSpace(14);
  doc.setFillColor(255, 246, 220);
  doc.roundedRect(pageWidth - margin - 82, y - 4, 82, 13, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(45, 45, 45);
  doc.text('TOTAL', pageWidth - margin - 77, y + 4);
  doc.setTextColor(198, 40, 40);
  doc.text(money(order.pricing?.grandTotal), pageWidth - margin - 5, y + 4, { align: 'right' });
  y += 17;

  if (order.paymentStatus) {
    ensureSpace(7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    const paymentNote =
      order.paymentMode?.toUpperCase() === 'CASH'
        ? `Payment status: ${order.paymentStatus}`
        : `Payment status: ${order.paymentStatus}${order.paidAmount != null ? ` | Paid ${money(order.paidAmount)}` : ''}`;
    addTextBlock(paymentNote, margin, contentWidth, 8);
    y += 2;
  }

  const cancellation = order.cancellation;
  if (cancellation?.isCancelled || ['CANCELLED', 'CANCELED', 'REJECTED'].includes(orderStatus)) {
    ensureSpace(25);
    doc.setFillColor(255, 241, 240);
    doc.roundedRect(margin, y, contentWidth, 8, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(180, 35, 35);
    doc.text(orderStatus === 'REJECTED' ? 'ORDER REJECTED' : 'ORDER CANCELLED', margin + 4, y + 5.5);
    y += 13;
    if (cancellation?.cancelledAt) {
      addTextBlock(`Cancelled on: ${new Date(cancellation.cancelledAt).toLocaleString()}`, margin, contentWidth);
    }
    const reason =
      cancellation?.reason || cancellation?.reasonCode?.replace(/_/g, ' ') || order.refundReason;
    if (reason) addTextBlock(`Reason: ${reason}`, margin, contentWidth);
    const refundStatus = cancellation?.refund?.status || order.refundStatus;
    const refundedAmount = cancellation?.refund?.amount ?? order.refundedAmount;
    if (refundStatus || refundedAmount != null) {
      addTextBlock(
        `Refund: ${refundStatus || 'Not specified'}${refundedAmount != null ? ` | ${money(refundedAmount)}` : ''}`,
        margin,
        contentWidth,
      );
    }
  }

  const pageCount = doc.internal.pages.length - 1;
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(230, 230, 230);
    doc.line(margin, pageHeight - 15, pageWidth - margin, pageHeight - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text('Thank you for ordering with TownPulse!', margin, pageHeight - 9);
    doc.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
  }

  const pdfBase64 = doc.output('datauristring').split(',')[1];
  const safeOrderId = order.orderId.replace(/[^a-zA-Z0-9_-]/g, '') || 'order';
  const filePath = `${RNFS.CachesDirectoryPath}/Invoice_${safeOrderId}.pdf`;

  await RNFS.writeFile(filePath, pdfBase64, 'base64');
  return filePath;
};
