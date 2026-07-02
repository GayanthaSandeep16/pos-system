'use client';

import { useMemo, useState } from 'react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Pagination from '@/components/ui/Pagination';

export type Supplier = {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  _count?: { purchases: number };
};

const SUPPLIERS_PAGE_SIZE = 3;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+\-\s()]{7,40}$/;

type SupplierForm = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
};

type FieldErrors = Partial<Record<keyof SupplierForm, string>>;

function validateForm(form: SupplierForm): FieldErrors {
  const errors: FieldErrors = {};

  const name = form.name.trim();
  if (!name) {
    errors.name = 'Supplier name is required.';
  } else if (name.length < 2) {
    errors.name = 'Supplier name must be at least 2 characters.';
  } else if (name.length > 120) {
    errors.name = 'Supplier name must be 120 characters or fewer.';
  }

  if (form.contactName.trim().length > 120) {
    errors.contactName = 'Contact name must be 120 characters or fewer.';
  }

  const email = form.email.trim();
  if (email && !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  const phone = form.phone.trim();
  if (phone && !PHONE_PATTERN.test(phone)) {
    errors.phone = 'Enter a valid phone number (digits, spaces, +, -, ( ) only).';
  }

  if (form.address.trim().length > 200) {
    errors.address = 'Address must be 200 characters or fewer.';
  }

  if (form.notes.trim().length > 500) {
    errors.notes = 'Notes must be 500 characters or fewer.';
  }

  return errors;
}

export default function SupplierManager({
  initialSuppliers,
  currencySymbol: _currencySymbol
}: {
  initialSuppliers: Supplier[];
  currencySymbol: string;
}) {
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<SupplierForm>({
    name: '',
    contactName: '',
    email: '',
    phone: '',
    address: '',
    notes: ''
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function updateField(field: keyof SupplierForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function saveSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const errors = validateForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please fix the highlighted fields.');
      return;
    }
    setFieldErrors({});

    const response = await fetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });

    const data = await response.json().catch(() => ({ error: 'Failed to save supplier.' }));
    if (!response.ok) {
      setError(data.error ?? 'Failed to save supplier.');
      return;
    }

    setSuppliers((current) => [
      {
        ...data.supplier,
        _count: { purchases: 0 }
      },
      ...current
    ]);
    setQuery('');
    setPage(1);
    setForm({ name: '', contactName: '', email: '', phone: '', address: '', notes: '' });
    setSuccess('Supplier created successfully.');
  }

  async function toggleSupplier(supplier: Supplier) {
    const confirmed = window.confirm(`${supplier.isActive ? 'Archive' : 'Restore'} ${supplier.name}?`);
    if (!confirmed) {
      return;
    }

    const response = await fetch(`/api/suppliers/${supplier.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !supplier.isActive })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.supplier) {
      setError(data?.error ?? 'Unable to update supplier.');
      return;
    }

    setSuppliers((current) =>
      current.map((item) =>
        item.id === supplier.id
          ? {
              ...item,
              ...data.supplier,
              _count: item._count
            }
          : item
      )
    );
  }

  const filteredSuppliers = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return suppliers;
    }

    return suppliers.filter((supplier) =>
      [supplier.name, supplier.contactName ?? '', supplier.email ?? '', supplier.phone ?? '', supplier.address ?? '']
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [query, suppliers]);

  const suppliersPageCount = Math.max(1, Math.ceil(filteredSuppliers.length / SUPPLIERS_PAGE_SIZE));
  const suppliersPage = Math.min(page, suppliersPageCount);
  const pagedSuppliers = useMemo(
    () => filteredSuppliers.slice((suppliersPage - 1) * SUPPLIERS_PAGE_SIZE, suppliersPage * SUPPLIERS_PAGE_SIZE),
    [filteredSuppliers, suppliersPage]
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[0.92fr_1.08fr]">
      <Card>
        <h2 id="new-supplier" className="text-xl font-black text-stone-900">Add supplier</h2>
        <form onSubmit={saveSupplier} noValidate className="mt-5 grid gap-4">
          <div>
            <Input
              placeholder="Supplier name"
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              maxLength={120}
              aria-invalid={Boolean(fieldErrors.name)}
              className={fieldErrors.name ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
              required
            />
            {fieldErrors.name ? <p className="mt-1 text-xs text-red-600">{fieldErrors.name}</p> : null}
          </div>

          <div>
            <Input
              placeholder="Contact name"
              value={form.contactName}
              onChange={(event) => updateField('contactName', event.target.value)}
              maxLength={120}
              aria-invalid={Boolean(fieldErrors.contactName)}
              className={fieldErrors.contactName ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
            />
            {fieldErrors.contactName ? <p className="mt-1 text-xs text-red-600">{fieldErrors.contactName}</p> : null}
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
              placeholder="Address"
              value={form.address}
              onChange={(event) => updateField('address', event.target.value)}
              maxLength={200}
              aria-invalid={Boolean(fieldErrors.address)}
              className={fieldErrors.address ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10' : ''}
            />
            {fieldErrors.address ? <p className="mt-1 text-xs text-red-600">{fieldErrors.address}</p> : null}
          </div>

          <div>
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

          {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
          {success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}

          <Button type="submit">Save supplier</Button>
        </form>
      </Card>

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-black text-stone-900">Supplier list</h2>
          <Input
            placeholder="Search by name, contact, email, phone..."
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="mt-4 space-y-4">
          {pagedSuppliers.length ? (
            pagedSuppliers.map((supplier) => (
              <div key={supplier.id} className="rounded-2xl border border-stone-200 p-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="font-semibold text-stone-900">{supplier.name}</div>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <Badge tone={supplier.isActive ? 'emerald' : 'stone'}>
                        {supplier.isActive ? 'Active' : 'Archived'}
                      </Badge>
                      <Badge tone="blue">{supplier._count?.purchases ?? 0} purchase(s)</Badge>
                    </div>
                    <div className="mt-2 text-sm text-stone-500">
                      {supplier.contactName || 'No contact'} / {supplier.phone || 'No phone'}
                    </div>
                    <div className="text-xs text-stone-500">{supplier.email || 'No email on file'}</div>
                    {supplier.address ? <div className="mt-1 text-xs text-stone-500">{supplier.address}</div> : null}
                  </div>
                  <div className="mt-3">
                    <Button type="button" variant="secondary" onClick={() => toggleSupplier(supplier)}>
                      {supplier.isActive ? 'Archive' : 'Restore'}
                    </Button>
                  </div>
                </div>

                {supplier.notes ? (
                  <div className="mt-4 text-sm text-stone-500">Notes: {supplier.notes}</div>
                ) : null}
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-500">
              {suppliers.length ? 'No suppliers matched that search.' : 'No suppliers yet. Add one to start recording purchases against a real vendor.'}
            </div>
          )}
        </div>

        <Pagination
          page={suppliersPage}
          pageCount={suppliersPageCount}
          totalCount={filteredSuppliers.length}
          pageSize={SUPPLIERS_PAGE_SIZE}
          onPageChange={setPage}
        />
      </Card>
    </div>
  );
}
