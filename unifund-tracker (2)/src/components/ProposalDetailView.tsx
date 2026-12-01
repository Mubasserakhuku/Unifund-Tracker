import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Pencil,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { formatBDT, formatDateTime } from '../utils/format';
import { ApprovalStepper } from './ApprovalStepper';
import { ProposalFormModal } from './ProposalFormModal';
import { StatusBadge } from './StatusBadge';

interface ProposalDetailViewProps {
  proposalId: string;
  onBack: () => void;
  readOnly?: boolean;
}

export function ProposalDetailView({
  proposalId,
  onBack,
  readOnly = false,
}: ProposalDetailViewProps) {
  const {
    proposals,
    versions,
    approvals,
    users,
    stages,
    fundReleases,
    currentUser,
    currentUserStage,
    actOnProposal,
    submitDraft,
    deleteDraftProposal,
  } = useUniFundStore();

  const [comment, setComment] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isActing, setIsActing] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [confirmDeleteDraft, setConfirmDeleteDraft] = useState(false);
  const [showRevisionCopy, setShowRevisionCopy] = useState(false);

  // Treasurer Release Fund confirmation state
  const [showTreasurerConfirm, setShowTreasurerConfirm] = useState(false);
  const [treasurerAmount, setTreasurerAmount] = useState<string>('');
  const [treasurerConfirmedCheck, setTreasurerConfirmedCheck] = useState(false);

  const proposal = proposals.find((p) => p.proposal_id === proposalId);

  const proposalVersions = useMemo(
    () =>
      versions
        .filter((v) => v.proposal_id === proposalId)
        .sort((a, b) => a.version_no - b.version_no),
    [versions, proposalId]
  );

  const latestVersion = proposalVersions[proposalVersions.length - 1];
  const previousVersion =
    proposalVersions.length > 1 ? proposalVersions[proposalVersions.length - 2] : null;
  const isRevisedProposal = proposalVersions.length > 1;

  const student = users.find((u) => u.user_id === proposal?.student_id);
  const fundRelease = fundReleases.find((f) => f.proposal_id === proposalId);
  const releaseAuthorizer = fundRelease
    ? users.find((u) => u.user_id === fundRelease.released_by)
    : null;

  const proposalApprovals = useMemo(
    () =>
      approvals
        .filter((a) => a.proposal_id === proposalId)
        .sort((a, b) => new Date(a.action_at).getTime() - new Date(b.action_at).getTime()),
    [approvals, proposalId]
  );

  if (!proposal) {
    return (
      <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-600">Proposal not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 rounded-lg hover:bg-emerald-100"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const currentStageObj = proposal.current_stage
    ? stages.find((s) => s.stage_id === proposal.current_stage)
    : null;

  const isOwnerStudent =
    (currentUser?.role === 'student' || currentUser?.role === 'teacher') &&
    currentUser.user_id === proposal.student_id;

  const isApproverOrAdminPortal =
    currentUser?.role !== 'student' && currentUser?.role !== 'teacher';

  const canActAsApprover =
    !readOnly &&
    Boolean(currentUserStage) &&
    proposal.status === 'Pending' &&
    proposal.current_stage === currentUserStage?.stage_id;

  const lastRevisionApproval = [...proposalApprovals]
    .reverse()
    .find((a) => a.action === 'revision');

  const lastRejectionApproval = [...proposalApprovals]
    .reverse()
    .find((a) => a.action === 'reject');

  const requiredStages = proposal.required_stages ?? stages.map((s) => s.stage_id);
  const nextStageAfterCurrentId = proposal.current_stage
    ? requiredStages.find((id) => id > proposal.current_stage!)
    : requiredStages[0];
  const nextStageAfterCurrent = nextStageAfterCurrentId
    ? stages.find((s) => s.stage_id === nextStageAfterCurrentId)
    : null;

  const isFinalRequiredStage =
    Boolean(currentUserStage) &&
    !requiredStages.some((id) => id > (currentUserStage?.stage_id ?? 0));

  const currentStageSummary =
    proposal.status === 'Draft'
      ? 'Draft (Not yet submitted)'
      : proposal.status === 'Approved'
        ? 'Approved & Fund Released'
        : proposal.status === 'Rejected'
          ? `Rejected at ${currentStageObj?.stage_name ?? 'Review'}`
          : proposal.status === 'Revision Requested'
            ? `Revision Requested by ${currentStageObj?.stage_name ?? 'Reviewer'}`
            : currentStageObj?.stage_name ?? 'Pending Review';

  const nextStageDestination =
    proposal.status === 'Draft'
      ? stages.find((s) => s.stage_id === (requiredStages[0] ?? 1))?.stage_name ?? 'Department Head'
      : proposal.status === 'Approved' || proposal.status === 'Rejected'
        ? 'Workflow Completed'
        : proposal.status === 'Revision Requested'
          ? `Returns to ${currentStageObj?.stage_name ?? 'Reviewer'} after resubmission`
          : nextStageAfterCurrent
            ? nextStageAfterCurrent.stage_name
            : 'Final Approval & Fund Release';

  async function handleApproverAction(action: 'approve' | 'revision' | 'reject') {
    if (!proposal || isActing) return;
    setActionError(null);

    if (action === 'approve' && currentUserStage?.role === 'treasurer' && !showTreasurerConfirm) {
      setTreasurerAmount(String(proposal.requested_amount));
      setTreasurerConfirmedCheck(false);
      setShowTreasurerConfirm(true);
      return;
    }

    if (action === 'approve' && currentUserStage?.role === 'treasurer' && showTreasurerConfirm) {
      const parsedAlloc = Number(treasurerAmount);
      if (!parsedAlloc || parsedAlloc <= 0) {
        setActionError('Please enter a valid fund allocation amount.');
        return;
      }
      if (!treasurerConfirmedCheck) {
        setActionError('Please check the Treasurer Fund Release confirmation box.');
        return;
      }
      setIsActing(true);
      try {
        const res = await actOnProposal(proposal.proposal_id, 'approve', comment, parsedAlloc);
        if (!res.ok) {
          setActionError(res.error ?? 'Action failed.');
        } else {
          setShowTreasurerConfirm(false);
          setComment('');
        }
      } finally {
        setIsActing(false);
      }
      return;
    }

    setIsActing(true);
    try {
      const res = await actOnProposal(proposal.proposal_id, action, comment);
      if (!res.ok) {
        setActionError(res.error ?? 'Action failed.');
      } else {
        setComment('');
        setShowTreasurerConfirm(false);
      }
    } finally {
      setIsActing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Navigation & Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-emerald-900/80 hover:text-emerald-950 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to List</span>
        </button>

        {readOnly && (
          <span className="text-xs font-medium text-slate-500">
            Read-only view
          </span>
        )}
      </div>

      {/* Revision Requested Highlighted Banner (Student / Applicant only) */}
      {!isApproverOrAdminPortal && proposal.status === 'Revision Requested' && lastRevisionApproval && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-orange-950">
                Revision Requested by {currentStageObj?.stage_name ?? 'Approver'}
              </p>
              <p className="text-sm text-orange-900 mt-1 leading-relaxed">
                &ldquo;{lastRevisionApproval.comment}&rdquo;
              </p>
              <p className="text-xs text-orange-700 mt-1.5">
                Resubmitting will create version v{(latestVersion?.version_no ?? 1) + 1} and route directly back to{' '}
                <span className="font-semibold">{currentStageObj?.stage_name}</span>.
              </p>
            </div>
          </div>

          {isOwnerStudent && (
            <button
              type="button"
              onClick={() => setIsEditModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Edit &amp; Resubmit</span>
            </button>
          )}
        </div>
      )}

      {/* Rejected Banner */}
      {proposal.status === 'Rejected' && lastRejectionApproval && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-start gap-3">
          <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-950">
              Proposal Rejected at {currentStageObj?.stage_name ?? 'Review'} Stage
            </p>
            <p className="text-sm text-red-900 mt-1 leading-relaxed">
              Reason: &ldquo;{lastRejectionApproval.comment}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Draft Banner (Student) */}
      {proposal.status === 'Draft' && isOwnerStudent && (() => {
        const firstDraftStageId = proposal.required_stages?.[0] ?? 1;
        const firstDraftStageName =
          stages.find((s) => s.stage_id === firstDraftStageId)?.stage_name ?? 'Department Head';
        return (
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">Saved as Draft</p>
              <p className="text-xs text-slate-600 mt-0.5">
                This proposal has not entered the approval chain yet. Submit it to send to {firstDraftStageName}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isActing}
                onClick={() => setIsEditModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Draft</span>
              </button>

              {confirmDeleteDraft ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={async () => {
                      setIsActing(true);
                      try {
                        const res = await deleteDraftProposal(proposal.proposal_id);
                        if (res.ok) onBack();
                      } finally {
                        setIsActing(false);
                      }
                    }}
                    className="px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => setConfirmDeleteDraft(false)}
                    className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isActing}
                  onClick={() => setConfirmDeleteDraft(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Draft</span>
                </button>
              )}

              <button
                type="button"
                disabled={isActing}
                onClick={async () => {
                  setIsActing(true);
                  try {
                    await submitDraft(proposal.proposal_id);
                  } finally {
                    setIsActing(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Submit to {firstDraftStageName}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Main Proposal Overview + Stepper */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-emerald-100">
          <div className="space-y-1.5">
            {!isApproverOrAdminPortal && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                <span className="font-mono font-semibold text-emerald-800">{proposal.proposal_id}</span>
                <span aria-hidden="true">·</span>
                <span>{proposal.department}</span>
                <span aria-hidden="true">·</span>
                <span>{proposal.category}</span>
                <span aria-hidden="true">·</span>
                <span>Applicant: {student?.name ?? proposal.student_id}</span>
              </div>
            )}
            <h2 className="text-xl font-bold text-slate-900">{proposal.title}</h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <StatusBadge status={proposal.status} size="md" />
          </div>
        </div>

        {/* Approval Workflow Progress Grid */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-emerald-100">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" />
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                Approval Workflow Progress
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Active Authority Stage:</span>
              <span className="font-semibold text-emerald-950">{currentStageSummary}</span>
            </div>
          </div>
          <ApprovalStepper proposal={proposal} />

          {/* Current Location & Next Approval Destination */}
          <div className="mt-5 pt-4 border-t border-emerald-100">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-emerald-900/75 font-medium">Currently In:</span>
                <span className="font-semibold text-emerald-950">{currentStageSummary}</span>
              </div>

              {(proposal.status === 'Pending' || proposal.status === 'Draft') && (
                <div className="flex items-center gap-2">
                  <ArrowRight className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="text-emerald-900/75 font-medium">If Approved, Goes To:</span>
                  <span className="font-semibold text-emerald-900">{nextStageDestination}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Approver Action Box (Only shown when active stage matches logged-in approver & not read-only) */}
      {canActAsApprover && (
        <div className="bg-white border-2 border-emerald-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-800" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">Decision</h3>
                <p className="text-xs text-slate-500">
                  Reviewing version v{latestVersion?.version_no ?? 1} · Acting as {currentUser?.name}
                </p>
              </div>
            </div>

            {isRevisedProposal && previousVersion && latestVersion && (
              <button
                type="button"
                onClick={() => setShowRevisionCopy((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {showRevisionCopy
                    ? `Hide Revision Copy (v${latestVersion.version_no})`
                    : `View Revision Copy (v${latestVersion.version_no})`}
                </span>
              </button>
            )}
          </div>

          {/* Revision Copy Drawer (Shown only when proposal has already been revised and toggled) */}
          {isRevisedProposal && showRevisionCopy && previousVersion && latestVersion && (
            <div className="bg-emerald-50/50 border border-emerald-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-200/70">
                <p className="text-xs font-semibold text-emerald-950">
                  Revised Submission Copy (v{previousVersion.version_no} → v{latestVersion.version_no})
                </p>
                <span className="text-[11px] text-emerald-800">
                  Resubmitted {formatDateTime(latestVersion.submitted_at)}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-white border border-emerald-100 rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-slate-700">
                    Earlier Copy (v{previousVersion.version_no})
                  </p>
                  <p className="font-mono text-[11px] text-slate-600">{previousVersion.file_name}</p>
                  <p className="font-mono font-semibold text-slate-900">
                    {formatBDT(previousVersion.amount)}
                  </p>
                  <p className="text-slate-600 leading-relaxed">{previousVersion.description}</p>
                </div>

                <div className="bg-white border border-emerald-300 rounded-lg p-3 space-y-1.5">
                  <p className="font-semibold text-emerald-900">
                    Revised Copy (v{latestVersion.version_no})
                  </p>
                  <p className="font-mono text-[11px] text-emerald-800">{latestVersion.file_name}</p>
                  <p className="font-mono font-semibold text-emerald-900">
                    {formatBDT(latestVersion.amount)}
                  </p>
                  <p className="text-slate-700 leading-relaxed">{latestVersion.description}</p>
                </div>
              </div>
            </div>
          )}

          {actionError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
              {actionError}
            </div>
          )}

          <div>
            <label
              htmlFor="approver-comment"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Review Comment / Decision Rationale
              <span className="font-normal text-slate-500 ml-1">
                (Mandatory for Revision or Rejection)
              </span>
            </label>
            <textarea
              id="approver-comment"
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Enter approval notes, required revision instructions, or rejection reason..."
              className="w-full px-3.5 py-2.5 text-sm border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {/* Treasurer Release Fund Confirmation Step */}
          {showTreasurerConfirm && currentUserStage?.role === 'treasurer' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
                <Wallet className="w-4 h-4 text-emerald-700" />
                <span>Treasurer Fund Release Authorization</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label
                    htmlFor="treasurer-amount"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Authorized Allocation Amount (BDT)
                  </label>
                  <input
                    id="treasurer-amount"
                    type="number"
                    min={1}
                    value={treasurerAmount}
                    onChange={(e) => setTreasurerAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer pb-1">
                  <input
                    type="checkbox"
                    checked={treasurerConfirmedCheck}
                    onChange={(e) => setTreasurerConfirmedCheck(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                  />
                  <span>
                    Confirm Release Fund allocation of{' '}
                    <strong className="font-mono">
                      {formatBDT(Number(treasurerAmount) || 0)}
                    </strong>{' '}
                    {isFinalRequiredStage
                      ? 'and finalize fund release.'
                      : 'and forward to Vice Chancellor for final release.'}
                  </span>
                </label>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isActing}
                  onClick={() => handleApproverAction('approve')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {isFinalRequiredStage ? 'Confirm & Release Fund' : 'Confirm & Forward to VC'}
                </button>
                <button
                  type="button"
                  disabled={isActing}
                  onClick={() => setShowTreasurerConfirm(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!showTreasurerConfirm && (
              <button
                type="button"
                disabled={isActing}
                onClick={() => handleApproverAction('approve')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isFinalRequiredStage
                    ? 'Final Approve & Release Fund'
                    : currentUserStage?.role === 'treasurer'
                      ? 'Approve & Authorize Fund'
                      : 'Approve & Forward'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={isActing}
              onClick={() => handleApproverAction('revision')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-orange-900 bg-orange-50 hover:bg-orange-100 disabled:opacity-60 border border-orange-300 rounded-lg transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Send for Revision</span>
            </button>

            <button
              type="button"
              disabled={isActing}
              onClick={() => handleApproverAction('reject')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-red-900 bg-red-50 hover:bg-red-100 disabled:opacity-60 border border-red-300 rounded-lg transition-colors"
            >
              <XCircle className="w-4 h-4" />
              <span>Reject</span>
            </button>
          </div>
        </div>
      )}

      {/* Fund Status Panel */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-800" />
            <h3 className="text-base font-semibold text-slate-900">Fund Status</h3>
          </div>
          {fundRelease && (
            <span className="text-xs font-mono text-emerald-700 font-medium">
              Release ID: {fundRelease.release_id}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-100">
            <p className="text-xs text-slate-500">Requested Amount</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatBDT(proposal.requested_amount)}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-100">
            <p className="text-xs text-slate-500">Approved Amount</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {proposal.status === 'Rejected'
                ? '৳0 (Rejected)'
                : proposal.allocated_amount
                  ? formatBDT(proposal.allocated_amount)
                  : 'Pending Treasurer'}
            </p>
          </div>

          <div
            className={`p-4 rounded-lg border ${
              fundRelease
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-emerald-50/50 border-emerald-100'
            }`}
          >
            <p className="text-xs text-slate-500">Released Amount</p>
            <p
              className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                fundRelease ? 'text-emerald-800' : 'text-slate-600'
              }`}
            >
              {fundRelease ? formatBDT(fundRelease.released_amount) : '৳0'}
            </p>
          </div>

          <div className="p-4 rounded-lg bg-emerald-50/50 border border-emerald-100">
            <p className="text-xs text-slate-500">Release Date</p>
            <p className="text-sm font-semibold text-slate-900 mt-1.5">
              {fundRelease
                ? formatDateTime(fundRelease.released_at)
                : proposal.status === 'Rejected'
                  ? 'Not Applicable'
                  : 'Pending VC Final Approval'}
            </p>
            {releaseAuthorizer && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                By {releaseAuthorizer.name}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Proposal Scope, Attachment & Itemized Budget */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-emerald-100">
          <h3 className="text-base font-semibold text-slate-900">
            Proposal Details (Latest: v{latestVersion?.version_no ?? 1})
          </h3>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
          {proposal.description}
        </p>

        {/* Previous Copy & Resubmit Copy (below description, never on the side) */}
        {latestVersion && (
          <div className="space-y-3 pt-1">
            {isRevisedProposal && previousVersion ? (
              <>
                <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-lg p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Previous Copy (v{previousVersion.version_no})
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Submitted {formatDateTime(previousVersion.submitted_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono text-slate-700 bg-white border border-emerald-100 px-2.5 py-1 rounded-md">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>{previousVersion.file_name}</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatBDT(previousVersion.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed pt-1">
                    {previousVersion.description}
                  </p>
                </div>

                <div className="bg-emerald-50/80 border border-emerald-300 rounded-lg p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-950">
                      Resubmit Copy (v{latestVersion.version_no})
                    </span>
                    <span className="text-[11px] text-emerald-800 tabular-nums">
                      Resubmitted {formatDateTime(latestVersion.submitted_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono text-emerald-950 bg-white border border-emerald-200 px-2.5 py-1 rounded-md">
                      <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{latestVersion.file_name}</span>
                    </span>
                    <span className="font-mono font-semibold text-emerald-900 tabular-nums">
                      {formatBDT(latestVersion.amount)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed pt-1">
                    {latestVersion.description}
                  </p>
                </div>
              </>
            ) : (
              <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-950">
                  <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Submitted Copy (v{latestVersion.version_no}): {latestVersion.file_name}</span>
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {formatDateTime(latestVersion.submitted_at)}
                </span>
              </div>
            )}
          </div>
        )}

        {latestVersion?.items && latestVersion.items.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-700 mb-2.5">
              Itemized Budget Breakdown
            </h4>
            <div className="overflow-x-auto border border-emerald-200/70 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-emerald-50/60 text-emerald-950/75 border-b border-emerald-100">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Item Description</th>
                    <th className="text-right px-4 py-2.5 font-semibold w-20">Qty</th>
                    <th className="text-right px-4 py-2.5 font-semibold w-32">Unit Cost</th>
                    <th className="text-right px-4 py-2.5 font-semibold w-32">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100/60">
                  {latestVersion.items.map((item) => (
                    <tr key={item.item_id} className="hover:bg-emerald-50/30">
                      <td className="px-4 py-2.5 text-slate-800">{item.item_name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {item.qty}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {formatBDT(item.unit_cost)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatBDT(item.qty * item.unit_cost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Edit Draft or Edit & Resubmit Modal */}
      {isOwnerStudent && (
        <ProposalFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          mode={proposal.status === 'Draft' ? 'edit' : 'resubmit'}
          existingProposal={proposal}
          latestVersion={latestVersion}
        />
      )}
    </div>
  );
}
