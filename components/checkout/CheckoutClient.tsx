'use client';

import Link from 'next/link';
import { type FormEvent, type ReactNode, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ThermalReceipt from '@/components/receipts/ThermalReceipt';
import { ReceiptPrintFrame } from '@/components/checkout/ReceiptPrintFrame';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { getCustomerDisplayName } from '@/lib/customers';
import { getDiscountLabel, isDiscountType, MAX_DISCOUNT_PERCENT, resolveDiscountAmount, type DiscountType } from '@/lib/discounts';
import { dateTime, money } from '@/lib/format';
import { roundCurrency } from '@/lib/inventory';
import {
  buildOfflineCheckoutDraftStorageKey,
  buildOfflineSalesQueueStorageKey,
  createOfflineClientRequestId,
  createOfflineReceiptNumber,
  getStockSnapshotAgeMinutes,
  readLocalStorageValue,
  removeLocalStorageValue,
  writeLocalStorageValue,
  type OfflineCheckoutDraft,
  type OfflineQueuedSale,
  type OfflineQueuedSaleItem,
  type OfflineReceiptSale
} from '@/lib/offline-checkout';
import {
  getPaymentSummary,
  getQuickCashAmounts,
  getSalePaymentSummaryLabel,
  normalizePaymentInput,
  PAYMENT_METHODS,
  type PaymentMethod,
  requiresReferenceNumber,
  validatePaymentsForSale
} from '@/lib/payments';
import { calculateTaxBreakdown, sanitizeDefaultPaymentMethods, type TaxModeValue } from '@/lib/shop-settings';

type Category = { id: string; name: string };
type Product = {
  id: string;
  productId: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  price: string;
  stockQty: number;
  categoryId: string | null;
  category?: { id: string; name: string } | null;
};
type CartItem = Product & { qty: number };
type Customer = {
  id: string;
  type: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  receivableBalance: string;
  lastPurchaseAt: string | null;
};
type ScanFeedback = { tone: 'success' | 'error'; message: string } | null;
type PaymentLine = {
  id: string;
  method: PaymentMethod;
  amount: string;
  referenceNumber: string;
};
type ParkedSale = {
  id: string;
  shopId: string;
  cashierUserId: string;
  customerId: string | null;
  cashierName: string;
  cashierEmail: string | null;
  customerName: string | null;
  customerPhone: string | null;
  title: string | null;
  quoteReference: string | null;
  type: 'SAVED_CART' | 'QUOTE';
  notes: string | null;
  subtotal: string;
  taxAmount: string;
  discountType: DiscountType;
  discountValue: string;
  discountAmount: string;
  totalAmount: string;
  status: 'HELD' | 'RESUMED' | 'CANCELLED' | 'EXPIRED';
  expiresAt: string;
  resumedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    qty: number;
    unitPrice: string;
    lineTotal: string;
    createdAt: string;
  }>;
};

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  return target.isContentEditable || tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
}

function toNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function createPaymentLine(method: PaymentMethod): PaymentLine {
  return { id: crypto.randomUUID(), method, amount: '', referenceNumber: '' };
}

function buildInitialPaymentLines(defaultPaymentMethods: PaymentMethod[], canAcceptCash: boolean) {
  const preferredMethods = sanitizeDefaultPaymentMethods(defaultPaymentMethods).filter(
    (method) => canAcceptCash || method !== 'Cash'
  );

  return preferredMethods.length
    ? preferredMethods.map(createPaymentLine)
    : [createPaymentLine(canAcceptCash ? 'Cash' : 'Card')];
}

