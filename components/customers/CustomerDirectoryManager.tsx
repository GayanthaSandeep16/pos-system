'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Pagination from '@/components/ui/Pagination';
import { dateTime, money, shortDate } from '@/lib/format';
import {
  customerCreditStatusTone,
  customerTypeTone,
  getCustomerCreditStatusLabel,
  getCustomerDisplayName,
  getCustomerTypeLabel,
  normalizeCustomerCreditStatus
} from '@/lib/customers';

type CustomerSale = {
  id: string;
  saleNumber: string;
  receiptNumber: string;
  paymentMethod: string;
  isCreditSale: boolean;
  totalAmount: string;
  createdAt: string;
};

type ReceivablePayment = {
  id: string;
  amount: string;
  method: string;
  referenceNumber: string | null;
  paidAt: string;
  createdAt: string;
  createdByUser: {
    id: string;
    name: string | null;
    email: string;
  };
};

type CreditLedger = {
  id: string;
  dueDate: string;
  originalAmount: string;
  balance: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  sale?: {
    id: string;
    saleNumber: string;
    receiptNumber: string;
    totalAmount: string;
    createdAt: string;
  } | null;
  payments: ReceivablePayment[];
};

export type CustomerRecord = {
  id: string;
  type: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  contactPerson: string | null;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  totalSpend: number;
  purchaseCount: number;
  lastPurchaseAt: string | null;
  receivableBalance: number;
};

type CustomerCore = Omit<CustomerRecord, 'totalSpend' | 'purchaseCount' | 'lastPurchaseAt' | 'receivableBalance'>;

type CustomerDetail = CustomerCore & {
  sales: CustomerSale[];
  creditLedgers: CreditLedger[];
};

type CustomerForm = {
  type: 'INDIVIDUAL' | 'BUSINESS';
  firstName: string;
  lastName: string;
  businessName: string;
  contactPerson: string;
  taxId: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  isActive: boolean;
};

type PaymentDraft = {
  customerCreditLedgerId: string;
  amount: string;
  method: 'Cash' | 'Card' | 'E-Wallet' | 'Bank Transfer';
  referenceNumber: string;
  paidAt: string;
};

function blankForm(): CustomerForm {
  return {
    type: 'INDIVIDUAL',
    firstName: '',
    lastName: '',
    businessName: '',
    contactPerson: '',
    taxId: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
    isActive: true
  };
}

function formFromCustomer(customer: CustomerCore): CustomerForm {
  return {
    type: customer.type === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL',
    firstName: customer.firstName ?? '',
    lastName: customer.lastName ?? '',
    businessName: customer.businessName ?? '',
    contactPerson: customer.contactPerson ?? '',
    taxId: customer.taxId ?? '',
    phone: customer.phone ?? '',
    email: customer.email ?? '',
    address: customer.address ?? '',
    notes: customer.notes ?? '',
    isActive: customer.isActive
  };
}

function paymentDraftFromCustomer(customer?: CustomerDetail | null): PaymentDraft {
  const ledger = customer?.creditLedgers.find((entry) => Number(entry.balance) > 0);
  return {
    customerCreditLedgerId: ledger?.id ?? '',
    amount: ledger?.balance ?? '0',
    method: 'Cash',
    referenceNumber: '',
    paidAt: new Date().toISOString().slice(0, 10)
  };
}

function computeStatsFromDetail(detail: CustomerDetail) {
  return {
    purchaseCount: detail.sales.length,
    lastPurchaseAt: detail.sales[0]?.createdAt ?? null,
    totalSpend: detail.sales.reduce((sum, sale) => sum + Number(sale.totalAmount), 0),
    receivableBalance: detail.creditLedgers.reduce((sum, ledger) => sum + Number(ledger.balance), 0)
  };
}

function toCustomerRecord(detail: CustomerDetail): CustomerRecord {
  return {
    id: detail.id,
    type: detail.type,
    firstName: detail.firstName,
    lastName: detail.lastName,
    businessName: detail.businessName,
    contactPerson: detail.contactPerson,
    taxId: detail.taxId,
    phone: detail.phone,
    email: detail.email,
    address: detail.address,
    notes: detail.notes,
    isActive: detail.isActive,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    ...computeStatsFromDetail(detail)
  };
}

