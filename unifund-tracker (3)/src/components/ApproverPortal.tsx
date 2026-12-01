import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Bell, Clock, Eye, Plus, Search, Send } from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { Proposal, ProposalStatus } from '../types/dbms';
import { formatBDT, formatDateTime, formatShortDate, getShortRoleLabel } from '../utils/format';
import { ProposalFormModal } from './ProposalFormModal';
import { StatusBadge } from './StatusBadge';

interface ApproverPortalProps {
  activeTab: 'dashboard' | 'pending' | 'all_proposals';
  onOpenProposal: (proposalId: string, readOnly?: boolean) => void;
  onNavigateTab: (tab: 'dashboard' | 'pending' | 'all_proposals') => void;
}

export function ApproverPortal({
  activeTab,
  onOpenProposal,
  onNavigateTab,
}: ApproverPortalProps) {
  const {
    currentUser,
    currentUserStage,
    proposals,
    users,
    stages,
    versions,
    approvals,
    fundReleases,
    notifications,
    submitDraft,
  } = useUniFundStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProposalStatus | 'ALL'>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [adminDashboardView, setAdminDashboardView] = useState<'overview' | 'activity_log'>('overview');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setDeptFilter('ALL');
  }, [currentUser?.user_id, activeTab]);

  useEffect(() => {
    setAdminDashboardView('overview');
  }, [currentUser?.user_id]);

  const isAdmin = currentUser?.role === 'admin';
  const isTeacher = currentUser?.role === 'teacher';
  const isAdminPortal = !isTeacher;

  const pendingAtMyStage = useMemo(() => {
    if (!currentUserStage) return [];
    return proposals
      .filter(
        (p) => p.status === 'Pending' && p.current_stage === currentUserStage.stage_id
      )
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }, [proposals, currentUserStage]);

  const activeProcessProposals = useMemo(() => {
    return [...proposals].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  }, [proposals]);

  const teacherProposals = useMemo(() => {
    if (!currentUser) return [];
    return proposals
      .filter((p) => p.student_id === currentUser.user_id)
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }, [proposals, currentUser]);

  const statusDistribution = useMemo(() => {
    const counts: Record<ProposalStatus, number> = {
      Pending: 0,
      Approved: 0,
      'Revision Requested': 0,
      Rejected: 0,
      Draft: 0,
    };
    proposals.forEach((p) => {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
    });
    const total = Math.max(proposals.length, 1);
    return [
      { label: 'Pending', count: counts.Pending, pct: Math.round((counts.Pending / total) * 100), color: 'bg-amber-500' },
      { label: 'Approved', count: counts.Approved, pct: Math.round((counts.Approved / total) * 100), color: 'bg-emerald-600' },
      { label: 'Revision Requested', count: counts['Revision Requested'], pct: Math.round((counts['Revision Requested'] / total) * 100), color: 'bg-orange-500' },
      { label: 'Rejected', count: counts.Rejected, pct: Math.round((counts.Rejected / total) * 100), color: 'bg-red-600' },
      { label: 'Draft', count: counts.Draft, pct: Math.round((counts.Draft / total) * 100), color: 'bg-slate-400' },
    ];
  }, [proposals]);

  const departments = useMemo(() => {
    const set = new Set(proposals.map((p) => p.department));
    return Array.from(set).sort();
  }, [proposals]);

  const filteredAllProposals = useMemo(() => {
    return proposals
      .filter((p) => {
        if (isTeacher && p.student_id !== currentUser?.user_id) return false;
        const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
        const matchesDept = deptFilter === 'ALL' || p.department === deptFilter;
        const student = users.find((u) => u.user_id === p.student_id);
        const q = searchQuery.trim().toLowerCase();
        const matchesQuery =
          !q ||
          p.proposal_id.toLowerCase().includes(q) ||
          p.title.toLowerCase().includes(q) ||
          (student?.name.toLowerCase().includes(q) ?? false);
        return matchesStatus && matchesDept && matchesQuery;
      })
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }, [proposals, statusFilter, deptFilter, searchQuery, users, isTeacher, currentUser]);

  // Submitted proposals visible in Admin Activity Log (newest first)
  const incomingAdminProposals = useMemo(() => {
    return proposals
      .filter((p) => p.status !== 'Draft')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [proposals]);

  const adminUnreadNotifications = useMemo(() => {
    if (!currentUser) return [];
    return notifications
      .filter((n) => n.user_id === currentUser.user_id && !n.is_read)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [notifications, currentUser]);

  const adminActivityEntries = useMemo(() => {
    const entries: {
      id: string;
      proposalId: string;
      proposalTitle: string;
      timestamp: string;
      actorName: string;
      actorRole: string;
      actionLabel: string;
      tone: 'neutral' | 'approve' | 'revision' | 'reject' | 'release';
      comment: string;
      earlierFile?: string;
      revisedFile?: string;
      versionNo?: number;
    }[] = [];

    incomingAdminProposals.forEach((proposal) => {
      const applicant = users.find((u) => u.user_id === proposal.student_id);
      const pVersions = versions
        .filter((v) => v.proposal_id === proposal.proposal_id)
        .sort((a, b) => a.version_no - b.version_no);
      const pApprovals = approvals.filter((a) => a.proposal_id === proposal.proposal_id);
      const release = fundReleases.find((f) => f.proposal_id === proposal.proposal_id);

      pVersions.forEach((ver, idx) => {
        if (ver.version_no === 1) {
          entries.push({
            id: `adm-ver-${ver.version_id}`,
            proposalId: proposal.proposal_id,
            proposalTitle: proposal.title,
            timestamp: ver.submitted_at,
            actorName: applicant?.name ?? 'Applicant',
            actorRole: getShortRoleLabel(applicant?.role ?? 'student'),
            actionLabel: `Submitted ${proposal.proposal_id} (v1)`,
            tone: 'neutral',
            comment: `Requested ${formatBDT(ver.amount)} · ${proposal.department}`,
            revisedFile: ver.file_name,
            versionNo: 1,
          });
        } else {
          const prevVer = pVersions[idx - 1];
          entries.push({
            id: `adm-ver-${ver.version_id}`,
            proposalId: proposal.proposal_id,
            proposalTitle: proposal.title,
            timestamp: ver.submitted_at,
            actorName: applicant?.name ?? 'Applicant',
            actorRole: getShortRoleLabel(applicant?.role ?? 'student'),
            actionLabel: `Resubmitted Revision ${proposal.proposal_id} (v${ver.version_no})`,
            tone: 'neutral',
            comment: `Updated budget to ${formatBDT(ver.amount)}.`,
            earlierFile: prevVer?.file_name,
            revisedFile: ver.file_name,
            versionNo: ver.version_no,
          });
        }
      });

      pApprovals.forEach((apr) => {
        const actor = users.find((u) => u.user_id === apr.approver_id);
        const stage = stages.find((s) => s.stage_id === apr.stage_id);
        const ver = pVersions.find((v) => v.version_id === apr.version_id);
        const isFinalReleaseApproval =
          apr.action === 'approve' &&
          (stage?.role === 'vc' ||
            (release?.released_by === apr.approver_id && release?.released_at === apr.action_at));

        entries.push({
          id: `adm-apr-${apr.approval_id}`,
          proposalId: proposal.proposal_id,
          proposalTitle: proposal.title,
          timestamp: apr.action_at,
          actorName: actor?.name ?? 'Approver',
          actorRole: stage?.stage_name ?? getShortRoleLabel(actor?.role ?? 'dept_head'),
          actionLabel:
            apr.action === 'approve'
              ? isFinalReleaseApproval
                ? `Final Approval & Fund Released (${proposal.proposal_id})`
                : `Approved ${proposal.proposal_id} (${stage?.stage_name})`
              : apr.action === 'revision'
                ? `Requested Revision on ${proposal.proposal_id} (${stage?.stage_name})`
                : `Rejected ${proposal.proposal_id} (${stage?.stage_name})`,
          tone:
            apr.action === 'approve'
              ? isFinalReleaseApproval
                ? 'release'
                : 'approve'
              : apr.action === 'revision'
                ? 'revision'
                : 'reject',
          comment: apr.comment,
          earlierFile: apr.action === 'revision' ? ver?.file_name : undefined,
          versionNo: ver?.version_no,
        });
      });
    });

    return entries.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [incomingAdminProposals, users, versions, approvals, fundReleases, stages]);

  function getStageName(stageId: number | null, status: ProposalStatus): string {
    if (status === 'Draft') return 'Draft';
    if (status === 'Approved') return 'Fund Released';
    if (!stageId) return '—';
    return stages.find((s) => s.stage_id === stageId)?.stage_name ?? `Stage ${stageId}`;
  }

  function getNextStageName(proposal: Proposal): string {
    if (proposal.status === 'Draft') {
      const firstId = proposal.required_stages?.[0] ?? 1;
      return stages.find((s) => s.stage_id === firstId)?.stage_name ?? 'Department Head';
    }
    if (proposal.status === 'Approved' || proposal.status === 'Rejected') {
      return 'Completed';
    }
    if (!proposal.current_stage) return '—';
    const nextId = proposal.required_stages?.find((id) => id > proposal.current_stage!);
    if (!nextId) return 'Final Release';
    return stages.find((s) => s.stage_id === nextId)?.stage_name ?? '—';
  }

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isAdmin
              ? activeTab === 'all_proposals'
                ? 'All University Proposals'
                : 'Admin Approval Process Monitor'
              : isTeacher
                ? activeTab === 'all_proposals'
                  ? 'My Proposals'
                  : 'Teacher Portal'
                : activeTab === 'dashboard'
                  ? `${currentUserStage?.stage_name ?? 'Approver'} Dashboard`
                  : activeTab === 'pending'
                    ? `Pending Approvals (${currentUserStage?.stage_name})`
                    : 'All University Proposals'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser?.name} · {currentUser?.department}
            {currentUserStage
              ? ` · Stage ${currentUserStage.stage_order} of ${stages.length}`
              : isAdmin
                ? ' · Monitoring all approval stages'
                : ' · Faculty Member'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'dashboard' && isAdminPortal && (
            <div className="inline-flex items-center p-1 bg-white border border-emerald-200 rounded-lg shadow-xs">
              <button
                type="button"
                onClick={() => setAdminDashboardView('overview')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  adminDashboardView === 'overview'
                    ? 'bg-emerald-800 text-white'
                    : 'text-emerald-900 hover:bg-emerald-50'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setAdminDashboardView('activity_log')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  adminDashboardView === 'activity_log'
                    ? 'bg-emerald-800 text-white'
                    : 'text-emerald-900 hover:bg-emerald-50'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Activity Log ({incomingAdminProposals.length})</span>
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && currentUserStage && pendingAtMyStage.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('pending')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open Pending Queue ({pendingAtMyStage.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {isTeacher && (
            <button
              type="button"
              onClick={() => setIsNewModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-lg transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Submit New Budget Proposal</span>
            </button>
          )}
        </div>
      </div>

      {/* Incoming Proposal Notification Strip for Admin Portal */}
      {activeTab === 'dashboard' &&
        isAdminPortal &&
        (adminUnreadNotifications.length > 0 || pendingAtMyStage.length > 0) && (
          <div className="bg-gradient-to-r from-emerald-800 to-emerald-700 text-white rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2 bg-white/15 rounded-lg shrink-0">
                <Bell className="w-4 h-4 text-emerald-50" />
              </div>
              <div className="text-xs sm:text-sm">
                <p className="font-semibold">
                  {pendingAtMyStage.length > 0
                    ? `${pendingAtMyStage.length} incoming proposal${pendingAtMyStage.length > 1 ? 's' : ''} awaiting your decision`
                    : `${adminUnreadNotifications.length} unread proposal notification${adminUnreadNotifications.length > 1 ? 's' : ''}`}
                </p>
                {adminUnreadNotifications[0] && (
                  <p className="text-xs text-emerald-100 mt-0.5 line-clamp-1">
                    Latest: {adminUnreadNotifications[0].message}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {pendingAtMyStage.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenProposal(pendingAtMyStage[0].proposal_id, false)}
                  className="px-3 py-1.5 text-xs font-semibold bg-white text-emerald-900 hover:bg-emerald-50 rounded-lg transition-colors"
                >
                  Review {pendingAtMyStage[0].proposal_id}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAdminDashboardView('activity_log')}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-900/60 hover:bg-emerald-900 text-white border border-emerald-400/30 rounded-lg transition-colors"
              >
                View Activity Log
              </button>
            </div>
          </div>
        )}

      {/* ADMIN PORTAL ACTIVITY LOG VIEW (Dashboard option) */}
      {activeTab === 'dashboard' && isAdminPortal && adminDashboardView === 'activity_log' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-emerald-200/80 rounded-xl p-4">
              <p className="text-xs font-medium text-emerald-900/70">Proposals Received</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-950 mt-1">
                {incomingAdminProposals.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Total submitted proposals across BAUST
              </p>
            </div>

            <div className="bg-white border border-emerald-200/80 rounded-xl p-4">
              <p className="text-xs font-medium text-amber-700">Currently Pending Here</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                {isAdmin
                  ? proposals.filter((p) => p.status === 'Pending').length
                  : pendingAtMyStage.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Awaiting active approval decision
              </p>
            </div>

            <div className="bg-emerald-900 border border-emerald-800 rounded-xl p-4 text-white">
              <p className="text-xs font-medium text-emerald-200">Latest Proposal Submitted</p>
              <p className="text-sm font-semibold mt-1.5">
                {incomingAdminProposals[0]
                  ? formatDateTime(incomingAdminProposals[0].created_at)
                  : 'No submissions yet'}
              </p>
              {incomingAdminProposals[0] && (
                <p className="text-[11px] text-emerald-200/80 mt-0.5 truncate">
                  {incomingAdminProposals[0].proposal_id} · {incomingAdminProposals[0].title}
                </p>
              )}
            </div>
          </div>

          {/* Incoming Proposals Submission Schedule */}
          <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-emerald-100 bg-emerald-50/40 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Incoming Proposals &amp; Submission Time
                </h3>
                <p className="text-xs text-slate-500">
                  Showing how many proposals came in and when each was submitted
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-200 px-2.5 py-1 rounded-md">
                <Clock className="w-3.5 h-3.5 text-emerald-700" />
                <span>{incomingAdminProposals.length} Total</span>
              </span>
            </div>

            {incomingAdminProposals.length === 0 ? (
              <div className="py-10 px-6 text-center">
                <p className="text-sm font-medium text-slate-700">No proposals received yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-emerald-50/60 text-xs text-emerald-950/75 border-b border-emerald-100">
                    <tr>
                      <th className="text-left px-5 py-3 font-semibold">ID</th>
                      <th className="text-left px-5 py-3 font-semibold">Proposal &amp; Applicant</th>
                      <th className="text-left px-5 py-3 font-semibold">Submitted At</th>
                      <th className="text-left px-5 py-3 font-semibold">Last Updated</th>
                      <th className="text-right px-5 py-3 font-semibold">Amount</th>
                      <th className="text-left px-5 py-3 font-semibold">Status</th>
                      <th className="text-right px-5 py-3 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-100/60">
                    {incomingAdminProposals.map((p) => {
                      const applicant = users.find((u) => u.user_id === p.student_id);
                      return (
                        <tr key={p.proposal_id} className="hover:bg-emerald-50/30 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                            {p.proposal_id}
                          </td>
                          <td className="px-5 py-3.5 max-w-xs">
                            <p className="font-medium text-slate-900 truncate">{p.title}</p>
                            <p className="text-xs text-slate-500 truncate">
                              {applicant?.name ?? p.student_id} · {p.department}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                            {formatDateTime(p.created_at)}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(p.updated_at)}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatBDT(p.requested_amount)}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <StatusBadge status={p.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenProposal(p.proposal_id, false)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Full Activity Log Timeline */}
          <div className="bg-white border border-emerald-200/80 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-1">Full Activity Log</h3>
            <p className="text-xs text-slate-500 mb-5">
              Chronological submission, revision, and approval trail across incoming proposals
            </p>

            {adminActivityEntries.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                No activity recorded yet.
              </p>
            ) : (
              <div className="space-y-4">
                {adminActivityEntries.map((item) => {
                  const dotColor =
                    item.tone === 'approve' || item.tone === 'release'
                      ? 'bg-emerald-600'
                      : item.tone === 'revision'
                        ? 'bg-orange-600'
                        : item.tone === 'reject'
                          ? 'bg-red-600'
                          : 'bg-emerald-700';

                  return (
                    <div
                      key={item.id}
                      className="flex gap-3.5 pb-4 border-b border-emerald-100/70 last:border-b-0 last:pb-0"
                    >
                      <div className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${dotColor}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold text-slate-900">{item.actionLabel}</span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="text-xs text-slate-600">
                              {item.actorName} ({item.actorRole})
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {formatDateTime(item.timestamp)}
                          </span>
                        </div>

                        <p className="text-xs font-medium text-emerald-900 mt-0.5 truncate">
                          {item.proposalTitle}
                        </p>
                        <p className="text-xs text-slate-700 mt-1 leading-relaxed">{item.comment}</p>

                        {(item.earlierFile || item.revisedFile) && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-mono bg-emerald-50/50 border border-emerald-200/70 rounded-md px-3 py-1.5 w-fit">
                            {item.earlierFile && item.revisedFile ? (
                              <>
                                <span className="text-slate-500">
                                  Earlier File: <span className="text-slate-800">{item.earlierFile}</span>
                                </span>
                                <span className="text-slate-400">→</span>
                                <span className="text-emerald-800 font-semibold">
                                  Revised File: {item.revisedFile}
                                </span>
                              </>
                            ) : item.earlierFile ? (
                              <span className="text-slate-600">
                                Reviewed File (v{item.versionNo}):{' '}
                                <span className="text-slate-900 font-medium">{item.earlierFile}</span>
                              </span>
                            ) : (
                              <span className="text-slate-600">
                                Attached File:{' '}
                                <span className="text-slate-900 font-medium">{item.revisedFile}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DASHBOARD TAB (KPI Summary Cards skipped for non-students) */}
      {activeTab === 'dashboard' && isAdmin && adminDashboardView === 'overview' && (
        <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Live Proposal Approval Process
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('all_proposals')}
              className="text-xs font-semibold text-emerald-800 hover:underline"
            >
              Filter All Proposals
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-emerald-50/60 text-xs text-emerald-950/70 border-b border-emerald-100">
                <tr>
                  <th className="text-left px-5 py-3 font-semibold">ID</th>
                  <th className="text-left px-5 py-3 font-semibold">Proposal &amp; Applicant</th>
                  <th className="text-right px-5 py-3 font-semibold">Amount</th>
                  <th className="text-left px-5 py-3 font-semibold">Current Stage</th>
                  <th className="text-left px-5 py-3 font-semibold">Next in Order</th>
                  <th className="text-left px-5 py-3 font-semibold">Status</th>
                  <th className="text-right px-5 py-3 font-semibold">Process</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-100/60">
                {activeProcessProposals.map((p) => {
                  const applicant = users.find((u) => u.user_id === p.student_id);
                  return (
                    <tr key={p.proposal_id} className="hover:bg-emerald-50/30 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                        {p.proposal_id}
                      </td>
                      <td className="px-5 py-3.5 max-w-xs">
                        <p className="font-medium text-slate-900 truncate">{p.title}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {applicant?.name ?? p.student_id} · {p.department}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatBDT(p.requested_amount)}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {getStageName(p.current_stage, p.status)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {getNextStageName(p)}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenProposal(p.proposal_id, false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-md transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>See Process</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'dashboard' && isTeacher && (
        <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-100">
            <h3 className="text-base font-semibold text-slate-900">
              My Proposals
            </h3>
            <p className="text-xs text-slate-500">
              Submit faculty budget proposals and track their approval stages
            </p>
          </div>

          {teacherProposals.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-slate-700">No proposals found</p>
              <p className="text-xs text-slate-500 mt-1">
                Submit a new budget proposal to start the multi-stage approval workflow.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-emerald-50/60 text-xs text-emerald-950/70 border-b border-emerald-100">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">ID</th>
                    <th className="text-left px-5 py-3 font-semibold">Proposal &amp; Applicant</th>
                    <th className="text-right px-5 py-3 font-semibold">Amount</th>
                    <th className="text-left px-5 py-3 font-semibold">Current Stage</th>
                    <th className="text-left px-5 py-3 font-semibold">Status</th>
                    <th className="text-right px-5 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100/60">
                  {teacherProposals.map((p) => {
                    const applicant = users.find((u) => u.user_id === p.student_id);
                    const isMine = p.student_id === currentUser?.user_id;
                    return (
                      <tr key={p.proposal_id} className="hover:bg-emerald-50/30 transition-colors">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                          {p.proposal_id}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">{p.title}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {applicant?.name} · {p.category}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatBDT(p.requested_amount)}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {getStageName(p.current_stage, p.status)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {isMine && p.status === 'Draft' && (
                              <button
                                type="button"
                                disabled={submittingId === p.proposal_id}
                                onClick={async () => {
                                  setSubmittingId(p.proposal_id);
                                  try {
                                    await submitDraft(p.proposal_id);
                                    onOpenProposal(p.proposal_id, false);
                                  } finally {
                                    setSubmittingId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 rounded-md transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                <span>{submittingId === p.proposal_id ? 'Submitting...' : 'Submit'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenProposal(p.proposal_id, !isMine)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Track Process</span>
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
      )}

      {activeTab === 'dashboard' && !isAdmin && !isTeacher && adminDashboardView === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Proposals by Status Chart */}
          <div className="lg:col-span-2 bg-white border border-emerald-200/70 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Proposals by Status</h3>
                <p className="text-xs text-slate-500">University-wide ({proposals.length} total)</p>
              </div>
            </div>

            <div className="space-y-3.5">
              {statusDistribution.map((bar) => (
                <div key={bar.label}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">{bar.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {bar.count} ({bar.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-emerald-50 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${bar.color}`}
                      style={{ width: `${bar.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Queue Preview */}
          <div className="lg:col-span-3 bg-white border border-emerald-200/70 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-emerald-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ready for {currentUserStage?.stage_name} Review
                </h3>
                <p className="text-xs text-slate-500">
                  Only proposals currently assigned to your stage
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('pending')}
                className="text-xs font-semibold text-emerald-800 hover:underline"
              >
                View Queue
              </button>
            </div>

            {pendingAtMyStage.length === 0 ? (
              <div className="p-8 text-center my-auto">
                <p className="text-sm font-medium text-slate-700">No proposals awaiting your action</p>
                <p className="text-xs text-slate-500 mt-1">
                  You can inspect university-wide progress under All Proposals.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-emerald-100/60">
                {pendingAtMyStage.map((p) => {
                  const student = users.find((u) => u.user_id === p.student_id);
                  return (
                    <div
                      key={p.proposal_id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-emerald-50/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-emerald-800">
                            {p.proposal_id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{student?.name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{p.category}</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                          {p.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                          {formatBDT(p.requested_amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenProposal(p.proposal_id, false)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-md transition-colors whitespace-nowrap"
                        >
                          Review
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PENDING APPROVALS TAB */}
      {activeTab === 'pending' && (
        <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-100">
            <h3 className="text-base font-semibold text-slate-900">
              Pending Approvals Queue
            </h3>
            <p className="text-xs text-slate-500">
              Showing only proposals at the {currentUserStage?.stage_name} stage
            </p>
          </div>

          {pendingAtMyStage.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-slate-700">Queue is clear</p>
              <p className="text-xs text-slate-500 mt-1">
                No proposals are currently pending at the {currentUserStage?.stage_name} stage.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-emerald-50/60 text-xs text-emerald-950/70 border-b border-emerald-100">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">ID</th>
                    <th className="text-left px-5 py-3 font-semibold">Proposal</th>
                    <th className="text-left px-5 py-3 font-semibold">Student &amp; Dept</th>
                    <th className="text-right px-5 py-3 font-semibold">Amount</th>
                    <th className="text-left px-5 py-3 font-semibold">Version</th>
                    <th className="text-left px-5 py-3 font-semibold">Updated</th>
                    <th className="text-right px-5 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100/60">
                  {pendingAtMyStage.map((p) => {
                    const student = users.find((u) => u.user_id === p.student_id);
                    const verCount = versions.filter(
                      (v) => v.proposal_id === p.proposal_id
                    ).length;

                    return (
                      <tr key={p.proposal_id} className="hover:bg-emerald-50/30 transition-colors">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                          {p.proposal_id}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">{p.title}</p>
                          <p className="text-xs text-slate-500">{p.category}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-xs font-medium text-slate-800">{student?.name}</p>
                          <p className="text-xs text-slate-500">{p.department}</p>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatBDT(p.requested_amount)}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                          v{verCount}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {formatShortDate(p.updated_at)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenProposal(p.proposal_id, false)}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-700 rounded-md transition-colors"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ALL PROPOSALS TAB */}
      {activeTab === 'all_proposals' && (
        <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isAdmin
                  ? 'All Proposals Process Directory'
                  : isTeacher
                    ? 'My Proposals'
                    : 'All Proposals (Read-Only Directory)'}
              </h3>
              <p className="text-xs text-slate-500">
                {isTeacher
                  ? 'Proposals submitted by you'
                  : 'Inspect status and audit trails across every department'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, title, student..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-emerald-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 w-52"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ProposalStatus | 'ALL')}
                aria-label="Filter by status"
                className="px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-emerald-50/40 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Revision Requested">Revision Requested</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Draft">Draft</option>
              </select>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filter by department"
                className="px-3 py-1.5 text-xs border border-emerald-200 rounded-lg bg-emerald-50/40 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700 max-w-[200px]"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredAllProposals.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-slate-700">No proposals match your filters</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setDeptFilter('ALL');
                }}
                className="mt-3 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-emerald-50/60 text-xs text-emerald-950/70 border-b border-emerald-100">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">ID</th>
                    <th className="text-left px-5 py-3 font-semibold">Title</th>
                    <th className="text-left px-5 py-3 font-semibold">Applicant / Dept</th>
                    <th className="text-right px-5 py-3 font-semibold">Amount</th>
                    <th className="text-left px-5 py-3 font-semibold">Stage</th>
                    <th className="text-left px-5 py-3 font-semibold">Status</th>
                    <th className="text-right px-5 py-3 font-semibold">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-100/60">
                  {filteredAllProposals.map((p) => {
                    const student = users.find((u) => u.user_id === p.student_id);
                    return (
                      <tr key={p.proposal_id} className="hover:bg-emerald-50/30 transition-colors">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-emerald-800 whitespace-nowrap">
                          {p.proposal_id}
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">{p.title}</p>
                          <p className="text-xs text-slate-500">{p.category}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-xs font-medium text-slate-800">{student?.name}</p>
                          <p className="text-xs text-slate-500">{p.department}</p>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatBDT(p.requested_amount)}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {getStageName(p.current_stage, p.status)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenProposal(p.proposal_id, !isAdmin)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-md transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isTeacher && (
        <ProposalFormModal
          isOpen={isNewModalOpen}
          onClose={() => setIsNewModalOpen(false)}
          mode="create"
          onCompleted={(newId) => onOpenProposal(newId, false)}
        />
      )}
    </div>
  );
}
