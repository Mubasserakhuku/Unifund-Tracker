import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ClipboardCheck,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { formatRelativeTime, getShortRoleLabel } from '../utils/format';
import { ApproverPortal } from './ApproverPortal';
import { NotificationsPage } from './NotificationsPage';
import { ProposalDetailView } from './ProposalDetailView';
import { StudentDashboard } from './StudentDashboard';
import { UniversityCrest } from './UniversityCrest';

type NavTab = 'dashboard' | 'my_proposals' | 'pending' | 'all_proposals' | 'notifications';

export function AppShell() {
  const {
    currentUser,
    currentUserStage,
    demoRoleSwitchAllowed,
    users,
    stages,
    proposals,
    notifications,
    logout,
    switchUser,
    markNotificationRead,
    markAllNotificationsRead,
  } = useUniFundStore();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [detailReadOnly, setDetailReadOnly] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    return notifications
      .filter((n) => n.user_id === currentUser.user_id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [notifications, currentUser]);

  const unreadCount = useMemo(
    () => userNotifications.filter((n) => !n.is_read).length,
    [userNotifications]
  );

  const pendingApproverCount = useMemo(() => {
    if (!currentUserStage) return 0;
    return proposals.filter(
      (p) => p.status === 'Pending' && p.current_stage === currentUserStage.stage_id
    ).length;
  }, [proposals, currentUserStage]);

  // Quick-switch accounts: include all students, teachers, 5 approval stages, and Central Admin
  const demoSwitchUsers = useMemo(() => {
    const roleOrder: Record<string, number> = {
      student: 0,
      teacher: 1,
      dept_head: 2,
      asw: 3,
      iqac: 4,
      treasurer: 5,
      vc: 6,
      admin: 7,
    };
    return [...users].sort((a, b) => (roleOrder[a.role] ?? 99) - (roleOrder[b.role] ?? 99));
  }, [users]);

  if (!currentUser) return null;

  const isStudent = currentUser.role === 'student';
  const isTeacher = currentUser.role === 'teacher';
  const isAdmin = currentUser.role === 'admin';

  function handleNavSelect(tab: NavTab) {
    setActiveTab(tab);
    setSelectedProposalId(null);
    setDetailReadOnly(false);
    setMobileMenuOpen(false);
  }

  function handleOpenProposal(proposalId: string, readOnly = false) {
    setSelectedProposalId(proposalId);
    setDetailReadOnly(readOnly);
    setBellOpen(false);
    setMobileMenuOpen(false);
  }

  async function handleSwitchUser(newUserId: string) {
    const target = users.find((u) => u.user_id === newUserId);
    if (!target) return;
    await switchUser(newUserId);

    if (selectedProposalId) {
      const prop = proposals.find((p) => p.proposal_id === selectedProposalId);
      if (target.role === 'student' && prop?.student_id !== target.user_id) {
        setSelectedProposalId(null);
      } else {
        // Keep the open proposal visible (read-only if teacher viewing another user's proposal)
        setDetailReadOnly(target.role === 'teacher' && prop?.student_id !== target.user_id);
        setActiveTab('dashboard');
        return;
      }
    }

    if (target.role !== 'student') {
      const targetStage = stages.find((s) => s.role === target.role);
      const pendingForTarget = targetStage
        ? proposals
            .filter((p) => p.status === 'Pending' && p.current_stage === targetStage.stage_id)
            .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        : [];

      // If no proposal detail was open and the approver has an awaiting proposal, show Pending Approvals directly
      if (pendingForTarget.length > 0) {
        setActiveTab('pending');
        return;
      }
    }

    setActiveTab('dashboard');
  }

  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = isStudent
    ? [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'my_proposals', label: 'My Proposals', icon: FolderKanban },
        { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
      ]
    : isAdmin
      ? [
          { id: 'dashboard', label: 'Process Monitor', icon: LayoutDashboard },
          { id: 'all_proposals', label: 'All Proposals', icon: FileSpreadsheet },
          { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
        ]
      : isTeacher
        ? [
            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'all_proposals', label: 'My Proposals', icon: FileSpreadsheet },
            { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
          ]
        : [
            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            {
              id: 'pending',
              label: 'Pending Approvals',
              icon: ClipboardCheck,
              badge: pendingApproverCount,
            },
            { id: 'all_proposals', label: 'All Proposals', icon: FileSpreadsheet },
            { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
          ];

  const portalLabel = isStudent
    ? 'Student Portal'
    : isAdmin
      ? 'Admin Portal'
      : isTeacher
        ? 'Teacher Portal'
        : `${currentUserStage?.stage_name ?? 'Approver'} Portal`;

  const currentBreadcrumb = selectedProposalId
    ? `${portalLabel} / ${selectedProposalId}`
    : `${portalLabel} / ${navItems.find((i) => i.id === activeTab)?.label ?? 'Dashboard'}`;

  function getRoleSwitcherLabel(user: (typeof users)[number]): string {
    const sameRoleUsers = demoSwitchUsers.filter((u) => u.role === user.role);
    const baseRole =
      user.role === 'dept_head'
        ? 'Department Head'
        : user.role === 'admin'
          ? 'Central Admin'
          : getShortRoleLabel(user.role);

    if (sameRoleUsers.length <= 1) {
      return baseRole;
    }

    if (user.role === 'student' && user.id_number) {
      return `${baseRole} · ID ${user.id_number}`;
    }

    const sameDeptCount = sameRoleUsers.filter((u) => u.department === user.department).length;
    if (sameDeptCount === 1 && user.department) {
      return `${baseRole} · ${user.department}`;
    }

    const idx = sameRoleUsers.findIndex((u) => u.user_id === user.user_id) + 1;
    return `${baseRole} #${idx}`;
  }

  return (
    <div className="min-h-screen bg-[#eef7f2] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-emerald-200/80 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Lockup (Unified BAUST Forest Green Top Band) */}
        <div className="h-16 px-5 bg-[#053b27] border-b-2 border-b-[#c89d28]/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-white p-1 rounded-lg shadow-xs shrink-0">
              <UniversityCrest className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white tracking-tight truncate">
                UniFund Tracker
              </p>
              <p className="text-[10px] font-semibold text-amber-300 tracking-widest uppercase truncate">
                BAUST Saidpur
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-emerald-100 hover:text-white rounded-md"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto" aria-label="Main Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = !selectedProposalId && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#053b27] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-950'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md tabular-nums ${
                      isActive
                        ? 'bg-emerald-800 text-amber-200'
                        : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Current User + Logout */}
        <div className="p-3.5 border-t border-emerald-200/70 space-y-2.5 bg-emerald-50/50">
          <div className="px-2 py-1">
            <p className="text-xs font-semibold text-emerald-950 truncate">{currentUser.name}</p>
            <p className="text-[11px] text-emerald-800/75 truncate">
              {getShortRoleLabel(currentUser.role)} ·{' '}
              {currentUser.role === 'student' && currentUser.id_number
                ? `ID: ${currentUser.id_number}`
                : currentUser.email}
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Authoritative BAUST Forest-Green Header) */}
        <header className="h-16 bg-[#053b27] text-white border-b-2 border-b-[#c89d28]/70 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-emerald-100 hover:text-white rounded-lg hover:bg-emerald-900/60"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white tracking-tight truncate">
                {currentBreadcrumb}
              </p>
              <p className="text-[11px] text-emerald-200/80 hidden sm:block truncate">
                Budget Proposal &amp; Fund Release Authorization · Saidpur Cantonment
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Role-Only Switcher (No personal names shown in role zone) */}
            {(demoRoleSwitchAllowed || currentUser.role === 'admin') && demoSwitchUsers.length > 0 && (
              <div className="flex items-center gap-2 bg-emerald-950/55 border border-emerald-700/80 rounded-lg px-2.5 py-1.5 whitespace-nowrap shrink-0">
                <Users className="w-3.5 h-3.5 text-amber-300 shrink-0 hidden sm:block" />
                <label
                  htmlFor="switch-user-select"
                  className="text-[11px] font-medium text-emerald-200/85 hidden md:inline whitespace-nowrap"
                >
                  Role:
                </label>
                <select
                  id="switch-user-select"
                  value={currentUser.user_id}
                  onChange={(e) => handleSwitchUser(e.target.value)}
                  aria-label="Switch active role"
                  className="text-xs font-semibold text-white bg-transparent focus:outline-none cursor-pointer pr-1 whitespace-nowrap"
                >
                  {demoSwitchUsers.map((u) => (
                    <option
                      key={u.user_id}
                      value={u.user_id}
                      className="bg-[#053b27] text-white"
                    >
                      {getRoleSwitcherLabel(u)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notification Bell with Dropdown */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                className="relative p-2 text-emerald-100 hover:text-white hover:bg-emerald-900/70 border border-transparent hover:border-emerald-700/70 rounded-lg transition-colors"
                aria-label={`Notifications (${unreadCount} unread)`}
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-amber-400 text-[#053b27] text-[10px] font-mono font-bold tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-slate-900 border border-emerald-200 rounded-xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-emerald-100 flex items-center justify-between bg-emerald-50/70">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-emerald-100/70">
                    {userNotifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">
                        No notifications for this account.
                      </p>
                    ) : (
                      userNotifications.slice(0, 6).map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.notification_id);
                            handleOpenProposal(n.proposal_id, false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-emerald-50/40 transition-colors flex items-start gap-2.5 ${
                            !n.is_read ? 'bg-emerald-50/60' : ''
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              !n.is_read ? 'bg-emerald-700' : 'bg-slate-300'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-emerald-900">
                                {n.proposal_id}
                              </span>
                              <span>{formatRelativeTime(n.created_at)}</span>
                            </div>
                            <p className="text-xs text-slate-800 mt-0.5 line-clamp-2 leading-relaxed">
                              {n.message}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="px-4 py-2.5 border-t border-emerald-100 bg-emerald-50/60 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        handleNavSelect('notifications');
                      }}
                      className="text-xs font-semibold text-emerald-900 hover:underline"
                    >
                      Open Full Notifications Page
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Top Bar Logout Button */}
            <button
              type="button"
              onClick={logout}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-50 hover:text-white bg-emerald-900/70 hover:bg-red-700/85 border border-emerald-700/80 hover:border-red-500/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {selectedProposalId ? (
            <ProposalDetailView
              proposalId={selectedProposalId}
              onBack={() => {
                setSelectedProposalId(null);
                setDetailReadOnly(false);
              }}
              readOnly={detailReadOnly}
            />
          ) : activeTab === 'notifications' ? (
            <NotificationsPage onOpenProposal={(id) => handleOpenProposal(id, false)} />
          ) : isStudent ? (
            <StudentDashboard
              activeTab={activeTab === 'my_proposals' ? 'my_proposals' : 'dashboard'}
              onOpenProposal={(id) => handleOpenProposal(id, false)}
            />
          ) : (
            <ApproverPortal
              activeTab={
                activeTab === 'pending'
                  ? 'pending'
                  : activeTab === 'all_proposals'
                    ? 'all_proposals'
                    : 'dashboard'
              }
              onOpenProposal={(id, ro) => handleOpenProposal(id, Boolean(ro))}
              onNavigateTab={(tab) => handleNavSelect(tab)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