const CUSTOMERS_PAGE_SIZE = 3;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type CustomerFieldErrors = Partial<Record<
  'firstName' | 'lastName' | 'businessName' | 'contactPerson' | 'taxId' | 'phone' | 'email' | 'address' | 'notes',
  string
>>;

function validateCustomerForm(form: CustomerForm): CustomerFieldErrors {
  const errors: CustomerFieldErrors = {};

  if (form.type === 'BUSINESS') {
    if (!form.businessName.trim()) {
      errors.businessName = 'Business customers need a business name.';
    } else if (form.businessName.trim().length > 160) {
      errors.businessName = 'Business name must be 160 characters or fewer.';
    }
  } else if (!form.firstName.trim() && !form.lastName.trim()) {
    errors.firstName = 'Enter at least a first name or last name.';
  }

  if (form.firstName.trim().length > 80) {
    errors.firstName = 'First name must be 80 characters or fewer.';
  }
  if (form.lastName.trim().length > 80) {
    errors.lastName = 'Last name must be 80 characters or fewer.';
  }
  if (form.contactPerson.trim().length > 120) {
    errors.contactPerson = 'Contact person must be 120 characters or fewer.';
  }
  if (form.taxId.trim().length > 80) {
    errors.taxId = 'Tax ID must be 80 characters or fewer.';
  }
  if (form.phone.trim().length > 40) {
    errors.phone = 'Phone must be 40 characters or fewer.';
  }

  const email = form.email.trim();
  if (email && !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (form.address.trim().length > 255) {
    errors.address = 'Address must be 255 characters or fewer.';
  }
  if (form.notes.trim().length > 500) {
    errors.notes = 'Notes must be 500 characters or fewer.';
  }

  return errors;
}

function payloadFromForm(form: CustomerForm) {
  return {
    type: form.type,
    firstName: form.firstName || null,
    lastName: form.lastName || null,
    businessName: form.businessName || null,
    contactPerson: form.contactPerson || null,
    taxId: form.taxId || null,
    phone: form.phone || null,
    email: form.email || null,
    address: form.address || null,
    notes: form.notes || null,
    isActive: form.isActive
  };
}

export default function CustomerDirectoryManager({
  customers,
  currencySymbol
}: {
  customers: CustomerRecord[];
  currencySymbol: string;
}) {
  const [records, setRecords] = useState(customers);
  const [selectedId, setSelectedId] = useState<string | null>(customers[0]?.id ?? null);
  const [form, setForm] = useState<CustomerForm>(customers[0] ? formFromCustomer(customers[0]) : blankForm());
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft>(paymentDraftFromCustomer(null));
  const [detailCache, setDetailCache] = useState<Record<string, CustomerDetail>>({});
  const [detailError, setDetailError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [fieldErrors, setFieldErrors] = useState<CustomerFieldErrors>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [postingPayment, setPostingPayment] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderNotice, setReminderNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  function updateField(field: keyof CustomerFieldErrors, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  const selectedCustomer = useMemo(
    () => records.find((customer) => customer.id === selectedId) ?? null,
    [records, selectedId]
  );

  const selectedDetail = selectedId ? detailCache[selectedId] ?? null : null;
  const detailLoading = Boolean(selectedId) && !selectedDetail && !detailError;

  const hasOverdueReceivables = useMemo(
    () =>
      Boolean(
        selectedDetail?.creditLedgers.some(
          (ledger) => normalizeCustomerCreditStatus(ledger.status, ledger.dueDate, Number(ledger.balance)) === 'OVERDUE'
        )
      ),
    [selectedDetail]
  );

  useEffect(() => {
    if (!selectedId || detailCache[selectedId]) {
      return;
    }

    let cancelled = false;

    fetch(`/api/customers/${selectedId}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({ error: 'Unable to load customer history.' }));
        if (cancelled) {
          return;
        }
        if (!response.ok || !data?.customer) {
          setDetailError(data?.error ?? 'Unable to load customer history.');
          return;
        }
        setDetailCache((current) => ({ ...current, [selectedId]: data.customer }));
        setPaymentDraft(paymentDraftFromCustomer(data.customer));
      })
      .catch(() => {
        if (!cancelled) {
          setDetailError('Unable to load customer history.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, detailCache]);

  const filteredCustomers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return records.filter((customer) => {
      if (!term) {
        return true;
      }

      return [
        getCustomerDisplayName(customer),
        customer.phone ?? '',
        customer.email ?? '',
        customer.businessName ?? '',
        customer.contactPerson ?? ''
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [query, records]);

  const customersPageCount = Math.max(1, Math.ceil(filteredCustomers.length / CUSTOMERS_PAGE_SIZE));
  const customersPage = Math.min(page, customersPageCount);
  const pagedCustomers = useMemo(
    () => filteredCustomers.slice((customersPage - 1) * CUSTOMERS_PAGE_SIZE, customersPage * CUSTOMERS_PAGE_SIZE),
    [filteredCustomers, customersPage]
  );

  function applyCustomerDetail(detail: CustomerDetail) {
    setDetailCache((current) => ({ ...current, [detail.id]: detail }));
    const record = toCustomerRecord(detail);
    setRecords((current) => {
      const exists = current.some((item) => item.id === record.id);
      return exists
        ? current.map((item) => (item.id === record.id ? record : item))
        : [record, ...current];
    });
    return record;
  }

  function selectCustomerRecord(customer: CustomerRecord) {
    setSelectedId(customer.id);
    setForm(formFromCustomer(customer));
    setPaymentDraft(paymentDraftFromCustomer(detailCache[customer.id] ?? null));
    setFieldErrors({});
    setError('');
    setSuccess('');
    setDetailError('');
    setReminderNotice(null);
  }

  function startNewCustomer() {
    setSelectedId(null);
    setForm(blankForm());
    setPaymentDraft(paymentDraftFromCustomer(null));
    setFieldErrors({});
    setError('');
    setSuccess('');
    setDetailError('');
  }

  async function saveCustomer() {
    setError('');
    setSuccess('');

    const errors = validateCustomerForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please fix the highlighted fields.');
      return;
    }
    setFieldErrors({});
    setSaving(true);

    const response = await fetch(selectedCustomer ? `/api/customers/${selectedCustomer.id}` : '/api/customers', {
      method: selectedCustomer ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadFromForm(form))
    });

    const data = await response.json().catch(() => ({ error: 'Unable to save customer.' }));
    setSaving(false);

    if (!response.ok) {
      setError(data.error ?? 'Unable to save customer.');
      return;
    }

    const detail: CustomerDetail = data.customer;
    applyCustomerDetail(detail);
    setForm(formFromCustomer(detail));
    setPaymentDraft(paymentDraftFromCustomer(detail));

    if (selectedCustomer) {
      setSuccess('Customer updated.');
      return;
    }

    setSelectedId(detail.id);
    setQuery('');
    setPage(1);
    setSuccess('Customer created.');
  }

  async function sendOverdueReminder() {
    if (!selectedCustomer) {
      return;
    }

    setReminderNotice(null);
    setSendingReminder(true);

    const response = await fetch(`/api/customers/${selectedCustomer.id}/credit-reminder`, { method: 'POST' });
    const data = await response.json().catch(() => ({ error: 'Unable to send the overdue reminder email.' }));
    setSendingReminder(false);

    if (!response.ok) {
      setReminderNotice({ tone: 'error', message: data.error ?? 'Unable to send the overdue reminder email.' });
      return;
    }

    setReminderNotice({
      tone: 'success',
      message: `Reminder emailed to ${data.reminder.email} covering ${data.reminder.entryCount} overdue receivable(s).`
    });
  }

  async function postPayment() {
    if (!selectedCustomer) {
      return;
    }

    setError('');
    setSuccess('');

    const amount = Number(paymentDraft.amount);
    if (!paymentDraft.customerCreditLedgerId) {
      setError('Select a receivable to apply the payment to.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    if (amount > 999999.99) {
      setError('Payment amount is too large.');
      return;
    }
    if (paymentDraft.referenceNumber.trim().length > 80) {
      setError('Reference number must be 80 characters or fewer.');
      return;
    }
    if (!paymentDraft.paidAt.trim()) {
      setError('Payment date is required.');
      return;
    }

    setPostingPayment(true);

    const response = await fetch(`/api/customers/${selectedCustomer.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RECORD_PAYMENT',
        customerCreditLedgerId: paymentDraft.customerCreditLedgerId,
        amount: Number(paymentDraft.amount),
        method: paymentDraft.method,
        referenceNumber: paymentDraft.referenceNumber || null,
        paidAt: paymentDraft.paidAt
      })
    });

    const data = await response.json().catch(() => ({ error: 'Unable to post receivable payment.' }));
    setPostingPayment(false);

    if (!response.ok) {
      setError(data.error ?? 'Unable to post receivable payment.');
      return;
    }

    const detail: CustomerDetail = data.customer;
    applyCustomerDetail(detail);
    setPaymentDraft(paymentDraftFromCustomer(detail));
    setSuccess('Receivable payment posted.');
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Customer directory</div>
              <h2 className="mt-2 text-xl font-black text-stone-900">{selectedCustomer ? 'Edit customer' : 'New customer'}</h2>
            </div>
            <Button type="button" variant="secondary" onClick={startNewCustomer}>New</Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <select className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm" value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as CustomerForm['type'] }))}>
              <option value="INDIVIDUAL">Individual</option>
              <option value="BUSINESS">Business</option>
            </select>
            <select className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm" value={form.isActive ? 'active' : 'archived'} onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.value === 'active' }))}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
            <div>
              <Input
                placeholder="First name"
                value={form.firstName}
                onChange={(event) => updateField('firstName', event.target.value)}
                maxLength={80}
                aria-invalid={Boolean(fieldErrors.firstName)}
                className={fieldErrors.firstName ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.firstName ? <p className="mt-1 text-xs text-red-600">{fieldErrors.firstName}</p> : null}
            </div>
            <div>
              <Input
                placeholder="Last name"
                value={form.lastName}
                onChange={(event) => updateField('lastName', event.target.value)}
                maxLength={80}
                aria-invalid={Boolean(fieldErrors.lastName)}
                className={fieldErrors.lastName ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.lastName ? <p className="mt-1 text-xs text-red-600">{fieldErrors.lastName}</p> : null}
            </div>
            <div>
              <Input
                placeholder="Business name"
                value={form.businessName}
                onChange={(event) => updateField('businessName', event.target.value)}
                maxLength={160}
                aria-invalid={Boolean(fieldErrors.businessName)}
                className={fieldErrors.businessName ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.businessName ? <p className="mt-1 text-xs text-red-600">{fieldErrors.businessName}</p> : null}
            </div>
            <div>
              <Input
                placeholder="Contact person"
                value={form.contactPerson}
                onChange={(event) => updateField('contactPerson', event.target.value)}
                maxLength={120}
                aria-invalid={Boolean(fieldErrors.contactPerson)}
                className={fieldErrors.contactPerson ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.contactPerson ? <p className="mt-1 text-xs text-red-600">{fieldErrors.contactPerson}</p> : null}
            </div>
            <div>
              <Input
                type="tel"
                placeholder="Phone"
                value={form.phone}
                onChange={(event) => updateField('phone', event.target.value)}
                maxLength={40}
                aria-invalid={Boolean(fieldErrors.phone)}
                className={fieldErrors.phone ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.phone ? <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p> : null}
            </div>
            <div>
              <Input
                type="email"
                placeholder="Email"
                value={form.email}
                onChange={(event) => updateField('email', event.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                className={fieldErrors.email ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.email ? <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p> : null}
            </div>
            <div>
              <Input
                placeholder="Tax ID / company reference"
                value={form.taxId}
                onChange={(event) => updateField('taxId', event.target.value)}
                maxLength={80}
                aria-invalid={Boolean(fieldErrors.taxId)}
                className={fieldErrors.taxId ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.taxId ? <p className="mt-1 text-xs text-red-600">{fieldErrors.taxId}</p> : null}
            </div>
            <div>
              <Input
                placeholder="Address"
                value={form.address}
                onChange={(event) => updateField('address', event.target.value)}
                maxLength={255}
                aria-invalid={Boolean(fieldErrors.address)}
                className={fieldErrors.address ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              />
              {fieldErrors.address ? <p className="mt-1 text-xs text-red-600">{fieldErrors.address}</p> : null}
            </div>
          </div>

          <div className="mt-3">
            <textarea
              className={`min-h-24 w-full rounded-2xl border bg-white/88 px-4 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 hover:border-stone-300 focus:bg-white focus:ring-4 ${
                fieldErrors.notes
                  ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10'
                  : 'border-stone-200 focus:border-emerald-500 focus:ring-emerald-500/10'
              }`}
              placeholder="Notes"
              value={form.notes}
              maxLength={500}
              aria-invalid={Boolean(fieldErrors.notes)}
              onChange={(event) => updateField('notes', event.target.value)}
            />
            {fieldErrors.notes ? <p className="mt-1 text-xs text-red-600">{fieldErrors.notes}</p> : null}
          </div>

          {error ? <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
          {success ? <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}

          <div className="mt-4 flex gap-2">
            <Button type="button" onClick={() => void saveCustomer()} disabled={saving}>
              {saving ? 'Saving...' : selectedCustomer ? 'Update customer' : 'Create customer'}
            </Button>
            {selectedCustomer ? <Button type="button" variant="ghost" onClick={startNewCustomer}>Cancel</Button> : null}
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Growth view</div>
              <h2 className="mt-2 text-xl font-black text-stone-900">Customers</h2>
            </div>
            <Input
              placeholder="Search by name, phone, email, business..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="space-y-3">
            {pagedCustomers.map((customer) => (
              <button key={customer.id} type="button" onClick={() => selectCustomerRecord(customer)} className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === customer.id ? 'border-emerald-300 bg-emerald-50/60' : 'border-stone-200 bg-white hover:border-stone-300'}`}>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="font-semibold text-stone-900">{getCustomerDisplayName(customer)}</div>
                      <Badge tone={customerTypeTone(customer.type)}>{getCustomerTypeLabel(customer.type)}</Badge>
                      {!customer.isActive ? <Badge tone="red">Archived</Badge> : null}
                    </div>
                    <div className="mt-1 text-sm text-stone-500">{customer.phone || 'No phone'}{customer.email ? ` / ${customer.email}` : ''}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm lg:min-w-[280px]">
                    <div><div className="text-xs uppercase tracking-[0.14em] text-stone-400">Spend</div><div className="font-semibold text-stone-900">{money(customer.totalSpend, currencySymbol)}</div></div>
                    <div><div className="text-xs uppercase tracking-[0.14em] text-stone-400">Last purchase</div><div className="font-semibold text-stone-900">{customer.lastPurchaseAt ? shortDate(customer.lastPurchaseAt) : 'No sales yet'}</div></div>
                    <div><div className="text-xs uppercase tracking-[0.14em] text-stone-400">Receivables</div><div className="font-semibold text-stone-900">{money(customer.receivableBalance, currencySymbol)}</div></div>
                  </div>
                </div>
              </button>
            ))}

            {!filteredCustomers.length ? <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No customers matched that search.</div> : null}
          </div>

          <Pagination
            page={customersPage}
            pageCount={customersPageCount}
            totalCount={filteredCustomers.length}
            pageSize={CUSTOMERS_PAGE_SIZE}
            onPageChange={setPage}
          />
        </Card>
      </div>

      {selectedCustomer ? (
        <Card>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black text-stone-900">{getCustomerDisplayName(selectedCustomer)}</h2>
              <Badge tone={customerTypeTone(selectedCustomer.type)}>{getCustomerTypeLabel(selectedCustomer.type)}</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasOverdueReceivables ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void sendOverdueReminder()}
                  disabled={sendingReminder || !selectedCustomer.email}
                  title={selectedCustomer.email ? undefined : 'Add an email address to this customer first.'}
                >
                  {sendingReminder ? 'Sending...' : 'Email overdue reminder'}
                </Button>
              ) : null}
              <Link
                href={`/print/customer-statement/${selectedCustomer.id}`}
                target="_blank"
                className="inline-flex h-11 items-center justify-center rounded-2xl border border-stone-200 bg-white px-4 text-sm font-semibold text-stone-800 shadow-[0_12px_24px_-18px_rgba(28,25,23,0.32)] transition duration-200 hover:-translate-y-0.5 hover:border-stone-300 hover:bg-stone-50"
              >
                Print statement
              </Link>
              <Link
                href={`/print/customer-statement/${selectedCustomer.id}?openOnly=1`}
                target="_blank"
                className="inline-flex h-11 items-center justify-center rounded-2xl border border-emerald-700/90 bg-[linear-gradient(180deg,#059669,#047857)] px-4 text-sm font-semibold text-white shadow-[0_18px_30px_-20px_rgba(5,150,105,0.9)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_22px_36px_-20px_rgba(5,150,105,0.85)]"
              >
                Print open receivables
              </Link>
            </div>
          </div>

          {reminderNotice ? (
            <div
              className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
                reminderNotice.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {reminderNotice.message}
            </div>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-2">
            <div>
              <div className="mb-3 text-sm font-semibold text-stone-900">Recent sales</div>
              <div className="space-y-3">
                {!selectedDetail ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">
                    {detailLoading ? 'Loading purchase history...' : detailError || 'Unable to load purchase history.'}
                  </div>
                ) : selectedDetail.sales.length ? (
                  selectedDetail.sales.slice(0, 12).map((sale) => (
                    <div key={sale.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-stone-900">{sale.saleNumber}</div>
                          <div className="text-xs text-stone-500">{dateTime(sale.createdAt)}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-stone-900">{money(sale.totalAmount, currencySymbol)}</div>
                          {sale.isCreditSale ? <Badge tone="amber">Credit</Badge> : null}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No completed sales yet.</div>
                )}
              </div>
            </div>

            <div>
              <div className="mb-3 text-sm font-semibold text-stone-900">Receivables</div>
              <div className="space-y-3">
                {!selectedDetail ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">
                    {detailLoading ? 'Loading receivables...' : detailError || 'Unable to load receivables.'}
                  </div>
                ) : selectedDetail.creditLedgers.length ? (
                  selectedDetail.creditLedgers.map((ledger) => {
                    const status = normalizeCustomerCreditStatus(ledger.status, ledger.dueDate, Number(ledger.balance));
                    return (
                      <div key={ledger.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="font-semibold text-stone-900">{ledger.sale?.saleNumber ?? 'Credit sale'}</div>
                            <div className="text-xs text-stone-500">Due {shortDate(ledger.dueDate)}</div>
                          </div>
                          <Badge tone={customerCreditStatusTone(status)}>{getCustomerCreditStatusLabel(status)}</Badge>
                        </div>
                        <div className="mt-3 flex justify-between text-sm"><span>Original</span><span className="font-semibold text-stone-900">{money(ledger.originalAmount, currencySymbol)}</span></div>
                        <div className="mt-1 flex justify-between text-sm"><span>Balance</span><span className="font-semibold text-stone-900">{money(ledger.balance, currencySymbol)}</span></div>
                        <div className="mt-3 space-y-2">
                          {ledger.payments.map((payment) => (
                            <div key={payment.id} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700">
                              <div className="flex justify-between gap-3"><span>{payment.method}</span><span>{money(payment.amount, currencySymbol)}</span></div>
                              <div className="mt-1 text-xs text-stone-500">{shortDate(payment.paidAt)} by {payment.createdByUser.name ?? payment.createdByUser.email}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No receivables posted for this customer.</div>
                )}
              </div>

              {selectedDetail?.creditLedgers.some((ledger) => Number(ledger.balance) > 0) ? (
                <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
                  <div className="text-sm font-semibold text-stone-900">Post receivable payment</div>
                  <div className="mt-3 grid gap-3">
                    <select className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm" value={paymentDraft.customerCreditLedgerId} onChange={(event) => {
                      const ledger = selectedDetail.creditLedgers.find((entry) => entry.id === event.target.value);
                      setPaymentDraft((current) => ({ ...current, customerCreditLedgerId: event.target.value, amount: ledger?.balance ?? current.amount }));
                    }}>
                      {selectedDetail.creditLedgers.filter((ledger) => Number(ledger.balance) > 0).map((ledger) => (
                        <option key={ledger.id} value={ledger.id}>{ledger.sale?.saleNumber ?? 'Credit sale'} / {money(ledger.balance, currencySymbol)}</option>
                      ))}
                    </select>
                    <Input type="number" step="0.01" value={paymentDraft.amount} onChange={(event) => setPaymentDraft((current) => ({ ...current, amount: event.target.value }))} />
                    <select className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm" value={paymentDraft.method} onChange={(event) => setPaymentDraft((current) => ({ ...current, method: event.target.value as PaymentDraft['method'] }))}>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="E-Wallet">E-Wallet</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                    <Input placeholder="Reference number" value={paymentDraft.referenceNumber} onChange={(event) => setPaymentDraft((current) => ({ ...current, referenceNumber: event.target.value }))} />
                    <Input type="date" value={paymentDraft.paidAt} onChange={(event) => setPaymentDraft((current) => ({ ...current, paidAt: event.target.value }))} />
                  </div>
                  <div className="mt-4">
                    <Button type="button" onClick={() => void postPayment()} disabled={postingPayment}>
                      {postingPayment ? 'Posting...' : 'Post payment'}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
