/** Ticket labels in French and Arabic. One place for every printed string. */

export interface LabelPair {
  fr: string
  ar: string
}

export const LABELS = {
  ticket: { fr: 'TICKET DE CAISSE', ar: 'تذكرة البيع' },
  duplicata: { fr: 'DUPLICATA', ar: 'نسخة ثانية' },
  paymentReceipt: { fr: 'REÇU DE PAIEMENT', ar: 'وصل دفع' },
  metaRef: { fr: 'Ticket', ar: 'تذكرة' },
  metaDate: { fr: 'Date', ar: 'التاريخ' },
  metaRegister: { fr: 'Caisse', ar: 'الصندوق' },
  metaCashier: { fr: 'Caissier', ar: 'أمين الصندوق' },
  metaCustomer: { fr: 'Client', ar: 'العميل' },
  subtotal: { fr: 'Sous-total', ar: 'المجموع الفرعي' },
  discount: { fr: 'Remise', ar: 'خصم' },
  total: { fr: 'TOTAL TTC', ar: 'المجموع' },
  tva: { fr: 'TVA', ar: 'الضريبة' },
  tendered: { fr: 'Montant reçu', ar: 'المبلغ المستلم' },
  change: { fr: 'Rendu', ar: 'الباقي' },
  paid: { fr: 'Payé', ar: 'المدفوع' },
  due: { fr: 'Reste à payer', ar: 'المتبقي للدفع' },
  tvaRate: { fr: 'Taux', ar: 'النسبة' },
  tvaNet: { fr: 'HT', ar: 'بدون ضريبة' },
  tvaTax: { fr: 'TVA', ar: 'الضريبة' },
  tvaGross: { fr: 'TTC', ar: 'مع الضريبة' },
  exempt: { fr: 'Exonéré de TVA', ar: 'معفى من الضريبة' },
  // Credit block
  creditTitle: { fr: 'VENTE À CRÉDIT — NON PAYÉ', ar: 'بيع بالآجل — غير مدفوع' },
  creditTicketTotal: { fr: 'Total du ticket', ar: 'مجموع التذكرة' },
  creditDeposit: { fr: 'Acompte versé', ar: 'الدفعة المقدمة' },
  creditRemaining: { fr: 'RESTE À PAYER', ar: 'المتبقي للدفع' },
  creditDeadline: { fr: 'Échéance', ar: 'أجل الدفع' },
  creditRef: { fr: 'Réf.', ar: 'المرجع' },
  creditScan: { fr: 'Scannez pour payer sans vous déplacer', ar: 'امسح الرمز للدفع دون التنقل' },
  creditPrevBalance: { fr: 'Ancien solde', ar: 'الرصيد السابق' },
  creditNewBalance: { fr: 'Nouveau solde', ar: 'الرصيد الجديد' },
  // Payment receipt
  receiptFor: { fr: 'Reçu pour le ticket', ar: 'وصل بعنوان التذكرة' },
  receiptAmount: { fr: 'Montant reçu', ar: 'المبلغ المستلم' },
  receiptMethod: { fr: 'Moyen de paiement', ar: 'طريقة الدفع' },
  receiptReference: { fr: 'Référence', ar: 'المرجع' },
  // Footer
  thanks: { fr: 'Merci de votre visite !', ar: 'شكراً لزيارتكم' },
  returnPolicy: { fr: 'Échange possible sous 7 jours avec ce ticket.', ar: 'يمكن التبديل خلال 7 أيام بهذه التذكرة.' },
  scanReturn: { fr: 'Code retour', ar: 'رمز المرتجع' },
  digitalScan: { fr: 'Copie numérique', ar: 'نسخة رقمية' },
  poweredBy: { fr: 'Propulsé par managie.ma', ar: 'مدعوم من managie.ma' },
  qtyLabel: { fr: 'Qté', ar: 'الكمية' },
  unitPriceLabel: { fr: 'P.U.', ar: 'الثمن' },
  off: { fr: 'offert', ar: 'مجانا' },
} as const satisfies Record<string, LabelPair>

export const METHOD_LABELS: Record<string, LabelPair> = {
  cash: { fr: 'Espèces', ar: 'نقداً' },
  card: { fr: 'Carte', ar: 'بطاقة' },
  cheque: { fr: 'Chèque', ar: 'شيك' },
  transfer: { fr: 'Virement', ar: 'تحويل' },
  bill_of_exchange: { fr: 'Traite', ar: 'كمبيالة' },
  mobile_wallet: { fr: 'Portefeuille mobile', ar: 'محفظة الهاتف' },
  credit: { fr: 'Crédit', ar: 'آجل' },
  online: { fr: 'Paiement en ligne', ar: 'دفع عبر الإنترنت' },
}

export function methodLabel(method: string, lang: 'fr' | 'ar'): string {
  const entry = METHOD_LABELS[method]
  if (!entry) return method
  return entry[lang]
}
