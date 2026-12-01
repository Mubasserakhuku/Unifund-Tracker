import { Check, Clock, RotateCcw, Send, SkipForward, Wallet, X } from 'lucide-react';
import { Proposal } from '../types/dbms';

interface ApprovalStepperProps {
  proposal: Proposal;
}

type StepVisualState =
  | 'completed'
  | 'current'
  | 'revision'
  | 'rejected'
  | 'skipped'
  | 'upcoming';

const CHECKPOINT_STEPS = [
  { key: 0, order: '01', label: 'Submitted', sub: 'Applicant Submission' },
  { key: 1, order: '02', label: 'Dept Head', sub: 'Stage 1 · Academic Review' },
  { key: 2, order: '03', label: 'ASW', sub: 'Stage 2 · Student Welfare' },
  { key: 3, order: '04', label: 'IQAC', sub: 'Stage 3 · Quality Assurance' },
  { key: 4, order: '05', label: 'Treasurer', sub: 'Stage 4 · Budget Audit' },
  { key: 5, order: '06', label: 'Vice Chancellor', sub: 'Stage 5 · Final Authority' },
];

export function ApprovalStepper({ proposal }: ApprovalStepperProps) {
  const required = proposal.required_stages ?? [1, 2, 3, 4, 5];

  function isStageSkipped(stepKey: number): boolean {
    return stepKey >= 1 && stepKey <= 5 && !required.includes(stepKey);
  }

  function getStepState(stepKey: number): StepVisualState {
    if (isStageSkipped(stepKey)) {
      return 'skipped';
    }

    if (proposal.status === 'Draft') {
      return 'upcoming';
    }

    if (proposal.status === 'Approved') {
      return 'completed';
    }

    const activeStage = proposal.current_stage ?? required[0] ?? 1;

    if (stepKey === 0) {
      return 'completed';
    }

    if (stepKey < activeStage) {
      return 'completed';
    }

    if (stepKey === activeStage) {
      if (proposal.status === 'Revision Requested') return 'revision';
      if (proposal.status === 'Rejected') return 'rejected';
      return 'current';
    }

    return 'upcoming';
  }

  function getStateLabel(state: StepVisualState): string {
    switch (state) {
      case 'completed':
        return 'Completed';
      case 'current':
        return 'In Review';
      case 'revision':
        return 'Revision Req.';
      case 'rejected':
        return 'Rejected';
      case 'skipped':
        return 'Ignored';
      case 'upcoming':
        return 'Pending';
    }
  }

  const disbursementState = getStepState(6);

  return (
    <div className="space-y-3.5">
      {/* Symmetrical 3x2 Architectural Stage Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {CHECKPOINT_STEPS.map((step) => {
          const state = getStepState(step.key);
          const stateText = getStateLabel(state);

          const cardClass =
            state === 'completed'
              ? 'bg-emerald-50/75 border-emerald-300/90'
              : state === 'current'
                ? 'bg-white border-emerald-700 ring-2 ring-emerald-700/15 shadow-xs'
                : state === 'revision'
                  ? 'bg-orange-50/75 border-orange-300'
                  : state === 'rejected'
                    ? 'bg-red-50/75 border-red-300'
                    : state === 'skipped'
                      ? 'bg-slate-50/70 border-dashed border-slate-300'
                      : 'bg-white border-emerald-200/80';

          const iconWrapClass =
            state === 'completed'
              ? 'bg-emerald-700 text-white'
              : state === 'current'
                ? 'bg-emerald-900 text-white'
                : state === 'revision'
                  ? 'bg-orange-600 text-white'
                  : state === 'rejected'
                    ? 'bg-red-600 text-white'
                    : state === 'skipped'
                      ? 'bg-slate-200 text-slate-500'
                      : 'bg-emerald-50 text-emerald-900/70 border border-emerald-200';

          const statusTextClass =
            state === 'completed'
              ? 'text-emerald-800 font-semibold'
              : state === 'current'
                ? 'text-emerald-950 font-bold'
                : state === 'revision'
                  ? 'text-orange-800 font-semibold'
                  : state === 'rejected'
                    ? 'text-red-800 font-semibold'
                    : state === 'skipped'
                      ? 'text-slate-400 font-medium'
                      : 'text-slate-500 font-medium';

          return (
            <div
              key={step.key}
              className={`rounded-xl border p-4 transition-colors flex flex-col justify-between gap-3 ${cardClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconWrapClass}`}
                  >
                    {state === 'completed' ? (
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    ) : state === 'current' ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : state === 'revision' ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : state === 'rejected' ? (
                      <X className="w-3.5 h-3.5 stroke-[2.5]" />
                    ) : state === 'skipped' ? (
                      <SkipForward className="w-3.5 h-3.5" />
                    ) : step.key === 0 ? (
                      <Send className="w-3.5 h-3.5" />
                    ) : (
                      <span className="text-[11px] font-mono font-semibold tabular-nums">
                        {step.key}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-slate-400 tabular-nums">
                    STEP {step.order}
                  </span>
                </div>

                <span className={`text-[11px] uppercase tracking-wider whitespace-nowrap ${statusTextClass}`}>
                  {stateText}
                </span>
              </div>

              <div>
                <p
                  className={`text-sm font-semibold ${
                    state === 'skipped'
                      ? 'text-slate-400 line-through'
                      : state === 'current'
                        ? 'text-emerald-950'
                        : 'text-slate-900'
                  }`}
                >
                  {step.label}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">{step.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Width Final Disbursement Milestone */}
      <div
        className={`rounded-xl border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
          disbursementState === 'completed'
            ? 'bg-emerald-900 border-emerald-800 text-white'
            : 'bg-emerald-50/45 border-emerald-200/80 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              disbursementState === 'completed'
                ? 'bg-white/15 text-amber-300'
                : 'bg-white border border-emerald-200 text-emerald-800'
            }`}
          >
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <p
              className={`text-sm font-semibold ${
                disbursementState === 'completed' ? 'text-white' : 'text-slate-900'
              }`}
            >
              Fund Released
            </p>
            <p
              className={`text-xs ${
                disbursementState === 'completed' ? 'text-emerald-100/85' : 'text-slate-500'
              }`}
            >
              Final BAUST Disbursement &amp; Ledger Settlement
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-semibold uppercase tracking-wider ${
            disbursementState === 'completed' ? 'text-amber-300' : 'text-slate-500'
          }`}
        >
          {disbursementState === 'completed' ? 'Disbursed' : 'Awaiting Final Approval'}
        </span>
      </div>
    </div>
  );
}
