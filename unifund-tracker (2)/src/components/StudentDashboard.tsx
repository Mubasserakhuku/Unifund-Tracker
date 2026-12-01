import { useEffect, useMemo, useState } from 'react';
import { Eye, Plus, Search, Send } from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { ProposalStatus } from '../types/dbms';
import { formatBDT, formatShortDate } from '../utils/format';
import { ProposalFormModal } from './ProposalFormModal';
import { StatusBadge } from './StatusBadge';

interface StudentDashboardProps {
  activeTab: 'dashboard' | 'my_proposals';
  onOpenProposal: (proposalId: string) => void;
}

export function StudentDashboard({ activeTab, onOpenProposal }: StudentDashboardProps) {
  const { currentUser, proposals, stages, fundReleases, versions, submitDraft } =
    useUniFundStore();

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProposalStatus | 'ALL'>('ALL');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('ALL');
  }, [currentUser?.user_id, activeTab]);

  const myProposals = useMemo(() => {
    if (!currentUser) return [];
    return proposals
      .filter((p) => p.student_id === currentUser.user_id)
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }, [proposals, currentUser]);

  const metrics = useMemo(() => {
    const total = myProposals.length;
    const pending = myProposals.filter((p) => p.status === 'Pending').length;
    const revision = myProposals.filter((p) => p.status === 'Revision Requested').length;
    const approved = myProposals.filter((p) => p.status === 'Approved').length;
    const rejected = myProposals.filter((p) => p.status === 'Rejected').length;

    const myProposalIds = new Set(myProposals.map((p) => p.proposal_id));
    const totalReleased = fundReleases
      .filter((r) => myProposalIds.has(r.proposal_id))
      .reduce((sum, r) => sum + r.released_amount, 0);

    return { total, pending, revision, approved, rejected, totalReleased };
  }, [myProposals, fundReleases]);

  const filteredProposals = useMemo(() => {
    return myProposals.filter((p) => {
      const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        p.proposal_id.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [myProposals, statusFilter, searchQuery]);

  function getStageName(stageId: number | null, status: ProposalStatus): string {
    if (status === 'Draft') return 'Not Submitted';
    if (status === 'Approved') return 'Fund Released';
    if (!stageId) return 'Department Head';
    return stages.find((s) => s.stage_id === stageId)?.stage_name ?? `Stage ${stageId}`;
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {activeTab === 'dashboard' ? 'Student Dashboard' : 'My Proposals'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser?.name}
            {currentUser?.id_number ? ` · ID: ${currentUser.id_number}` : ''} ·{' '}
            {currentUser?.department}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-lg transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Submit New Budget Proposal</span>
        </button>
      </div>

      {/* Summary Cards (6 metrics) */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-emerald-200/70 rounded-xl p-4">
            <p className="text-xs text-slate-500 font-medium">Total Proposals</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
              {metrics.total}
            </p>
          </div>
          <div className="bg-white border border-emerald-200/70 rounded-xl p-4">
            <p className="text-xs text-amber-700 font-medium">Pending</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1.5">
              {metrics.pending}
            </p>
          </div>
          <div className="bg-white border border-emerald-200/70 rounded-xl p-4">
            <p className="text-xs text-orange-700 font-medium">Under Revision</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-orange-700 mt-1.5">
              {metrics.revision}
            </p>
          </div>
          <div className="bg-white border border-emerald-200/70 rounded-xl p-4">
            <p className="text-xs text-emerald-700 font-medium">Approved</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
              {metrics.approved}
            </p>
          </div>
          <div className="bg-white border border-emerald-200/70 rounded-xl p-4">
            <p className="text-xs text-red-700 font-medium">Rejected</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1.5">
              {metrics.rejected}
            </p>
          </div>
          <div className="bg-emerald-900 border border-emerald-800 rounded-xl p-4 text-white">
            <p className="text-xs text-emerald-200 font-medium">Total Fund Released</p>
            <p className="text-xl font-bold font-mono tabular-nums text-white mt-1.5 truncate">
              {formatBDT(metrics.totalReleased)}
            </p>
          </div>
        </div>
      )}

      {/* My Proposals Table */}
      <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-emerald-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">My Proposals</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID or title..."
                className="pl-8 pr-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-emerald-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 w-48"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ProposalStatus | 'ALL')}
              aria-label="Filter proposals by status"
              className="px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-emerald-50/40 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Revision Requested">Revision Requested</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Draft">Draft</option>
            </select>
          </div>
        </div>

        {filteredProposals.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-700">No matching proposals found</p>
            <p className="text-xs text-slate-500 mt-1">
              Submit a new budget proposal or clear your active search filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="mt-4 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-emerald-50/60 text-xs text-emerald-950/70 border-b border-emerald-100">
                <tr>
                  <th className="text-left px-5 py-3 font-semibold">ID</th>
                  <th className="text-left px-5 py-3 font-semibold">Title</th>
                  <th className="text-right px-5 py-3 font-semibold">Amount</th>
                  <th className="text-left px-5 py-3 font-semibold">Current Stage</th>
                  <th className="text-left px-5 py-3 font-semibold">Status</th>
                  <th className="text-left px-5 py-3 font-semibold">Last Updated</th>
                  <th className="text-right px-5 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-100/60">
                {filteredProposals.map((proposal) => {
                  const verCount = versions.filter(
                    (v) => v.proposal_id === proposal.proposal_id
                  ).length;

                  return (
                    <tr
                      key={proposal.proposal_id}
                      className="hover:bg-emerald-50/30 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                        {proposal.proposal_id}
                      </td>
                      <td className="px-5 py-3.5 max-w-xs">
                        <p className="font-medium text-slate-900 truncate">{proposal.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {proposal.category} · v{verCount}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBDT(proposal.requested_amount)}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {getStageName(proposal.current_stage, proposal.status)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge status={proposal.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(proposal.updated_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {proposal.status === 'Draft' && (
                            <button
                              type="button"
                              disabled={submittingId === proposal.proposal_id}
                              onClick={async () => {
                                setSubmittingId(proposal.proposal_id);
                                try {
                                  await submitDraft(proposal.proposal_id);
                                  onOpenProposal(proposal.proposal_id);
                                } finally {
                                  setSubmittingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 rounded-md transition-colors"
                            >
                              <Send className="w-3 h-3" />
                              <span>{submittingId === proposal.proposal_id ? 'Submitting...' : 'Submit'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenProposal(proposal.proposal_id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                              proposal.status === 'Revision Requested'
                                ? 'bg-orange-600 text-white hover:bg-orange-700'
                                : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200/80'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>
                              {proposal.status === 'Revision Requested'
                                ? 'Review & Resubmit'
                                : 'View / Track'}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Proposal Modal */}
      <ProposalFormModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        mode="create"
        onCompleted={(newId) => onOpenProposal(newId)}
      />
    </div>
  );
}
