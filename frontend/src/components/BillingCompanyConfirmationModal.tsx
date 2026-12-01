import Modal from './ui/Modal';
import Button from './ui/Button';
import { IconBuilding, IconCheck, IconChevronRight } from './icons';
import { companyColor, initials } from '../lib/companyColor';
import type { Company } from '../lib/company';
import './BillingCompanyConfirmationModal.css';

export default function BillingCompanyConfirmationModal({
  open,
  companies,
  active,
  selectedCompanyId,
  loading,
  switching,
  onSelect,
  onContinue,
  onCancel,
}: {
  open: boolean;
  companies: Company[];
  active: Company | null;
  selectedCompanyId: string | null;
  loading: boolean;
  switching: boolean;
  onSelect: (companyId: string) => void;
  onContinue: () => void;
  onCancel: () => void;
}) {
  const selectedCompany = companies.find((company) => company.id === selectedCompanyId) ?? null;

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={(
        <div className="billing-company-title flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <IconBuilding size={21} />
          </span>
          <span>
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700">New Sale</span>
            <span className="block text-base font-semibold text-slate-900">Select billing company</span>
          </span>
        </div>
      )}
      description="Choose the company you want to create invoices for."
      size="lg"
      className="billing-company-confirmation-modal"
      closeDisabled={switching}
      footer={(
        <div className="billing-company-footer w-full">
          <p className="mb-3 text-center text-xs text-slate-500">Confirmation applies until you leave the New Sale page.</p>
          <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={switching} className="min-h-11 px-4">
              Cancel
            </Button>
            <Button
              type="button"
              onClick={onContinue}
              disabled={loading || switching || !selectedCompany || !companies.some((company) => company.id === selectedCompany.id && company.isActive && company.permissions?.includes('sales:create'))}
              className="inline-flex min-h-11 items-center justify-center gap-2 px-4"
            >
              {switching ? 'Switching company…' : `Continue with ${selectedCompany?.name ?? 'company'}`}
              {!switching && <IconChevronRight size={17} />}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Current workspace</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-800">{active?.name ?? 'No company selected'}</p>
        </div>

        {loading ? (
          <div role="status" className="flex min-h-20 items-center justify-center gap-2 text-sm text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-brand-700 motion-reduce:animate-none" aria-hidden="true" />
            Loading authorized companies…
          </div>
        ) : companies.length === 0 ? (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            No active company is authorized for creating sales. Contact an administrator for access.
          </div>
        ) : (
          <div className="billing-company-list max-h-[min(44vh,360px)] space-y-2 overflow-y-auto pr-1" role="group" aria-label="Authorized billing companies">
            {companies.map((company) => {
              const selected = company.id === selectedCompanyId;
              const tone = companyColor(company.code);
              return (
                <button
                  key={company.id}
                  type="button"
                  aria-pressed={selected}
                  data-modal-autofocus={selected ? true : undefined}
                  onClick={() => onSelect(company.id)}
                  className={`billing-company-option flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left ${selected ? 'billing-company-option-selected' : ''}`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-xs font-bold ring-1 ring-inset ${tone.text} ${tone.ring}`} aria-hidden="true">
                    {initials(company.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-800">{company.name}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-slate-500">{company.code}</span>
                  </span>
                  <span className={`billing-company-check grid h-6 w-6 shrink-0 place-items-center rounded-full border ${selected ? 'billing-company-check-selected' : ''}`} aria-hidden="true">
                    {selected && <IconCheck size={14} />}
                  </span>
                  <span className="sr-only">{selected ? 'Selected' : 'Not selected'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
