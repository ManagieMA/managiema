/** FR / AR / EN copy for the public pay page. Keep in sync across the three locales. */
export type Lang = 'fr' | 'ar' | 'en'

interface Copy {
  dir: 'ltr' | 'rtl'
  title: string
  loading: string
  notFoundTitle: string
  notFoundText: string
  offline: string
  retry: string
  cancelledTitle: string
  cancelledText: string
  paidTitle: string
  paidText: string
  partialNote: string
  ticket: string
  date: string
  total: string
  alreadyPaid: string
  due: string
  store: string
  ice: string
  phone: string
  scanWarning: string
  payByCard: string
  payAmount: string
  payAll: string
  payPartial: string
  payButton: string
  processing: string
  cardDisabled: string
  transferTitle: string
  rib: string
  reference: string
  copy: string
  copied: string
  transferHint: string
  noRib: string
  declaredTitle: string
  declaredText: string
  declareFormTitle: string
  amountPaid: string
  bankRef: string
  bankRefPlaceholder: string
  proof: string
  proofHint: string
  declareButton: string
  declaring: string
  errAmount: string
  errReference: string
  errProofType: string
  errProofSize: string
  errGeneric: string
  errRate: string
  pendingTitle: string
  pendingText: string
  receiptTitle: string
  receiptLine: string
  paymentRef: string
  paidOn: string
  share: string
  print: string
  copiedReceipt: string
  poweredBy: string
  privacy: string
  skipToContent: string
}

