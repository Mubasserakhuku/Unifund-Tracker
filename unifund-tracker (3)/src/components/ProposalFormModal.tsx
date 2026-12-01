import React, { useEffect, useMemo, useState } from 'react';
import { FileUp, Plus, Trash2, X } from 'lucide-react';
import { ProposalFormInput, useUniFundStore } from '../store/useUniFundStore';
import { BudgetItem, Proposal, ProposalCategory, ProposalVersion } from '../types/dbms';
import { formatBDT } from '../utils/format';

interface ProposalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'create' | 'resubmit' | 'edit';
  existingProposal?: Proposal;
  latestVersion?: ProposalVersion;
  onCompleted?: (proposalId: string) => void;
}

const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Electrical & Electronic Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Business Administration',
  'Architecture',
  'Central Robotics Club',
];

const CATEGORIES: ProposalCategory[] = ['Event', 'Research', 'Club', 'Lab', 'Other'];

export function ProposalFormModal({
  isOpen,
  onClose,
  mode,
  existingProposal,
  latestVersion,
  onCompleted,
}: ProposalFormModalProps) {
  const { currentUser, createProposal, updateDraftProposal, resubmitProposal, stages } =
    useUniFundStore();

  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState(
    currentUser?.department || 'Computer Science & Engineering'
  );
  const [category, setCategory] = useState<ProposalCategory>('Event');
  const [description, setDescription] = useState('');
  const [requestedAmount, setRequestedAmount] = useState<string>('');
  const [fileName, setFileName] = useState('');
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [requiredStages, setRequiredStages] = useState<number[]>(() =>
    stages.map((s) => s.stage_id)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSubmitting(false);

    if ((mode === 'resubmit' || mode === 'edit') && existingProposal) {
      setTitle(existingProposal.title);
      setDepartment(existingProposal.department);
      setCategory(existingProposal.category);
      setDescription(latestVersion?.description ?? existingProposal.description);
      setRequestedAmount(String(latestVersion?.amount ?? existingProposal.requested_amount));
      if (mode === 'resubmit') {
        const nextVer = (latestVersion?.version_no ?? 1) + 1;
        const baseName = latestVersion?.file_name.replace(/_v\d+(\.\w+)$/, '$1') ?? 'proposal.pdf';
        const dotIdx = baseName.lastIndexOf('.');
        const suggestedFile =
          dotIdx > 0
            ? `${baseName.slice(0, dotIdx)}_v${nextVer}${baseName.slice(dotIdx)}`
            : `${baseName}_v${nextVer}.pdf`;
        setFileName(suggestedFile);
      } else {
        setFileName(latestVersion?.file_name ?? 'proposal_v1.pdf');
      }
      setItems(
        latestVersion?.items?.length
          ? latestVersion.items.map((it) => ({ ...it }))
          : []
      );
      setRequiredStages(existingProposal.required_stages ?? stages.map((s) => s.stage_id));
    } else {
      setTitle('');
      setDepartment(currentUser?.department || 'Computer Science & Engineering');
      setCategory('Event');
      setDescription('');
      setRequestedAmount('');
      setFileName('');
      setItems([
        { item_id: `ITM-${Date.now()}-1`, item_name: '', qty: 1, unit_cost: 0 },
      ]);
      setRequiredStages(stages.map((s) => s.stage_id));
    }
  }, [isOpen, mode, existingProposal, latestVersion, currentUser, stages]);

  const itemizedTotal = useMemo(
    () =>
      items.reduce(
        (sum, row) => sum + Math.max(0, Number(row.qty) || 0) * Math.max(0, Number(row.unit_cost) || 0),
        0
      ),
    [items]
  );

  if (!isOpen) return null;

  const requestingStageName =
    mode === 'resubmit' && existingProposal?.current_stage
      ? stages.find((s) => s.stage_id === existingProposal.current_stage)?.stage_name
      : null;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
    }
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      { item_id: `ITM-${Date.now()}-${prev.length + 1}`, item_name: '', qty: 1, unit_cost: 0 },
    ]);
  }

  function removeItemRow(itemId: string) {
    setItems((prev) => prev.filter((it) => it.item_id !== itemId));
  }

  function updateItemRow(itemId: string, field: keyof BudgetItem, value: string | number) {
    setItems((prev) =>
      prev.map((it) => (it.item_id === itemId ? { ...it, [field]: value } : it))
    );
  }

  async function handleSubmit(submitImmediately: boolean) {
    if (submitting) return;
    const cleanedItems = items.filter((it) => it.item_name.trim().length > 0);
    const parsedAmount = Number(requestedAmount);

    if (!title.trim()) {
      setError('Please enter a proposal title.');
      return;
    }
    if (!description.trim()) {
      setError('Please provide a purpose and budget justification.');
      return;
    }
    if (!parsedAmount || parsedAmount <= 0) {
      setError('Requested amount must be greater than ৳0.');
      return;
    }
    if (!fileName.trim()) {
      setError('Please upload or enter a supporting proposal document filename.');
      return;
    }

    if (requiredStages.length === 0) {
      setError('At least one approval stage must remain active.');
      return;
    }

    const payload: ProposalFormInput = {
      title,
      department,
      category,
      description,
      requested_amount: parsedAmount,
      file_name: fileName,
      items: cleanedItems,
      required_stages: requiredStages,
    };

    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'resubmit' && existingProposal) {
        await resubmitProposal(existingProposal.proposal_id, payload);
        onClose();
        onCompleted?.(existingProposal.proposal_id);
      } else if (mode === 'edit' && existingProposal) {
        await updateDraftProposal(existingProposal.proposal_id, payload);
        onClose();
        onCompleted?.(existingProposal.proposal_id);
      } else {
        const created = await createProposal(payload, submitImmediately);
        onClose();
        onCompleted?.(created.proposal_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save proposal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proposal-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 id="proposal-modal-title" className="text-lg font-semibold text-slate-900">
              {mode === 'resubmit'
                ? `Edit & Resubmit ${existingProposal?.proposal_id}`
                : mode === 'edit'
                  ? `Edit Draft ${existingProposal?.proposal_id}`
                  : 'Submit New Budget Proposal'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'resubmit' && requestingStageName
                ? `Creates version v${(latestVersion?.version_no ?? 1) + 1} and routes directly back to ${requestingStageName}.`
                : mode === 'edit'
                  ? 'Update draft proposal details before submitting into the workflow.'
                  : 'Creates version v1 and routes directly to the first selected approver on submission.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prop-title">
                Proposal Title <span className="text-red-600">*</span>
              </label>
              <input
                id="prop-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Robotics Lab Sensor Calibration Upgrade"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prop-dept">
                Department
              </label>
              <select
                id="prop-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {!DEPARTMENTS.includes(department) && (
                  <option value={department}>{department}</option>
                )}
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prop-cat">
                  Category
                </label>
                <select
                  id="prop-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProposalCategory)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prop-amount">
                  Amount (BDT) <span className="text-red-600">*</span>
                </label>
                <input
                  id="prop-amount"
                  type="number"
                  min={1}
                  value={requestedAmount}
                  onChange={(e) => setRequestedAmount(e.target.value)}
                  placeholder="50000"
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="prop-desc">
                Purpose & Justification <span className="text-red-600">*</span>
              </label>
              <textarea
                id="prop-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe objectives, expected student/research impact, and cost rationale..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            {/* File upload (name only) */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Supporting Document (File Name Stored) <span className="text-red-600">*</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <FileUp className="w-4 h-4" />
                  <span>Choose File</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xlsx,.csv"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="e.g., lab_equipment_quote_v1.pdf"
                  className="flex-1 px-3.5 py-2.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Stores attachment filename in <span className="font-mono">Proposal_Versions.file_name</span> for revision tracking.
              </p>
            </div>

            {/* Dynamic Approval Chain (Ignore unneeded approvers) */}
            <div className="md:col-span-2 border border-slate-200 rounded-xl p-4 bg-slate-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Required Approval Stages
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Uncheck any approver you want to ignore/skip for this proposal
                  </p>
                </div>
                <span className="text-[11px] font-mono text-emerald-800 font-medium">
                  {requiredStages.length} of {stages.length} active
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {stages.map((st) => {
                  const checked = requiredStages.includes(st.stage_id);
                  const isLockedInResubmit =
                    mode === 'resubmit' &&
                    existingProposal?.current_stage !== null &&
                    existingProposal?.current_stage !== undefined &&
                    st.stage_id <= existingProposal.current_stage;

                  return (
                    <label
                      key={st.stage_id}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition-colors ${
                        isLockedInResubmit
                          ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : checked
                            ? 'bg-white border-emerald-300 text-slate-900 font-medium cursor-pointer'
                            : 'bg-slate-50 border-slate-200 text-slate-500 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isLockedInResubmit}
                        onChange={() => {
                          setRequiredStages((prev) => {
                            if (prev.includes(st.stage_id)) {
                              if (prev.length <= 1) return prev;
                              return prev.filter((id) => id !== st.stage_id);
                            }
                            return [...prev, st.stage_id].sort((a, b) => a - b);
                          });
                        }}
                        className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                      />
                      <span className={!checked ? 'line-through' : ''}>{st.stage_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Optional Itemized Budget Table */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">
                  Itemized Budget Breakdown (Optional)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Auto-calculates line totals and lets you sync to Requested Amount
                </p>
              </div>
              <div className="flex items-center gap-2">
                {itemizedTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setRequestedAmount(String(itemizedTotal))}
                    className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
                  >
                    Set Amount to {formatBDT(itemizedTotal)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={addItemRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No itemized rows added.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-2 font-medium">Item Description</th>
                      <th className="py-2 px-2 font-medium w-20 text-right">Qty</th>
                      <th className="py-2 px-2 font-medium w-28 text-right">Unit Cost (৳)</th>
                      <th className="py-2 px-2 font-medium w-28 text-right">Line Total</th>
                      <th className="py-2 pl-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {items.map((row) => {
                      const lineTotal =
                        Math.max(0, Number(row.qty) || 0) *
                        Math.max(0, Number(row.unit_cost) || 0);
                      return (
                        <tr key={row.item_id}>
                          <td className="py-2 pr-2">
                            <input
                              type="text"
                              value={row.item_name}
                              onChange={(e) =>
                                updateItemRow(row.item_id, 'item_name', e.target.value)
                              }
                              placeholder="Equipment or service name"
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-700"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={1}
                              value={row.qty}
                              onChange={(e) =>
                                updateItemRow(row.item_id, 'qty', Number(e.target.value))
                              }
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md text-right font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-700"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              value={row.unit_cost}
                              onChange={(e) =>
                                updateItemRow(row.item_id, 'unit_cost', Number(e.target.value))
                              }
                              className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md text-right font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-700"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-medium text-slate-800 tabular-nums">
                            {formatBDT(lineTotal)}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeItemRow(row.item_id)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-300">
                      <td colSpan={3} className="py-2 pr-2 text-right font-semibold text-slate-700">
                        Itemized Sum
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatBDT(itemizedTotal)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50/70">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
          >
            Cancel
          </button>

          {mode === 'create' && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors"
            >
              Save as Draft
            </button>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(true)}
            className="px-5 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors shadow-sm"
          >
            {submitting
              ? 'Saving...'
              : mode === 'resubmit'
                ? `Resubmit to ${requestingStageName ?? 'Approver'}`
                : mode === 'edit'
                  ? 'Save Draft Changes'
                  : 'Submit Proposal'}
          </button>
        </div>
      </div>
    </div>
  );
}