function toDateInputValue(value = new Date()) {
  const offset = value.getTimezoneOffset();
  return new Date(value.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function getOptionDisplayName(product: Pick<Product, 'name'>) {
  return product.name;
}

function getReservedQtyForProduct(items: CartItem[], productId: string, exceptOptionId?: string) {
  return items.reduce((sum, item) => {
    if (item.productId !== productId) return sum;
    if (exceptOptionId && item.id === exceptOptionId) return sum;
    return sum + item.qty;
  }, 0);
}

function formatQty(qty: number) {
  return Number(qty.toFixed(4)).toString();
}

function getQueuedSaleStatusLabel(status: OfflineQueuedSale['status']) {
  switch (status) {
    case 'SYNCING':
      return 'Syncing';
    case 'CONFLICT':
      return 'Needs review';
    case 'ERROR':
      return 'Retry needed';
    default:
      return 'Queued';
  }
}

function getQueuedSaleStatusTone(status: OfflineQueuedSale['status']) {
  switch (status) {
    case 'SYNCING':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'CONFLICT':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'ERROR':
      return 'border-red-200 bg-red-50 text-red-700';
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

function getQueueItemOptionId(item: Pick<OfflineQueuedSaleItem, 'productId'>) {
  return item.productId;
}

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">{children}</span>
      {action}
    </div>
  );
}

function hasMeaningfulDraft(input: OfflineCheckoutDraft) {
  return (
    input.cart.length > 0 ||
    input.notes.trim().length > 0 ||
    input.customerName.trim().length > 0 ||
    input.customerPhone.trim().length > 0 ||
    input.customerSearch.trim().length > 0 ||
    input.selectedCustomerId !== null ||
    Number(input.discountValue || 0) > 0 ||
    input.isCreditSale ||
    input.payments.some((payment) => payment.amount.trim().length > 0 || payment.referenceNumber.trim().length > 0)
  );
}

function buildInitialCheckoutPersistenceState({
  draftStorageKey,
  queueStorageKey,
  products,
  defaultPaymentMethods,
  canAcceptCash
}: {
  draftStorageKey: string;
  queueStorageKey: string;
  products: Product[];
  defaultPaymentMethods: PaymentMethod[];
  canAcceptCash: boolean;
}) {
  const productMap = new Map(products.map((product) => [product.id, product]));
  const fallbackPayments = buildInitialPaymentLines(defaultPaymentMethods, canAcceptCash);
  const restored = {
    queuedSales: readLocalStorageValue<OfflineQueuedSale[]>(queueStorageKey, []),
    selectedCategory: '',
    query: '',
    cart: [] as CartItem[],
    discountType: 'AMOUNT' as DiscountType,
    discountValue: '0',
    customerSearch: '',
    selectedCustomerId: null as string | null,
    customerName: '',
    customerPhone: '',
    isCreditSale: false,
    creditDueDate: toDateInputValue(),
    notes: '',
    payments: fallbackPayments,
    message: ''
  };

  const draft = readLocalStorageValue<OfflineCheckoutDraft | null>(draftStorageKey, null);
  if (draft?.version !== 1) {
    return restored;
  }

  const restoredCart: CartItem[] = [];
  const restoreNotes: string[] = [];

  for (const entry of draft.cart) {
    const product = productMap.get(entry.optionId);
    if (!product) {
      restoreNotes.push('One saved cart line was skipped because the product is no longer available.');
      continue;
    }

    const reservedQty = getReservedQtyForProduct(restoredCart, product.productId);
    const availableQty = Math.max(product.stockQty - reservedQty, 0);
    const nextQty = Math.min(entry.qty, availableQty);

    if (nextQty <= 0) {
      restoreNotes.push(`${product.name} was skipped because current stock is no longer available.`);
      continue;
    }

    if (nextQty < entry.qty) {
      restoreNotes.push(`${product.name} was reduced to ${nextQty} based on current stock.`);
    }

    restoredCart.push({ ...product, qty: nextQty });
  }

  restored.selectedCategory = draft.selectedCategory;
  restored.query = draft.query;
  restored.cart = restoredCart;
  restored.discountType = isDiscountType(draft.discountType) ? draft.discountType : 'AMOUNT';
  restored.discountValue = draft.discountValue ?? draft.discountAmount ?? '0';
  restored.customerSearch = draft.customerSearch;
  restored.selectedCustomerId = draft.selectedCustomerId;
  restored.customerName = draft.customerName;
  restored.customerPhone = draft.customerPhone;
  restored.isCreditSale = draft.isCreditSale;
  restored.creditDueDate = draft.creditDueDate || toDateInputValue();
  restored.notes = draft.notes;
  restored.payments = draft.payments.length
    ? draft.payments.map((payment) => ({
        id: payment.id || crypto.randomUUID(),
        method: payment.method,
        amount: payment.amount,
        referenceNumber: payment.referenceNumber
      }))
    : fallbackPayments;

  if (restoredCart.length) {
    restored.message = 'Restored the last checkout draft from this terminal.';
  }

  if (restoreNotes.length) {
    restored.message = `${restored.message} ${restoreNotes.join(' ')}`.trim();
  }

  return restored;
}

export default function CheckoutClient({
  products,
  categories,
  customers,
  taxRate,
  taxMode,
  currencySymbol,
  defaultPaymentMethods,
  barcodeScannerNotes,
  cashierName,
  hasActiveCashSession,
  activeCashSessionId,
  shopId,
  userId,
  offlineStockStrict,
  offlineStockMaxAgeMinutes,
  stockSnapshotCapturedAt,
  shop,
  receiptHeader,
  receiptFooter,
  receiptWidth,
  initialParkedSales
}: {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  taxRate: number;
  taxMode: TaxModeValue;
  currencySymbol: string;
  defaultPaymentMethods: PaymentMethod[];
  barcodeScannerNotes: string;
  cashierName: string;
  hasActiveCashSession: boolean;
  activeCashSessionId: string | null;
  shopId: string;
  userId: string;
  offlineStockStrict: boolean;
  offlineStockMaxAgeMinutes: number;
  stockSnapshotCapturedAt: string;
  shop: {
    name: string;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  receiptHeader: string | null;
  receiptFooter: string | null;
  receiptWidth: '58mm' | '80mm';
  initialParkedSales: ParkedSale[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scanInputRef = useRef<HTMLInputElement>(null);
  const cartRef = useRef<CartItem[]>([]);
  const queuedSalesRef = useRef<OfflineQueuedSale[]>([]);
  const syncInFlightRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const handledSearchParamResumeRef = useRef<string | null>(null);
  const canAcceptCash = hasActiveCashSession;
  const draftStorageKey = useMemo(
    () => buildOfflineCheckoutDraftStorageKey(shopId, userId),
    [shopId, userId]
  );
  const queueStorageKey = useMemo(
    () => buildOfflineSalesQueueStorageKey(shopId, userId),
    [shopId, userId]
  );
  const [initialLocalState] = useState(() =>
    buildInitialCheckoutPersistenceState({
      draftStorageKey,
      queueStorageKey,
      products,
      defaultPaymentMethods,
      canAcceptCash
    })
  );

  const [selectedCategory, setSelectedCategory] = useState(initialLocalState.selectedCategory);
  const [query, setQuery] = useState(initialLocalState.query);
  const [scanQuery, setScanQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>(initialLocalState.cart);
  const [discountType, setDiscountType] = useState<DiscountType>(initialLocalState.discountType);
  const [discountValue, setDiscountValue] = useState(initialLocalState.discountValue);
  const [customerSearch, setCustomerSearch] = useState(initialLocalState.customerSearch);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(initialLocalState.selectedCustomerId);
  const [customerName, setCustomerName] = useState(initialLocalState.customerName);
  const [customerPhone, setCustomerPhone] = useState(initialLocalState.customerPhone);
  const [isCreditSale, setIsCreditSale] = useState(initialLocalState.isCreditSale);
  const [creditDueDate, setCreditDueDate] = useState(initialLocalState.creditDueDate);
  const [notes, setNotes] = useState(initialLocalState.notes);
  const [payments, setPayments] = useState<PaymentLine[]>(initialLocalState.payments);
  const [parkedSales, setParkedSales] = useState<ParkedSale[]>(initialParkedSales);
  const [queuedSales, setQueuedSales] = useState<OfflineQueuedSale[]>(initialLocalState.queuedSales);
  const [activeReceiptId, setActiveReceiptId] = useState<string | null>(null);
  const [lastSyncedSale, setLastSyncedSale] = useState<{
    id: string;
    saleNumber: string;
    receiptNumber: string;
    localReceiptNumber: string;
  } | null>(null);
  const [completedSale, setCompletedSale] = useState<{
    id: string;
    receiptNumber: string;
    totalAmount: string;
    changeDue: string;
  } | null>(null);
  const [printNonce, setPrintNonce] = useState(0);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback>(null);
  const [parkedFeedback, setParkedFeedback] = useState(initialLocalState.message);
  const [loading, setLoading] = useState(false);
  const [holding, setHolding] = useState<'SAVED_CART' | 'QUOTE' | null>(null);
  const [resumeLoadingId, setResumeLoadingId] = useState<string | null>(null);
  const [cancelLoadingId, setCancelLoadingId] = useState<string | null>(null);
  const [showAllParkedSales, setShowAllParkedSales] = useState(false);
  const [visibleProductCount, setVisibleProductCount] = useState(12);
  const [customerSectionOpen, setCustomerSectionOpen] = useState(false);
  const hasSearchFilters = Boolean(query.trim() || selectedCategory);

  const filtered = useMemo(() => {
    const term = query.toLowerCase().trim();
    return products
      .filter((product) => {
        const matchesCategory = !selectedCategory || product.categoryId === selectedCategory;
        const matchesTerm =
          !term ||
          [product.name, product.barcode ?? '', product.sku ?? '', product.category?.name ?? '']
            .join(' ')
            .toLowerCase()
            .includes(term);
        return matchesCategory && matchesTerm;
      })
  }, [products, query, selectedCategory]);

  const selectedCustomer = useMemo(
    () => customers.find((customer) => customer.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );
  const filteredCustomers = useMemo(() => {
    const term = customerSearch.trim().toLowerCase();
    if (!term) {
      return customers.slice(0, 6);
    }

    return customers
      .filter((customer) =>
        [
          getCustomerDisplayName(customer),
          customer.phone ?? '',
          customer.email ?? '',
          customer.businessName ?? '',
          customer.contactPerson ?? ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)
      )
      .slice(0, 6);
  }, [customerSearch, customers]);

  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const itemCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0);
  const manualDiscountValue = Number(discountValue || 0);
  const manualDiscount = resolveDiscountAmount({
    discountType,
    discountValue: manualDiscountValue,
    subtotal
  });
  const discount = manualDiscount;
  const discountPercentTooHigh = discountType === 'PERCENT' && manualDiscountValue > MAX_DISCOUNT_PERCENT;
  const taxPreview = calculateTaxBreakdown({
    subtotal,
    discountAmount: discount,
    taxRate,
    taxMode
  });
  const taxAmount = taxPreview.taxAmount;
  const total = taxPreview.totalAmount;

  const paymentInputs = useMemo(
    () =>
      payments.map((payment) =>
        normalizePaymentInput({
          method: payment.method,
          amount: toNumber(payment.amount),
          referenceNumber: payment.referenceNumber.trim() || null
        })
      ),
    [payments]
  );

  const paymentSummary = useMemo(
    () =>
      isCreditSale
        ? {
            totalPaid: 0,
            remainingAmount: total,
            changeDue: 0,
            cashReceived: 0,
            hasCashPayment: false
          }
        : getPaymentSummary(total, paymentInputs),
    [isCreditSale, paymentInputs, total]
  );

  const paymentError = useMemo(() => {
    if (isCreditSale) {
      if (!selectedCustomerId) return 'Attach a customer before posting a credit sale.';
      if (!creditDueDate) return 'Choose a due date for the credit sale.';
      return '';
    }

    const paymentValidation = validatePaymentsForSale(total, paymentInputs);
    if (!paymentValidation.ok) return paymentValidation.error;
    return '';
  }, [
    creditDueDate,
    isCreditSale,
    paymentInputs,
    paymentSummary,
    payments.length,
    selectedCustomerId,
    total
  ]);

  const stockSnapshotAgeMinutes = getStockSnapshotAgeMinutes(stockSnapshotCapturedAt, clock);
  const isStockSnapshotStale = stockSnapshotAgeMinutes > offlineStockMaxAgeMinutes;
  const offlineCheckoutBlocked = !isOnline && offlineStockStrict && isStockSnapshotStale;
  const canCompleteSale =
    cart.length > 0 &&
    !loading &&
    discount >= 0 &&
    !discountPercentTooHigh &&
    discount <= subtotal + taxAmount &&
    !paymentError &&
    !offlineCheckoutBlocked;

  const pendingQueuedSales = queuedSales.filter((sale) => sale.status === 'PENDING');
  const conflictedQueuedSales = queuedSales.filter((sale) => sale.status === 'CONFLICT');
  const failedQueuedSales = queuedSales.filter((sale) => sale.status === 'ERROR');
  const resolvedActiveReceiptId =
    activeReceiptId && queuedSales.some((sale) => sale.id === activeReceiptId)
      ? activeReceiptId
      : queuedSales[0]?.id ?? null;
  const activeReceiptSale = queuedSales.find((sale) => sale.id === resolvedActiveReceiptId) ?? null;

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    queuedSalesRef.current = queuedSales;
  }, [queuedSales]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  function focusScanInput(selectText = false) {
    const input = scanInputRef.current;
    if (!input) return;
    input.focus();
    if (selectText) input.select();
  }

  useEffect(() => {
    focusScanInput();
  }, []);

  function resetPayments() {
    setPayments(buildInitialPaymentLines(defaultPaymentMethods, canAcceptCash));
  }
  const clearCartState = () => {
    setCart([]);
    setSelectedCustomerId(null);
    setCustomerSearch('');
    setCustomerName('');
    setCustomerPhone('');
    setDiscountType('AMOUNT');
    setDiscountValue('0');
    setIsCreditSale(false);
    setCreditDueDate(toDateInputValue());
    setNotes('');
    setScanQuery('');
    setScanFeedback(null);
    setError('');
    resetPayments();
  };

  function resetCheckoutState() {
    setCart([]);
    setDiscountType('AMOUNT');
    setDiscountValue('0');
    setCustomerSearch('');
    setSelectedCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
    setIsCreditSale(false);
    setCreditDueDate(toDateInputValue());
    setNotes('');
    setScanQuery('');
    setScanFeedback(null);
    setError('');
    resetPayments();
  }

  function selectCustomer(customer: Customer) {
    setSelectedCustomerId(customer.id);
    setCustomerSearch(getCustomerDisplayName(customer));
    setCustomerName(getCustomerDisplayName(customer));
    setCustomerPhone(customer.phone ?? '');
    setError('');
  }

  function addToCart(product: Product) {
    setError('');
    setParkedFeedback('');
    const existing = cartRef.current.find((item) => item.id === product.id);
    const reservedQty = getReservedQtyForProduct(cartRef.current, product.productId);

    if (existing) {
      if (reservedQty + 1 > product.stockQty) {
        setError(`Cannot oversell. ${product.name} only has ${product.stockQty} in stock.`);
        return false;
      }
      setCart((current) => current.map((item) => (item.id === product.id ? { ...item, qty: item.qty + 1 } : item)));
      return true;
    }

    if (product.stockQty <= 0) {
      setError(`${product.name} is out of stock.`);
      return false;
    }

    if (reservedQty + 1 > product.stockQty) {
      setError(`Cannot oversell. ${product.name} only has ${product.stockQty} in stock.`);
      return false;
    }

    setCart((current) => [...current, { ...product, qty: 1 }]);
    return true;
  }

  function updateQty(optionId: string, direction: 'increase' | 'decrease') {
    const product = productMap.get(optionId);
    if (!product) return;
    setError('');
    setScanFeedback(null);
    setParkedFeedback('');
    setCart((current) => {
      const existing = current.find((item) => item.id === optionId);
      if (!existing) return current;
      const nextQty = direction === 'increase' ? existing.qty + 1 : existing.qty - 1;
      if (nextQty <= 0) return current.filter((item) => item.id !== optionId);

      const reservedOtherQty = getReservedQtyForProduct(current, product.productId, optionId);
      if (reservedOtherQty + nextQty > product.stockQty) {
        setError(`Cannot oversell. ${product.name} only has ${product.stockQty} in stock.`);
        return current;
      }

      return current.map((item) => (item.id === optionId ? { ...item, qty: nextQty } : item));
    });
  }

  function setCartItemQtyDirect(optionId: string, rawValue: string) {
    const product = productMap.get(optionId);
    if (!product) return;
    const nextQty = parseFloat(rawValue);
    if (!Number.isFinite(nextQty) || nextQty <= 0) return;
    setError('');
    setScanFeedback(null);
    setParkedFeedback('');
    setCart((current) => {
      const existing = current.find((item) => item.id === optionId);
      if (!existing) return current;
      const reservedOtherQty = getReservedQtyForProduct(current, product.productId, optionId);
      if (reservedOtherQty + nextQty > product.stockQty) {
        setError(`Cannot oversell. ${product.name} only has ${product.stockQty} in stock.`);
        return current;
      }
      return current.map((item) => (item.id === optionId ? { ...item, qty: nextQty } : item));
    });
  }

  function removeFromCart(optionId: string) {
    setError('');
    setScanFeedback(null);
    setParkedFeedback('');
    setCart((current) => current.filter((item) => item.id !== optionId));
  }

  function requestClearCart() {
    if (!cart.length || loading || holding) return;
    if (!window.confirm('Clear all items from the current cart?')) return;
    resetCheckoutState();
    focusScanInput();
  }

  function findProductByScan(value: string) {
    const normalizedValue = value.trim();
    const normalizedSku = normalizedValue.toLowerCase();
    return (
      products.find((product) => product.barcode?.trim() === normalizedValue) ??
      products.find((product) => product.sku?.trim().toLowerCase() === normalizedSku) ??
      null
    );
  }

  function handleScanSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = scanQuery.trim();
    setError('');
    setParkedFeedback('');
    setScanFeedback(null);
    if (!value) {
      setScanFeedback({ tone: 'error', message: 'Scan or enter a barcode/SKU, then press Enter to add it.' });
      focusScanInput();
      return false;
    }
    const product = findProductByScan(value);
    if (!product) {
      setScanFeedback({ tone: 'error', message: `No product matched barcode/SKU "${value}".` });
      focusScanInput(true);
      return;
    }
    const added = addToCart(product);
    if (!added) {
      focusScanInput(true);
      return;
    }
    setScanQuery('');
    setScanFeedback({ tone: 'success', message: `${getOptionDisplayName(product)} added to cart.` });
    focusScanInput();
  }

  function updatePaymentLine(lineId: string, patch: Partial<PaymentLine>) {
    setPayments((current) =>
      current.map((payment) => {
        if (payment.id !== lineId) return payment;
        const next = { ...payment, ...patch };
        if (patch.method && !requiresReferenceNumber(patch.method)) next.referenceNumber = '';
        return next;
      })
    );
  }

  function addPaymentLine() {
    const nextMethod = canAcceptCash && payments.every((payment) => payment.method !== 'Cash') ? 'Cash' : 'Card';
    setPayments((current) => [...current, createPaymentLine(nextMethod)]);
  }

  function removePaymentLine(lineId: string) {
    setPayments((current) => (current.length === 1 ? current : current.filter((payment) => payment.id !== lineId)));
  }

  function getExactAmountForLine(lineId: string) {
    const paidExcludingLine = roundCurrency(
      paymentInputs.reduce((sum, payment, index) => (payments[index]?.id === lineId ? sum : sum + payment.amount), 0)
    );
    return roundCurrency(Math.max(total - paidExcludingLine, 0));
  }

  function setPaymentLineAmount(lineId: string, amount: number) {
    updatePaymentLine(lineId, { amount: amount.toFixed(2) });
  }

  function buildSalePayload(clientRequestId: string, occurredAt: string, includePriceSnapshot: boolean) {
    return {
      clientRequestId,
      occurredAt,
      cashSessionId: activeCashSessionId,
      customerId: selectedCustomerId,
      customerName: customerName || null,
      customerPhone: customerPhone || null,
      isCreditSale,
      creditDueDate: isCreditSale ? creditDueDate : null,
      discountType,
      discountValue: manualDiscountValue,
      discountAmount: manualDiscount,
      notes: notes || null,
      payments: isCreditSale
        ? []
        : paymentInputs.map((payment) => ({
            method: payment.method,
            amount: payment.amount,
            referenceNumber: payment.referenceNumber ?? null
          })),
      items: cart.map((item) => ({
        optionId: item.id,
        productId: item.productId,
        productName: item.name,
        qty: item.qty,
        priceSnapshot: includePriceSnapshot ? roundCurrency(Number(item.price)) : null
      }))
    };
  }

  function buildOfflineReceipt(
    clientRequestId: string,
    localReceiptNumber: string,
    occurredAt: string
  ): OfflineReceiptSale {
    const normalizedPayments = isCreditSale
      ? []
      : paymentInputs.map((payment, index) => ({
          id: payments[index]?.id ?? `${clientRequestId}-${index}`,
          method: payment.method,
          amount: payment.amount.toFixed(2),
          referenceNumber: payment.referenceNumber ?? null,
          createdAt: occurredAt
        }));

    return {
      id: clientRequestId,
      saleNumber: localReceiptNumber,
      receiptNumber: localReceiptNumber,
      paymentMethod: isCreditSale ? 'Customer Credit' : getSalePaymentSummaryLabel(normalizedPayments),
      cashierName,
      customerEmail: selectedCustomer?.email ?? null,
      customerBusinessName: selectedCustomer?.businessName ?? null,
      customerName: customerName || selectedCustomer?.businessName || selectedCustomer?.firstName || null,
      customerPhone: customerPhone || selectedCustomer?.phone || null,
      isCreditSale,
      creditDueDate: isCreditSale ? creditDueDate : null,
      subtotal: subtotal.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      discountType,
      discountValue: manualDiscountValue.toFixed(2),
      discountAmount: discount.toFixed(2),
      totalAmount: total.toFixed(2),
      totalPaid: (isCreditSale ? 0 : paymentSummary.totalPaid).toFixed(2),
      cashReceived: (isCreditSale ? 0 : paymentSummary.cashReceived).toFixed(2),
      changeDue: paymentSummary.changeDue.toFixed(2),
      notes,
      createdAt: occurredAt,
      payments: normalizedPayments,
      items: cart.map((item) => ({
        id: item.id,
        productName: item.name,
        qty: item.qty,
        unitPrice: Number(item.price).toFixed(2),
        lineTotal: roundCurrency(Number(item.price) * item.qty).toFixed(2)
      }))
    };
  }

  function scheduleQueueSync(delayMs = 4_000) {
    if (typeof window === 'undefined' || !window.navigator.onLine) {
      return;
    }

    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
    }

    retryTimerRef.current = window.setTimeout(() => {
      void syncQueuedSalesNow();
    }, delayMs);
  }

  function queueSaleForLater(clientRequestId: string, occurredAt: string, reason: string) {
    const localReceiptNumber = createOfflineReceiptNumber(new Date(occurredAt));
    const queuedSale: OfflineQueuedSale = {
      id: clientRequestId,
      shopId,
      userId,
      localReceiptNumber,
      queuedAt: new Date().toISOString(),
      status: 'PENDING',
      payload: buildSalePayload(clientRequestId, occurredAt, true),
      receipt: buildOfflineReceipt(clientRequestId, localReceiptNumber, occurredAt),
      conflicts: [],
      lastError: null
    };

    setQueuedSales((current) => [queuedSale, ...current.filter((entry) => entry.id !== queuedSale.id)]);
    setActiveReceiptId(queuedSale.id);
    setLastSyncedSale(null);
    resetCheckoutState();
    setParkedFeedback(reason);
    focusScanInput();
    scheduleQueueSync();
  }

  async function syncQueuedSalesNow() {
    if (syncInFlightRef.current) {
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    const candidates = queuedSalesRef.current.filter(
      (sale) => sale.status === 'PENDING' || sale.status === 'ERROR'
    );

    if (!candidates.length) {
      return;
    }

    syncInFlightRef.current = true;
    setSyncingQueue(true);

    for (const queuedSale of candidates) {
      setQueuedSales((current) =>
        current.map((entry) =>
          entry.id === queuedSale.id
            ? { ...entry, status: 'SYNCING', lastError: null }
            : entry
        )
      );

      try {
        const response = await fetch('/api/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...queuedSale.payload,
            items: queuedSale.payload.items.map((item) => ({
              productId: item.productId,
              qty: item.qty,
              priceSnapshot: item.priceSnapshot
            }))
          })
        });
        const data = await response.json().catch(() => ({ error: 'Unable to sync queued sale.' }));

        if (response.ok && data?.sale) {
          setQueuedSales((current) => current.filter((entry) => entry.id !== queuedSale.id));
          setLastSyncedSale({
            id: data.sale.id,
            saleNumber: data.sale.saleNumber,
            receiptNumber: data.sale.receiptNumber,
            localReceiptNumber: queuedSale.localReceiptNumber
          });
          setParkedFeedback(
            `Queued sale ${queuedSale.localReceiptNumber} synced as receipt ${data.sale.receiptNumber}.`
          );
          router.refresh();
          continue;
        }

        if (response.status === 409 && data?.code === 'OFFLINE_SYNC_CONFLICT' && Array.isArray(data.conflicts)) {
          setQueuedSales((current) =>
            current.map((entry) =>
              entry.id === queuedSale.id
                ? {
                    ...entry,
                    status: 'CONFLICT',
                    conflicts: data.conflicts,
                    lastError: data.error ?? 'Queued sale needs cashier review before sync can continue.'
                  }
                : entry
            )
          );
          continue;
        }

        setQueuedSales((current) =>
          current.map((entry) =>
            entry.id === queuedSale.id
              ? {
                  ...entry,
                  status: 'ERROR',
                  conflicts: [],
                  lastError: data?.error ?? 'Unable to sync queued sale.'
                }
              : entry
          )
        );
      } catch {
        setQueuedSales((current) =>
          current.map((entry) =>
            entry.id === queuedSale.id
              ? {
                  ...entry,
                  status: 'ERROR',
                  lastError: 'Connection dropped before the queued sale could sync.'
                }
              : entry
          )
        );
        break;
      }
    }

    syncInFlightRef.current = false;
    setSyncingQueue(false);
  }

  const syncQueuedSalesEffect = useEffectEvent(async () => {
    await syncQueuedSalesNow();
  });
  const handleOnlineEffect = useEffectEvent(() => {
    setIsOnline(true);
    setParkedFeedback('Connection restored. Syncing queued sales now.');
    void syncQueuedSalesNow();
  });

  useEffect(() => {
    const draft: OfflineCheckoutDraft = {
      version: 1,
      updatedAt: new Date().toISOString(),
      selectedCategory,
      query,
      cart: cart.map((item) => ({
        optionId: item.id,
        qty: item.qty
      })),
      discountType,
      discountValue,
      customerSearch,
      selectedCustomerId,
      customerName,
      customerPhone,
      isCreditSale,
      creditDueDate,
      notes,
      payments: payments.map((payment) => ({
        id: payment.id,
        method: payment.method,
        amount: payment.amount,
        referenceNumber: payment.referenceNumber
      }))
    };

    if (hasMeaningfulDraft(draft)) {
      writeLocalStorageValue(draftStorageKey, draft);
      return;
    }

    removeLocalStorageValue(draftStorageKey);
  }, [
    cart,
    creditDueDate,
    customerName,
    customerPhone,
    customerSearch,
    discountType,
    discountValue,
    draftStorageKey,
    isCreditSale,
    notes,
    payments,
    query,
    selectedCategory,
    selectedCustomerId
  ]);

  useEffect(() => {
    if (queuedSales.length) {
      writeLocalStorageValue(queueStorageKey, queuedSales);
      return;
    }

    removeLocalStorageValue(queueStorageKey);
  }, [queueStorageKey, queuedSales]);

  useEffect(() => {
    function handleOnline() {
      handleOnlineEffect();
    }

    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOnline) {
      return;
    }

    if (!queuedSales.some((sale) => sale.status === 'PENDING' || sale.status === 'ERROR')) {
      return;
    }

    void syncQueuedSalesEffect();
  }, [isOnline, queuedSales]);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const parkedSaleId = searchParams.get('parkedSaleId');
    if (!parkedSaleId || handledSearchParamResumeRef.current === parkedSaleId) {
      return;
    }

    const parkedSale = parkedSales.find((entry) => entry.id === parkedSaleId);
    if (!parkedSale) {
      handledSearchParamResumeRef.current = parkedSaleId;
      setError('That saved checkout entry is no longer available or has already expired.');
      router.replace('/checkout');
      return;
    }

    handledSearchParamResumeRef.current = parkedSaleId;
    void resumeParkedSale(parkedSale, {
      skipReplaceConfirm: true,
      clearSearchParamAfter: true
    });
  }, [parkedSales, router, searchParams]);

  async function saveCheckoutDraft(type: 'SAVED_CART' | 'QUOTE') {
    if (!cart.length) {
      setError(`Add at least one item before saving this ${type === 'QUOTE' ? 'quote' : 'cart'}.`);
      return;
    }

    setHolding(type);
    setError('');
    setParkedFeedback('');
    try {
      const response = await fetch('/api/parked-sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          title:
            type === 'QUOTE'
              ? `${selectedCustomerId ? 'Customer' : 'Walk-in'} quote`
              : null,
          customerId: selectedCustomerId,
          customerName,
          customerPhone,
          discountType,
          discountValue: manualDiscountValue,
          notes,
          items: cart.map((item) => ({
            productId: item.productId,
            qty: item.qty
          }))
        })
      });

      const data = await response.json().catch(() => ({ error: 'Unable to save the checkout draft.' }));

      if (!response.ok || !data?.parkedSale) {
        setError(data?.error ?? 'Unable to save the checkout draft.');
        return;
      }

      setParkedSales((current) => [data.parkedSale, ...current].slice(0, 20));
      setParkedFeedback(
        type === 'QUOTE'
          ? `Quote ${data.parkedSale.quoteReference ?? ''} saved successfully.`
          : 'Cart saved successfully and moved to the saved cart list.'
      );
      clearCartState();
    } catch (error) {
      console.error(error);
      setError('Unable to save the checkout draft.');
    } finally {
      setHolding(null);
    }
  }

  async function resumeParkedSale(parkedSale: ParkedSale, options?: { skipReplaceConfirm?: boolean; clearSearchParamAfter?: boolean }) {
    setError('');
    setParkedFeedback('');
    const missingOption = parkedSale.items.find((item) => !productMap.has(item.productId));
    if (missingOption) {
      setError('One or more items in this saved checkout entry are no longer available in the active catalog.');
      return false;
    }
    if (cart.length && !options?.skipReplaceConfirm && !window.confirm('Load this saved checkout entry and replace the current checkout cart?')) return false;
    setResumeLoadingId(parkedSale.id);
    try {
      const response = await fetch(`/api/parked-sales/${parkedSale.id}/resume`, { method: 'POST' });
      const data = await response.json().catch(() => ({ error: 'Unable to load the saved checkout entry.' }));
      setResumeLoadingId(null);
      if (!response.ok) {
        setError(data?.error ?? 'Unable to load the saved checkout entry.');
        return false;
      }
      setCart(
        parkedSale.items.map((item) => {
          const option = productMap.get(item.productId)!;
          return { ...option, qty: item.qty };
        })
      );
      setSelectedCustomerId(parkedSale.customerId ?? null);
      setCustomerSearch(
        parkedSale.customerId
          ? getCustomerDisplayName(customers.find((customer) => customer.id === parkedSale.customerId) ?? {})
          : parkedSale.customerName ?? ''
      );
      setCustomerName(parkedSale.customerName ?? '');
      setCustomerPhone(parkedSale.customerPhone ?? '');
      setIsCreditSale(false);
      setCreditDueDate(toDateInputValue());
      setNotes(parkedSale.notes ?? '');
      setDiscountType(isDiscountType(parkedSale.discountType) ? parkedSale.discountType : 'AMOUNT');
      setDiscountValue(parkedSale.discountValue ?? parkedSale.discountAmount);
      setScanQuery('');
      setScanFeedback(null);
      resetPayments();
      setParkedSales((current) => current.filter((entry) => entry.id !== parkedSale.id));
      setParkedFeedback(`Loaded ${parkedSale.type === 'QUOTE' ? 'quote' : 'saved cart'} from ${parkedSale.cashierName}.`);
      focusScanInput();
      if (options?.clearSearchParamAfter) {
        router.replace('/checkout');
      }
      return true;
    } catch {
      setResumeLoadingId(null);
      setError('Unable to load the saved checkout entry.');
      return false;
    }
  }

  async function cancelParkedSale(parkedSale: ParkedSale) {
    setError('');
    setParkedFeedback('');
    if (!window.confirm('Cancel this saved checkout entry? This removes it from the active list.')) return;
    setCancelLoadingId(parkedSale.id);
    try {
      const response = await fetch(`/api/parked-sales/${parkedSale.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({ error: 'Unable to cancel the saved checkout entry.' }));
      setCancelLoadingId(null);
      if (!response.ok) {
        setError(data?.error ?? 'Unable to cancel the saved checkout entry.');
        return;
      }
      setParkedSales((current) => current.filter((entry) => entry.id !== parkedSale.id));
      setParkedFeedback('Held cart cancelled successfully.');
    } catch {
      setCancelLoadingId(null);
      setError('Unable to cancel the saved checkout entry.');
    }
  }

  function restoreQueuedSaleToCheckout(queuedSale: OfflineQueuedSale) {
    if (cart.length && !window.confirm('Load this queued sale into checkout and replace the current cart?')) {
      return;
    }

    const restoredCart: CartItem[] = [];
    const restoreNotes: string[] = [];

    for (const item of queuedSale.payload.items) {
      const option = productMap.get(getQueueItemOptionId(item));
      if (!option) {
        restoreNotes.push(`${item.productName} was removed from the branch catalog and was skipped.`);
        continue;
      }

      const reservedBaseQty = getReservedQtyForProduct(restoredCart, option.productId);
      const availableQty = Math.max(option.stockQty - reservedBaseQty, 0);
      const resolvedQty = Math.min(item.qty, availableQty);

      if (resolvedQty <= 0) {
        restoreNotes.push(`${option.name} is now out of stock and was removed from this recovery cart.`);
        continue;
      }

      if (resolvedQty < item.qty) {
        restoreNotes.push(`${option.name} was reduced from ${item.qty} to ${resolvedQty} based on current stock.`);
      }

      restoredCart.push({ ...option, qty: resolvedQty });
    }

    if (!restoredCart.length) {
      setError('No sellable items remain in this queued sale. Remove it from the queue after reviewing the conflict notes.');
      return;
    }

    setCart(restoredCart);
    setSelectedCustomerId(queuedSale.payload.customerId);
    setCustomerSearch(
      queuedSale.payload.customerId
        ? getCustomerDisplayName(customers.find((customer) => customer.id === queuedSale.payload.customerId) ?? {})
        : queuedSale.payload.customerName ?? ''
    );
    setCustomerName(queuedSale.payload.customerName ?? '');
    setCustomerPhone(queuedSale.payload.customerPhone ?? '');
    setIsCreditSale(queuedSale.payload.isCreditSale);
    setCreditDueDate(queuedSale.payload.creditDueDate ?? toDateInputValue());
    setNotes(queuedSale.payload.notes ?? '');
    setDiscountType(isDiscountType(queuedSale.payload.discountType) ? queuedSale.payload.discountType : 'AMOUNT');
    setDiscountValue(String(queuedSale.payload.discountValue ?? queuedSale.payload.discountAmount));
    setPayments(
      queuedSale.payload.isCreditSale
        ? buildInitialPaymentLines(defaultPaymentMethods, canAcceptCash)
        : queuedSale.payload.payments.map((payment) => ({
            id: crypto.randomUUID(),
            method: payment.method,
            amount: payment.amount.toFixed(2),
            referenceNumber: payment.referenceNumber ?? ''
          }))
    );
    setQueuedSales((current) => current.filter((entry) => entry.id !== queuedSale.id));
    setScanFeedback(null);
    setError('');
    setParkedFeedback(
      restoreNotes.length
        ? `Queued sale moved back into checkout. ${restoreNotes.join(' ')}`
        : 'Queued sale moved back into checkout for cashier review.'
    );
    focusScanInput();
  }

  function removeQueuedSale(queuedSale: OfflineQueuedSale) {
    if (!window.confirm('Remove this queued sale from local offline storage?')) {
      return;
    }

    setQueuedSales((current) => current.filter((entry) => entry.id !== queuedSale.id));
    setParkedFeedback(`Removed queued sale ${queuedSale.localReceiptNumber} from local storage.`);
  }

  async function completeSale() {
    setError('');
    setParkedFeedback('');
    setCompletedSale(null);
    if (!cart.length) return setError('Please add at least one item to the cart.');
    if (discount < 0) return setError('Discount amount cannot be negative.');
    if (discountPercentTooHigh) return setError('Percentage discount cannot exceed 100%.');
    if (discount > subtotal + taxAmount) return setError('Discount cannot exceed the sale total.');
    if (paymentError) return setError(paymentError);
    if (offlineCheckoutBlocked) {
      setError(
        `Offline checkout is blocked because the branch stock snapshot is ${Math.ceil(stockSnapshotAgeMinutes)} minutes old. Refresh the branch while online before selling offline again.`
      );
      return;
    }

    const occurredAt = new Date().toISOString();
    const clientRequestId = createOfflineClientRequestId(shopId, userId, new Date(occurredAt));
    const livePayload = buildSalePayload(clientRequestId, occurredAt, false);

    if (!isOnline) {
      queueSaleForLater(
        clientRequestId,
        occurredAt,
        `Offline mode detected. Sale ${clientRequestId.slice(-8)} was queued locally and a temporary receipt is ready to print.`
      );
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...livePayload,
          items: livePayload.items.map((item) => ({
            productId: item.productId,
            qty: item.qty
          }))
        })
      });
      const data = await response.json().catch(() => ({ error: 'Failed to create sale.' }));
      setLoading(false);
      if (!response.ok) {
        setError(data.error ?? 'Failed to create sale.');
        return;
      }
      resetCheckoutState();
      setCompletedSale({
        id: data.sale.id,
        receiptNumber: data.sale.receiptNumber,
        totalAmount: data.sale.totalAmount,
        changeDue: data.sale.changeDue
      });
      setPrintNonce(0);
      router.refresh();
    } catch {
      setLoading(false);
      queueSaleForLater(
        clientRequestId,
        occurredAt,
        'Sale submission failed because the network dropped. The sale was queued locally and will sync automatically when the connection returns.'
      );
    }
  }

  const handleCompleteSaleShortcut = useEffectEvent(() => {
    void completeSale();
  });

  const handleClearCartShortcut = useEffectEvent(() => {
    requestClearCart();
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'F2') {
        event.preventDefault();
        focusScanInput(true);
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (event.key === 'F9' && canCompleteSale) {
        event.preventDefault();
        handleCompleteSaleShortcut();
        return;
      }
      if (event.key === 'F4' && cart.length) {
        event.preventDefault();
        handleClearCartShortcut();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canCompleteSale, cart.length]);

  useEffect(() => {
    setVisibleProductCount(12);
  }, [query, selectedCategory]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span
          className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${
            isOnline ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'
          }`}
        >
          {isOnline ? 'Online' : 'Offline'}
        </span>
        {queuedSales.length > 0 && (
          <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-600">
            {queuedSales.length} queued
          </span>
        )}
        {conflictedQueuedSales.length > 0 && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700">
            {conflictedQueuedSales.length} conflict(s)
          </span>
        )}
        {offlineCheckoutBlocked && (
          <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-red-700">
            Offline blocked
          </span>
        )}
        {isStockSnapshotStale && !offlineCheckoutBlocked && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700">
            Snapshot stale ({Math.ceil(stockSnapshotAgeMinutes)}m)
          </span>
        )}
        {lastSyncedSale && (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
            Synced: {lastSyncedSale.receiptNumber}
          </span>
        )}
      </div>

      {completedSale ? (
        <Card>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">Sale completed</div>
              <h2 className="mt-1 text-xl font-black text-stone-950">Receipt {completedSale.receiptNumber}</h2>
              <p className="mt-1 text-sm text-stone-500">The receipt was sent to the printer. Use reprint if the print dialog was dismissed.</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex gap-2">
                <div className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2">
                  <div className="text-[11px] text-stone-400">Total</div>
                  <div className="text-base font-black text-stone-900">{money(Number(completedSale.totalAmount), currencySymbol)}</div>
                </div>
                <div className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2">
                  <div className="text-[11px] text-stone-400">Change due</div>
                  <div className={`text-base font-black ${Number(completedSale.changeDue) > 0 ? 'text-emerald-600' : 'text-stone-400'}`}>
                    {money(Number(completedSale.changeDue), currencySymbol)}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setPrintNonce((nonce) => nonce + 1)}>
                  Reprint receipt
                </Button>
                <Link
                  href={`/print/receipt/${completedSale.id}`}
                  target="_blank"
                  className="inline-flex h-11 items-center justify-center rounded-2xl border border-transparent px-4 text-sm font-semibold text-stone-600 transition duration-200 hover:border-stone-200 hover:bg-white/80 hover:text-stone-900"
                >
                  View receipt
                </Link>
              </div>
            </div>
          </div>
        </Card>
      ) : null}
      {completedSale ? <ReceiptPrintFrame saleId={completedSale.id} printNonce={printNonce} /> : null}

      {activeReceiptSale ? (
        <Card>
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-700">Offline receipt</div>
              <h2 className="mt-2 text-2xl font-black text-stone-950">Temporary receipt preview</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-500">
                This receipt uses the local offline identifier {activeReceiptSale.localReceiptNumber}. It remains printable until the sale syncs to the server and gets a final receipt number.
              </p>
            </div>
          </div>

          <div className="mt-6">
            <ThermalReceipt
              sale={activeReceiptSale.receipt}
              shop={shop}
              currencySymbol={currencySymbol}
              receiptHeader={receiptHeader}
              receiptFooter={receiptFooter}
              receiptWidth={receiptWidth}
            />
          </div>
        </Card>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          {/* Scanner toolbar */}
          <div className="space-y-2 border-b border-stone-100 p-3">
            <form onSubmit={handleScanSubmit} className="flex gap-2">
              <Input
                ref={scanInputRef}
                aria-label="Scan barcode or SKU"
                placeholder="Scan barcode or SKU → Enter to add  ·  F2 to focus"
                value={scanQuery}
                onChange={(e) => setScanQuery(e.target.value)}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1"
              />
              <Button type="submit" variant="secondary" className="shrink-0 px-4">Add</Button>
            </form>
            <Input
              aria-label="Filter products"
              placeholder="Filter by name, variant, SKU, barcode or category…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {scanFeedback && (
              <div className={`rounded-lg px-3 py-2 text-xs font-medium ${scanFeedback.tone === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                {scanFeedback.message}
              </div>
            )}
          </div>

          {/* Category pills — single scrollable row */}
          <div className="border-b border-stone-100 px-3 py-2">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('')}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${!selectedCategory ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'}`}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setSelectedCategory(category.id)}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${selectedCategory === category.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'}`}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </div>

          {/* Count bar */}
          <div className="flex items-center justify-between border-b border-stone-100 px-3 py-2 text-xs text-stone-400">
            <span>Showing <span className="font-semibold text-stone-600">{Math.min(visibleProductCount, filtered.length)}</span> of <span className="font-semibold text-stone-600">{filtered.length}</span> products</span>
            <span>{cart.length} line{cart.length !== 1 ? 's' : ''} in cart</span>
          </div>

          {/* Product grid */}
          <div className="p-3">
            {filtered.length > 0 ? (
              <>
                <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
                  {filtered.slice(0, visibleProductCount).map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => { setScanFeedback(null); addToCart(product); }}
                      className="rounded-xl border border-stone-200 bg-white p-3 text-left transition hover:border-emerald-400 hover:bg-emerald-50/20 active:bg-stone-50"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="min-w-0 flex-1 line-clamp-2 text-[13px] font-semibold leading-tight text-stone-900">{product.name}</div>
                        {product.stockQty <= 0
                          ? <span className="ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-700">OUT</span>
                          : product.stockQty <= 5
                          ? <span className="ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700">LOW</span>
                          : null}
                      </div>
                      <div className="mt-2 text-lg font-black leading-none text-emerald-700">{money(product.price, currencySymbol)}</div>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <span className="text-[11px] text-stone-400">{formatQty(product.stockQty)} stock</span>
                        {product.sku && <span className="truncate font-mono text-[10px] text-stone-400">{product.sku}</span>}
                      </div>
                      {product.category?.name && (
                        <div className="mt-0.5 truncate text-[11px] text-stone-400">{product.category.name}</div>
                      )}
                    </button>
                  ))}
                </div>

                {(filtered.length > visibleProductCount || visibleProductCount > 12) && (
                  <div className="mt-3 flex gap-2">
                    {visibleProductCount > 12 && (
                      <button
                        type="button"
                        onClick={() => setVisibleProductCount(12)}
                        className="flex-1 rounded-xl border border-stone-200 bg-stone-50 py-2.5 text-xs font-semibold text-stone-600 hover:bg-white transition"
                      >
                        Show less
                      </button>
                    )}
                    {filtered.length > visibleProductCount && (
                      <button
                        type="button"
                        onClick={() => setVisibleProductCount((c) => c + 12)}
                        className="flex-1 rounded-xl border border-stone-200 bg-stone-50 py-2.5 text-xs font-semibold text-stone-600 hover:bg-white transition"
                      >
                        Load more — {filtered.length - visibleProductCount} product{filtered.length - visibleProductCount === 1 ? '' : 's'} remaining
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : products.length ? (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center">
                <div className="text-sm font-semibold text-stone-700">{hasSearchFilters ? 'No products matched that search.' : 'No products are visible right now.'}</div>
                <div className="mt-1 text-xs text-stone-400">{hasSearchFilters ? 'Try a barcode, SKU, or a broader category filter.' : 'The active branch catalog is empty or fully filtered out.'}</div>
                <div className="mt-4 flex justify-center flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={() => { setQuery(''); setSelectedCategory(''); focusScanInput(); }}>Reset search</Button>
                  <Link href="/products" className="inline-flex h-9 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700">Add products</Link>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center">
                <div className="text-sm font-semibold text-stone-700">No sellable products yet.</div>
                <div className="mt-1 text-xs text-stone-400">Add products with barcode or SKU data first.</div>
                <div className="mt-4 flex justify-center flex-wrap gap-2">
                  <Link href="/products" className="inline-flex h-9 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700">Create first product</Link>
                  <Link href="/settings" className="inline-flex h-9 items-center justify-center rounded-xl border border-stone-200 bg-white px-4 text-sm font-semibold text-stone-700 transition hover:border-stone-300">Settings</Link>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          {/* Compact header */}
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="font-bold text-stone-900">Checkout</span>
              <span className="truncate text-stone-400">· {cashierName}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs">
              <span className="font-semibold text-stone-600">{itemCount} item{itemCount !== 1 ? 's' : ''}</span>
              <span className="text-stone-300">·</span>
              <span className="font-black text-stone-900">{money(total, currencySymbol)}</span>
            </div>
          </div>

          <div className="p-4 space-y-4">
            {/* Cart items — compact rows */}
            <div className="space-y-2">
            <SectionLabel>Cart{cart.length > 0 ? ` · ${cart.length} line${cart.length !== 1 ? 's' : ''}` : ''}</SectionLabel>
            {cart.length ? (
              <div className="divide-y divide-stone-100 rounded-xl border border-stone-100">
                {cart.map((item) => (
                  <div key={item.id} className="space-y-2 px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1 text-sm font-semibold leading-snug text-stone-900">{item.name}</div>
                      <div className="shrink-0 text-sm font-bold text-stone-900">{money(Number(item.price) * item.qty, currencySymbol)}</div>
                      <button type="button" aria-label={`Remove ${item.name} from cart`} title="Remove" onClick={() => removeFromCart(item.id)} className="-my-1.5 -mr-1.5 shrink-0 rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-500 transition">✕</button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] text-stone-400">{money(item.price, currencySymbol)}/unit</div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" aria-label={`Decrease quantity of ${item.name}`} onClick={() => updateQty(item.id, 'decrease')} className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-sm font-bold text-stone-600 hover:bg-stone-50 transition">−</button>
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={item.qty}
                          onChange={(e) => setCartItemQtyDirect(item.id, e.target.value)}
                          aria-label={`Quantity of ${item.name}`}
                          className="h-8 w-14 rounded-lg border border-stone-200 bg-white text-center text-sm font-semibold text-stone-900 outline-none focus:border-emerald-500"
                        />
                        <button type="button" aria-label={`Increase quantity of ${item.name}`} onClick={() => updateQty(item.id, 'increase')} className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-sm font-bold text-stone-600 hover:bg-stone-50 transition">+</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-5 text-center text-sm text-stone-400">
                Cart empty · Scan a barcode or tap a product
              </div>
            )}
            </div>

            {/* Customer section — collapsible */}
            <div className="space-y-2">
              <SectionLabel>Customer</SectionLabel>
              <div className="rounded-xl border border-stone-200">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <div className="min-w-0 flex-1 text-sm">
                    {selectedCustomer ? (
                      <>
                        <span className="font-semibold text-stone-900">{getCustomerDisplayName(selectedCustomer)}</span>
                        {isCreditSale && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">CREDIT</span>}
                      </>
                    ) : (
                      <span className="text-stone-500">Walk-in customer</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomerSectionOpen(!customerSectionOpen)}
                    className="shrink-0 rounded-lg border border-stone-200 px-3 py-1 text-xs font-semibold text-stone-600 hover:border-stone-300 transition"
                  >
                    {customerSectionOpen ? 'Collapse' : selectedCustomer ? 'Edit' : 'Attach customer'}
                  </button>
                </div>

                {customerSectionOpen && (
                  <div className="border-t border-stone-100 px-3 pb-3 pt-3 space-y-2">
                    <Input placeholder="Search customer by name, phone, or email" value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} />
                    {filteredCustomers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {filteredCustomers.map((customer) => (
                          <button key={customer.id} type="button" onClick={() => selectCustomer(customer)} className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${selectedCustomerId === customer.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'}`}>
                            {getCustomerDisplayName(customer)}
                          </button>
                        ))}
                      </div>
                    )}
                    {selectedCustomer && (
                      <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                        <div>
                          <div className="font-semibold text-stone-900">{getCustomerDisplayName(selectedCustomer)}</div>
                          <div className="text-stone-500">{selectedCustomer.phone || 'No phone'}</div>
                        </div>
                        <button type="button" onClick={() => { setSelectedCustomerId(null); setCustomerSearch(''); setCustomerName(''); setCustomerPhone(''); setIsCreditSale(false); }} className="text-stone-400 hover:text-stone-600 transition">Clear</button>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <Input placeholder="Customer name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                      <Input placeholder="Phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                    </div>
                    <Input placeholder="Sale notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                    <div className="grid gap-2 grid-cols-2">
                      <label className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                        <input type="checkbox" checked={isCreditSale} onChange={(e) => setIsCreditSale(e.target.checked)} />
                        Credit sale
                      </label>
                      <Input type="date" value={creditDueDate} onChange={(e) => setCreditDueDate(e.target.value)} disabled={!isCreditSale} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Discount — applies with or without a customer */}
            <div className="space-y-2">
              <SectionLabel
                action={
                  manualDiscount > 0 ? (
                    <button
                      type="button"
                      onClick={() => { setDiscountType('AMOUNT'); setDiscountValue('0'); }}
                      className="text-[11px] font-semibold text-stone-400 hover:text-stone-600 transition"
                    >
                      Remove
                    </button>
                  ) : undefined
                }
              >
                Discount
              </SectionLabel>
              <div className="flex items-center gap-1.5">
                <div className="flex h-9 shrink-0 overflow-hidden rounded-lg border border-stone-200">
                  {(['AMOUNT', 'PERCENT'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setDiscountType(type)}
                      className={`px-3 text-xs font-semibold transition ${
                        discountType === type
                          ? 'bg-stone-900 text-white'
                          : 'bg-white text-stone-500 hover:bg-stone-50'
                      }`}
                    >
                      {type === 'PERCENT' ? '%' : currencySymbol}
                    </button>
                  ))}
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max={discountType === 'PERCENT' ? MAX_DISCOUNT_PERCENT : undefined}
                  placeholder={discountType === 'PERCENT' ? 'Discount %' : 'Discount amount'}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="min-w-0 flex-1"
                />
                <div className={`w-24 shrink-0 text-right text-sm font-bold ${manualDiscount > 0 ? 'text-amber-600' : 'text-stone-300'}`}>
                  {manualDiscount > 0 ? `−${money(manualDiscount, currencySymbol)}` : money(0, currencySymbol)}
                </div>
              </div>
              {discountPercentTooHigh && (
                <div className="text-[11px] text-red-600">Percentage discount cannot exceed 100%.</div>
              )}
            </div>

            {/* Payment */}
            {!isCreditSale ? (
              <div className="space-y-2">
                <SectionLabel>Payment</SectionLabel>
                {!canAcceptCash && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">Open a register session first to accept cash payments.</div>
                )}
                {/* Quick method buttons */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(['Cash', 'Card', 'E-Wallet', 'Bank Transfer'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      disabled={method === 'Cash' && !canAcceptCash}
                      onClick={() => updatePaymentLine(payments[0].id, { method })}
                      className={`rounded-lg border px-1 py-2 text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-40 ${
                        payments.length === 1 && payments[0].method === method
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300 hover:bg-white'
                      }`}
                    >
                      {method === 'Bank Transfer' ? 'Bank' : method}
                    </button>
                  ))}
                </div>

                {payments.map((payment) => {
                  const exactAmount = getExactAmountForLine(payment.id);
                  const quickAmounts = getQuickCashAmounts(exactAmount).filter((amount) => amount !== exactAmount);
                  return (
                    <div key={payment.id} className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <select
                          aria-label="Payment method"
                          className="h-9 w-28 shrink-0 rounded-lg border border-stone-200 bg-white px-2 text-sm text-stone-900 outline-none focus:border-emerald-500"
                          value={payment.method}
                          onChange={(e) => updatePaymentLine(payment.id, { method: e.target.value as PaymentMethod })}
                        >
                          {PAYMENT_METHODS.map((method) => (
                            <option key={method} value={method} disabled={method === 'Cash' && !canAcceptCash}>
                              {method === 'Cash' && !canAcceptCash ? 'Cash (register required)' : method}
                            </option>
                          ))}
                        </select>
                        <Input
                          type="number"
                          step="0.01"
                          aria-label={payment.method === 'Cash' ? 'Cash received' : 'Payment amount'}
                          placeholder={payment.method === 'Cash' ? 'Cash received' : 'Amount'}
                          value={payment.amount}
                          onChange={(e) => updatePaymentLine(payment.id, { amount: e.target.value })}
                          className="min-w-32 flex-1"
                        />
                        <button type="button" aria-label="Remove payment line" title="Remove" onClick={() => removePaymentLine(payment.id)} disabled={payments.length === 1} className="shrink-0 rounded-lg px-2.5 text-stone-400 hover:text-red-500 disabled:opacity-30 transition">✕</button>
                      </div>
                      {requiresReferenceNumber(payment.method) && (
                        <Input
                          placeholder={payment.method === 'Card' ? 'Card reference' : payment.method === 'E-Wallet' ? 'E-wallet reference' : 'Bank transfer reference'}
                          value={payment.referenceNumber}
                          onChange={(e) => updatePaymentLine(payment.id, { referenceNumber: e.target.value })}
                        />
                      )}
                      {payment.method === 'Cash' && (
                        <div className="flex flex-wrap gap-1.5">
                          <Button type="button" variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => setPaymentLineAmount(payment.id, exactAmount)}>Exact</Button>
                          {quickAmounts.map((amount) => (
                            <Button key={`${payment.id}-${amount}`} type="button" variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => setPaymentLineAmount(payment.id, amount)}>{money(amount, currencySymbol)}</Button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" onClick={addPaymentLine} className="text-xs text-stone-500 hover:text-stone-700 transition">+ Split payment</button>
              </div>
            ) : (
              <div className="space-y-2">
                <SectionLabel>Payment</SectionLabel>
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700">
                  This sale will be posted to customer receivables.
                </div>
              </div>
            )}

            {/* Totals */}
            <div className="space-y-1 border-t border-stone-100 pt-3">
              <div className="flex justify-between text-sm text-stone-500"><span>Subtotal</span><span>{money(subtotal, currencySymbol)}</span></div>
              {manualDiscount > 0 && <div className="flex justify-between text-sm text-amber-600"><span>{getDiscountLabel({ discountType, discountValue: manualDiscountValue })}</span><span>−{money(manualDiscount, currencySymbol)}</span></div>}
              <div className="flex justify-between text-sm text-stone-500"><span>Tax ({taxRate}%)</span><span>{money(taxAmount, currencySymbol)}</span></div>
              <div className="flex items-center justify-between rounded-xl bg-stone-900 px-4 py-3">
                <span className="text-sm font-semibold text-stone-400">Total</span>
                <span className="text-2xl font-black text-white">{money(total, currencySymbol)}</span>
              </div>
              {!isCreditSale && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2">
                    <div className="text-[11px] text-stone-400">Remaining</div>
                    <div className={`text-base font-black ${paymentSummary.remainingAmount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{money(paymentSummary.remainingAmount, currencySymbol)}</div>
                  </div>
                  <div className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2">
                    <div className="text-[11px] text-stone-400">Change due</div>
                    <div className={`text-base font-black ${paymentSummary.changeDue > 0 ? 'text-emerald-600' : 'text-stone-400'}`}>{money(paymentSummary.changeDue, currencySymbol)}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Feedback */}
            {parkedFeedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{parkedFeedback}</div>}
            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

            {/* Dominant CTA */}
            <button
              type="button"
              disabled={!canCompleteSale}
              onClick={() => void completeSale()}
              className="flex w-full items-center justify-between rounded-xl bg-emerald-600 px-4 py-4 text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="text-base font-black">{loading ? 'Processing…' : !isOnline ? 'Queue offline sale' : 'Complete sale'}</span>
              <span className="rounded bg-emerald-500/60 px-2 py-0.5 text-xs font-bold">F9</span>
            </button>

            {/* Secondary actions */}
            <div className="grid grid-cols-3 gap-2">
              <Button type="button" variant="secondary" disabled={!cart.length || loading || Boolean(holding)} onClick={() => void saveCheckoutDraft('SAVED_CART')} className="text-xs">
                {holding === 'SAVED_CART' ? 'Saving…' : 'Save cart'}
              </Button>
              <Button type="button" variant="secondary" disabled={!cart.length || loading || Boolean(holding)} onClick={() => void saveCheckoutDraft('QUOTE')} className="text-xs">
                {holding === 'QUOTE' ? 'Saving…' : 'Quote'}
              </Button>
              <Button type="button" variant="secondary" disabled={!cart.length || loading || Boolean(holding)} onClick={requestClearCart} className="text-xs">
                Clear  F4
              </Button>
            </div>

            {/* Saved checkouts — only when there are parked sales */}
            {parkedSales.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-stone-200">
                <div className="flex items-center justify-between border-b border-stone-100 px-3 py-2.5">
                  <span className="text-xs font-semibold text-stone-600">Saved checkouts</span>
                  <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-600">{parkedSales.length}</span>
                </div>
                <div className="divide-y divide-stone-100">
                  {parkedSales.slice(0, showAllParkedSales ? undefined : 3).map((parkedSale) => (
                    <div key={parkedSale.id} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${parkedSale.type === 'QUOTE' ? 'bg-sky-100 text-sky-700' : 'bg-amber-100 text-amber-700'}`}>
                            {parkedSale.type === 'QUOTE' ? 'QUOTE' : 'CART'}
                          </span>
                          <span className="text-xs font-semibold text-stone-700">{money(parkedSale.totalAmount, currencySymbol)}</span>
                          <span className="text-[11px] text-stone-400">{parkedSale.itemCount} item{parkedSale.itemCount !== 1 ? 's' : ''}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-stone-400">
                          {parkedSale.cashierName}{parkedSale.customerName ? ` / ${parkedSale.customerName}` : ''}{parkedSale.quoteReference ? ` · ${parkedSale.quoteReference}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button type="button" disabled={resumeLoadingId === parkedSale.id || cancelLoadingId === parkedSale.id} onClick={() => void resumeParkedSale(parkedSale)} className="h-8 px-3 text-xs">
                          {resumeLoadingId === parkedSale.id ? '…' : parkedSale.type === 'QUOTE' ? 'Load' : 'Resume'}
                        </Button>
                        <Button type="button" variant="danger" disabled={resumeLoadingId === parkedSale.id || cancelLoadingId === parkedSale.id} onClick={() => void cancelParkedSale(parkedSale)} className="h-8 px-3 text-xs">
                          {cancelLoadingId === parkedSale.id ? '…' : '✕'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {parkedSales.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllParkedSales(!showAllParkedSales)}
                    className="w-full border-t border-stone-100 py-2 text-xs font-semibold text-stone-500 hover:bg-stone-50 transition"
                  >
                    {showAllParkedSales ? 'Show less' : `View ${parkedSales.length - 3} more`}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