export const COPY: Record<Lang, Copy> = {
  fr: {
    dir: 'ltr',
    title: 'Paiement du ticket',
    loading: 'Chargement…',
    notFoundTitle: 'Lien introuvable',
    notFoundText: "Ce lien de paiement n'existe pas ou n'est plus valide. Vérifiez le QR code imprimé sur votre ticket.",
    offline: 'Pas de connexion. Vérifiez votre réseau puis réessayez.',
    retry: 'Réessayer',
    cancelledTitle: 'Ticket annulé',
    cancelledText: "Ce ticket a été annulé ou le lien a été désactivé par le commerçant. Aucun paiement n'est possible. Contactez la boutique si vous avez déjà payé.",
    paidTitle: 'Ticket payé',
    paidText: 'Merci, votre paiement est confirmé.',
    partialNote: 'Payé partiellement — il reste un solde à régler.',
    ticket: 'Ticket',
    date: 'Date',
    total: 'Total du ticket',
    alreadyPaid: 'Déjà payé',
    due: 'Reste à payer',
    store: 'Commerçant',
    ice: 'ICE',
    phone: 'Téléphone',
    scanWarning: "Vérifiez le nom du commerçant, l'ICE, la date et le montant avant de payer.",
    payByCard: 'Payer par carte bancaire',
    payAmount: 'Montant à payer',
    payAll: 'Tout payer',
    payPartial: 'Payer une partie',
    payButton: 'Payer maintenant',
    processing: 'Redirection vers la page de paiement…',
    cardDisabled: "Le paiement par carte n'est pas activé pour cette boutique. Utilisez le virement.",
    transferTitle: 'Virement bancaire',
    rib: 'RIB du commerçant',
    reference: 'Référence de paiement',
    copy: 'Copier',
    copied: 'Copié',
    transferHint: 'Effectuez le virement avec cette référence, puis déclarez votre paiement ci-dessous. Le commerçant confirmera la réception.',
    noRib: "Le commerçant n'a pas publié de RIB. Contactez la boutique pour payer.",
    declaredTitle: 'Paiement déclaré',
    declaredText: 'Le commerçant doit confirmer la réception de votre paiement. Le ticket sera marqué payé après sa confirmation.',
    declareFormTitle: "J'ai payé",
    amountPaid: 'Montant envoyé',
    bankRef: 'Référence du virement',
    bankRefPlaceholder: 'Ex. VIR-123456',
    proof: 'Justificatif (optionnel)',
    proofHint: 'Image PNG, JPEG ou WebP, 5 Mo maximum.',
    declareButton: 'Déclarer mon paiement',
    declaring: 'Envoi…',
    errAmount: 'Montant invalide.',
    errReference: 'Indiquez la référence du virement.',
    errProofType: 'Format de justificatif non accepté (PNG, JPEG ou WebP).',
    errProofSize: 'Justificatif trop lourd (512 Ko maximum après compression).',
    errGeneric: 'Une erreur est survenue. Réessayez.',
    errRate: 'Trop de tentatives. Patientez une minute.',
    pendingTitle: 'Paiement en attente de confirmation',
    pendingText: "Vous avez déclaré un paiement. Il n'est pas encore confirmé par le commerçant.",
    receiptTitle: 'Reçu de paiement',
    receiptLine: 'Ticket',
    paymentRef: 'Référence',
    paidOn: 'Consulté le',
    share: 'Partager le reçu',
    print: 'Imprimer / PDF',
    copiedReceipt: 'Reçu copié',
    poweredBy: 'Propulsé par managie.ma',
    privacy: 'Aucun cookie, aucun traçage. Seules les données de ce ticket sont affichées.',
    skipToContent: 'Aller au contenu',
  },
  ar: {
    dir: 'rtl',
    title: 'دفع التذكرة',
    loading: 'جار التحميل…',
    notFoundTitle: 'الرابط غير موجود',
    notFoundText: 'رابط الدفع هذا غير موجود أو لم يعد صالحًا. تحقق من رمز QR المطبوع على تذكرتك.',
    offline: 'لا يوجد اتصال. تحقق من الشبكة ثم أعد المحاولة.',
    retry: 'إعادة المحاولة',
    cancelledTitle: 'تذكرة ملغاة',
    cancelledText: 'تم إلغاء هذه التذكرة أو تعطيل الرابط من طرف التاجر. لا يمكن الدفع. تواصل مع المتجر إذا كنت قد دفعت بالفعل.',
    paidTitle: 'تذكرة مدفوعة',
    paidText: 'شكرًا، تم تأكيد دفعتك.',
    partialNote: 'مدفوعة جزئيًا — لا يزال هناك مبلغ متبقٍ.',
    ticket: 'التذكرة',
    date: 'التاريخ',
    total: 'مجموع التذكرة',
    alreadyPaid: 'المدفوع',
    due: 'المتبقي للدفع',
    store: 'التاجر',
    ice: 'ICE',
    phone: 'الهاتف',
    scanWarning: 'تحقق من اسم التاجر و ICE والتاريخ والمبلغ قبل الدفع.',
    payByCard: 'الدفع بالبطاقة البنكية',
    payAmount: 'المبلغ المطلوب',
    payAll: 'دفع الكل',
    payPartial: 'دفع جزء',
    payButton: 'ادفع الآن',
    processing: 'جار التحويل إلى صفحة الدفع…',
    cardDisabled: 'الدفع بالبطاقة غير مفعّل لهذا المتجر. استخدم التحويل البنكي.',
    transferTitle: 'تحويل بنكي',
    rib: 'RIB التاجر',
    reference: 'مرجع الدفع',
    copy: 'نسخ',
    copied: 'تم النسخ',
    transferHint: 'قم بالتحويل مع ذكر هذا المرجع، ثم أعلن عن دفعتك أدناه. سيؤكد التاجر الاستلام.',
    noRib: 'لم ينشر التاجر RIB. تواصل مع المتجر للدفع.',
    declaredTitle: 'تم الإعلان عن الدفع',
    declaredText: 'يجب على التاجر تأكيد استلام دفعتك. ستُعتبر التذكرة مدفوعة بعد تأكيده.',
    declareFormTitle: 'لقد دفعت',
    amountPaid: 'المبلغ المرسل',
    bankRef: 'مرجع التحويل',
    bankRefPlaceholder: 'مثال: VIR-123456',
    proof: 'إثبات (اختياري)',
    proofHint: 'صورة PNG أو JPEG أو WebP، 5 ميغابايت كحد أقصى.',
    declareButton: 'الإعلان عن الدفع',
    declaring: 'جار الإرسال…',
    errAmount: 'مبلغ غير صالح.',
    errReference: 'أدخل مرجع التحويل.',
    errProofType: 'صيغة الإثبات غير مقبولة (PNG أو JPEG أو WebP).',
    errProofSize: 'الإثبات كبير جدًا (512 كيلوبايت كحد أقصى بعد الضغط).',
    errGeneric: 'حدث خطأ. أعد المحاولة.',
    errRate: 'محاولات كثيرة. انتظر دقيقة.',
    pendingTitle: 'الدفع في انتظار التأكيد',
    pendingText: 'أعلنت عن دفعتك. لم يؤكدها التاجر بعد.',
    receiptTitle: 'وصل الدفع',
    receiptLine: 'التذكرة',
    paymentRef: 'المرجع',
    paidOn: 'تاريخ الاطلاع',
    share: 'مشاركة الوصل',
    print: 'طباعة / PDF',
    copiedReceipt: 'تم نسخ الوصل',
    poweredBy: 'مدعوم من managie.ma',
    privacy: 'بدون ملفات تعريف ارتباط أو تتبع. تُعرض بيانات هذه التذكرة فقط.',
    skipToContent: 'الانتقال إلى المحتوى',
  },
  en: {
    dir: 'ltr',
    title: 'Pay ticket',
    loading: 'Loading…',
    notFoundTitle: 'Link not found',
    notFoundText: 'This payment link does not exist or is no longer valid. Check the QR code printed on your ticket.',
    offline: 'No connection. Check your network and try again.',
    retry: 'Try again',
    cancelledTitle: 'Ticket cancelled',
    cancelledText: 'This ticket was cancelled or its link was disabled by the store. Payment is not possible. Contact the store if you already paid.',
    paidTitle: 'Ticket paid',
    paidText: 'Thank you, your payment is confirmed.',
    partialNote: 'Partially paid — some balance is still due.',
    ticket: 'Ticket',
    date: 'Date',
    total: 'Ticket total',
    alreadyPaid: 'Already paid',
    due: 'Amount due',
    store: 'Store',
    ice: 'ICE',
    phone: 'Phone',
    scanWarning: 'Check the store name, ICE, date and amount before paying.',
    payByCard: 'Pay by card',
    payAmount: 'Amount to pay',
    payAll: 'Pay all',
    payPartial: 'Pay part',
    payButton: 'Pay now',
    processing: 'Redirecting to the payment page…',
    cardDisabled: 'Card payment is not enabled for this store. Use the bank transfer.',
    transferTitle: 'Bank transfer',
    rib: 'Store RIB',
    reference: 'Payment reference',
    copy: 'Copy',
    copied: 'Copied',
    transferHint: 'Make the transfer with this reference, then declare your payment below. The store will confirm receipt.',
    noRib: 'The store has not published a RIB. Contact the store to pay.',
    declaredTitle: 'Payment declared',
    declaredText: 'The store must confirm receipt of your payment. The ticket is marked paid after their confirmation.',
    declareFormTitle: 'I have paid',
    amountPaid: 'Amount sent',
    bankRef: 'Transfer reference',
    bankRefPlaceholder: 'E.g. VIR-123456',
    proof: 'Proof (optional)',
    proofHint: 'PNG, JPEG or WebP image, 5 MB max.',
    declareButton: 'Declare my payment',
    declaring: 'Sending…',
    errAmount: 'Invalid amount.',
    errReference: 'Enter the transfer reference.',
    errProofType: 'Proof format not accepted (PNG, JPEG or WebP).',
    errProofSize: 'Proof too large (512 KB max after compression).',
    errGeneric: 'Something went wrong. Try again.',
    errRate: 'Too many attempts. Wait a minute.',
    pendingTitle: 'Payment awaiting confirmation',
    pendingText: 'You declared a payment. It is not yet confirmed by the store.',
    receiptTitle: 'Payment receipt',
    receiptLine: 'Ticket',
    paymentRef: 'Reference',
    paidOn: 'Viewed on',
    share: 'Share receipt',
    print: 'Print / PDF',
    copiedReceipt: 'Receipt copied',
    poweredBy: 'Powered by managie.ma',
    privacy: 'No cookies, no tracking. Only this ticket’s data is shown.',
    skipToContent: 'Skip to content',
  },
}

export function detectLang(): Lang {
  try {
    const params = new URLSearchParams(window.location.search)
    const q = params.get('lang')?.toLowerCase()
    if (q === 'fr' || q === 'ar' || q === 'en') return q
    for (const raw of navigator.languages ?? [navigator.language]) {
      const code = (raw ?? '').toLowerCase().slice(0, 2)
      if (code === 'ar') return 'ar'
      if (code === 'en') return 'en'
      if (code === 'fr') return 'fr'
    }
  } catch {
    // fall through to French
  }
  return 'fr'
}
