import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedData, INITIAL_STAGES, SeedDatabase } from '../data/seedData';
import {
  ApprovalAction,
  ApprovalRecord,
  ApprovalStage,
  BudgetItem,
  FundReleaseRecord,
  NotificationRecord,
  Proposal,
  ProposalCategory,
  ProposalVersion,
  ToastItem,
  User,
  UserRole,
} from '../types/dbms';
import { formatBDT } from '../utils/format';

export interface ProposalFormInput {
  title: string;
  department: string;
  description: string;
  requested_amount: number;
  category: ProposalCategory;
  file_name: string;
  items: BudgetItem[];
  required_stages?: number[];
}

export type PublicStoreUser = Omit<User, 'password'> & { password?: string };

interface UniFundContextValue {
  // DBMS Tables
  users: PublicStoreUser[];
  stages: ApprovalStage[];
  proposals: Proposal[];
  versions: ProposalVersion[];
  approvals: ApprovalRecord[];
  notifications: NotificationRecord[];
  fundReleases: FundReleaseRecord[];

  // Session & UI State (in-memory auth token; never stored in localStorage)
  currentUser: PublicStoreUser | null;
  currentUserStage: ApprovalStage | null;
  demoRoleSwitchAllowed: boolean;
  toasts: ToastItem[];

  // Auth & Role Switcher
  login: (credentials: {
    portalType: 'student' | 'teacher' | 'admin';
    studentName?: string;
    idNumber?: string;
    teacherName?: string;
    department?: string;
    email?: string;
    password?: string;
    adminRole?: Exclude<UserRole, 'student' | 'teacher'>;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  switchUser: (userId: string) => Promise<void>;
  resetDemoData: () => void;

  // Proposal CRUD & Workflow Actions
  createProposal: (input: ProposalFormInput, submitImmediately: boolean) => Promise<Proposal>;
  updateDraftProposal: (proposalId: string, input: ProposalFormInput) => Promise<Proposal>;
  deleteDraftProposal: (proposalId: string) => Promise<{ ok: boolean; error?: string }>;
  submitDraft: (proposalId: string) => Promise<void>;
  resubmitProposal: (proposalId: string, input: ProposalFormInput) => Promise<void>;
  actOnProposal: (
    proposalId: string,
    action: ApprovalAction,
    comment: string,
    allocatedAmount?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleIgnoreStage: (
    proposalId: string,
    stageId: number
  ) => Promise<{ ok: boolean; error?: string }>;

  // Notification Actions
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  // Toast Actions
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const STORAGE_KEY = 'baust_unifund_state_v1';

interface PersistedPreviewState {
  db: SeedDatabase;
  currentUserId: string | null;
}

function loadInitialPreviewState(): PersistedPreviewState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedPreviewState>;
      if (
        parsed?.db &&
        Array.isArray(parsed.db.users) &&
        Array.isArray(parsed.db.proposals) &&
        Array.isArray(parsed.db.versions) &&
        Array.isArray(parsed.db.approvals) &&
        Array.isArray(parsed.db.notifications) &&
        Array.isArray(parsed.db.fundReleases)
      ) {
        return {
          db: {
            ...parsed.db,
            stages: INITIAL_STAGES.map((s) => ({ ...s })),
          },
          currentUserId: typeof parsed.currentUserId === 'string' ? parsed.currentUserId : null,
        };
      }
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return { db: createSeedData(), currentUserId: null };
}

const UniFundContext = createContext<UniFundContextValue | null>(null);

export function UniFundProvider({ children }: { children: React.ReactNode }) {
  const [initialState] = useState<PersistedPreviewState>(() => loadInitialPreviewState());
  const [db, setDb] = useState<SeedDatabase>(initialState.db);
  const [currentUserId, setCurrentUserId] = useState<string | null>(initialState.currentUserId);
  const [authenticatedUser, setAuthenticatedUser] = useState<PublicStoreUser | null>(null);
  const [postgresMode, setPostgresMode] = useState<boolean | null>(null);
  const [demoRoleSwitchAllowed, setDemoRoleSwitchAllowed] = useState<boolean>(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Auth bearer token strictly held in JS memory (never localStorage)
  const authTokenRef = useRef<string | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) {
          setPostgresMode(false);
          return;
        }
        const pgEnabled = Boolean(data.postgresConfigured);
        setPostgresMode(pgEnabled);
        setDemoRoleSwitchAllowed(Boolean(data.demoRoleSwitchAllowed));
        if (pgEnabled) {
          // Require explicit server sign-in when running against PostgreSQL
          setCurrentUserId(null);
          setAuthenticatedUser(null);
        }
      })
      .catch(() => {
        if (active) setPostgresMode(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Only persist preview state when PostgreSQL backend is not yet configured
  useEffect(() => {
    if (postgresMode !== false) return;
    try {
      const payload: PersistedPreviewState = { db, currentUserId };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [db, currentUserId, postgresMode]);

  const apiFetch = useCallback(async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (authTokenRef.current && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${authTokenRef.current}`);
    }
    const res = await fetch(url, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data?.error === 'string' ? data.error : 'Request failed.');
    }
    return data as T;
  }, []);

  const refreshBootstrap = useCallback(async () => {
    const snapshot = await apiFetch<{
      users: PublicStoreUser[];
      stages: ApprovalStage[];
      proposals: Proposal[];
      versions: ProposalVersion[];
      approvals: ApprovalRecord[];
      notifications: NotificationRecord[];
      fundReleases: FundReleaseRecord[];
    }>('/api/bootstrap');

    setDb({
      users: snapshot.users.map((u) => ({ ...u, password: '' })),
      stages: snapshot.stages,
      proposals: snapshot.proposals,
      versions: snapshot.versions,
      approvals: snapshot.approvals,
      notifications: snapshot.notifications,
      fundReleases: snapshot.fundReleases,
    });
  }, [apiFetch]);

  const currentUser = useMemo(() => {
    if (postgresMode) {
      return authenticatedUser;
    }
    return db.users.find((u) => u.user_id === currentUserId) ?? null;
  }, [postgresMode, authenticatedUser, db.users, currentUserId]);

  const currentUserStage = useMemo(() => {
    if (
      !currentUser ||
      currentUser.role === 'student' ||
      currentUser.role === 'teacher' ||
      currentUser.role === 'admin'
    ) {
      return null;
    }
    return db.stages.find((s) => s.role === currentUser.role) ?? null;
  }, [currentUser, db.stages]);

  const login = useCallback(
    async (credentials: {
      portalType: 'student' | 'teacher' | 'admin';
      studentName?: string;
      idNumber?: string;
      teacherName?: string;
      department?: string;
      email?: string;
      password?: string;
      adminRole?: Exclude<UserRole, 'student' | 'teacher'>;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (postgresMode) {
        try {
          const { user, token } = await apiFetch<{ user: PublicStoreUser; token: string }>(
            '/api/auth/login',
            {
              method: 'POST',
              body: JSON.stringify(credentials),
            }
          );
          authTokenRef.current = token;
          setAuthenticatedUser(user);
          setCurrentUserId(user.user_id);
          await refreshBootstrap();
          pushToast({
            title: `Signed in as ${user.name}`,
            description: user.id_number ? `ID: ${user.id_number} · ${user.department}` : user.department,
            variant: 'info',
          });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Unable to sign in.' };
        }
      }

      // Preview-only fallback when PostgreSQL is not yet configured on the server
      if (credentials.portalType === 'student') {
        const rawName = (credentials.studentName ?? '').trim();
        const cleanName = rawName.toLowerCase();
        const cleanId = (credentials.idNumber ?? '').trim();

        if (!cleanName || !cleanId) {
          return { ok: false, error: 'Please enter both your unique name and student ID number.' };
        }

        const matchedStudent = db.users.find(
          (u) =>
            u.role === 'student' &&
            u.name.toLowerCase() === cleanName &&
            (u.id_number ?? '') === cleanId
        );

        if (matchedStudent) {
          setCurrentUserId(matchedStudent.user_id);
          pushToast({
            title: `Signed in as ${matchedStudent.name}`,
            description: `ID: ${matchedStudent.id_number} · ${matchedStudent.department}`,
            variant: 'info',
          });
          return { ok: true };
        }

        const nameConflict = db.users.find(
          (u) => u.role === 'student' && u.name.toLowerCase() === cleanName
        );
        if (nameConflict) {
          return {
            ok: false,
            error: 'This student name is already registered with a different ID number.',
          };
        }

        const idConflict = db.users.find(
          (u) => u.role === 'student' && (u.id_number ?? '') === cleanId
        );
        if (idConflict) {
          return {
            ok: false,
            error: 'This ID number is already registered under a different student name.',
          };
        }

        const nextIdx = db.users.length + 1;
        const newStudent: User = {
          user_id: `USR-${String(nextIdx).padStart(2, '0')}`,
          name: rawName,
          id_number: cleanId,
          email: `${cleanId}@student.baust.edu.bd`,
          password: '',
          role: 'student',
          department: credentials.department?.trim() || 'Computer Science & Engineering',
        };

        setDb((prev) => ({
          ...prev,
          users: [...prev.users, newStudent],
        }));
        setCurrentUserId(newStudent.user_id);
        pushToast({
          title: `Welcome, ${newStudent.name}`,
          description: `Registered & signed in with ID: ${newStudent.id_number}`,
          variant: 'success',
        });
        return { ok: true };
      }

      if (credentials.portalType === 'teacher') {
        const rawEmail = (credentials.email ?? '').trim();
        const normalizedEmail = rawEmail.toLowerCase();
        const rawName = (credentials.teacherName ?? '').trim();
        const pw = credentials.password ?? '';

        if (!normalizedEmail || !pw) {
          return { ok: false, error: 'Please enter your university email and password.' };
        }

        const matched = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
        if (matched) {
          if (matched.role === 'student') {
            return {
              ok: false,
              error: 'This account belongs to a Student. Switch to the Student tab.',
            };
          }
          if (matched.password !== pw) {
            return { ok: false, error: 'Invalid password for this teacher account.' };
          }
          setCurrentUserId(matched.user_id);
          pushToast({
            title: `Signed in as ${matched.name}`,
            description: matched.department,
            variant: 'info',
          });
          return { ok: true };
        }

        if (!rawName) {
          return { ok: false, error: 'Please enter your name to sign in as a new teacher.' };
        }

        const nextIdx = db.users.length + 1;
        const newTeacher: User = {
          user_id: `USR-${String(nextIdx).padStart(2, '0')}`,
          name: rawName,
          email: rawEmail,
          password: pw,
          role: 'teacher',
          department: credentials.department?.trim() || 'Computer Science & Engineering',
        };

        setDb((prev) => ({
          ...prev,
          users: [...prev.users, newTeacher],
        }));
        setCurrentUserId(newTeacher.user_id);
        pushToast({
          title: `Signed in as ${newTeacher.name}`,
          description: `Teacher · ${newTeacher.department}`,
          variant: 'success',
        });
        return { ok: true };
      }

      const rawIdentifier = (credentials.email ?? '').trim();
      const normalizedIdentifier = rawIdentifier.toLowerCase();
      const pw = credentials.password ?? '';
      const targetRole = credentials.adminRole ?? 'admin';

      if (!normalizedIdentifier || !pw) {
        return { ok: false, error: 'Please enter admin email/name and password.' };
      }

      const matched = db.users.find(
        (u) =>
          u.role === targetRole &&
          (u.email.toLowerCase() === normalizedIdentifier ||
            u.name.toLowerCase() === normalizedIdentifier)
      );

      if (matched) {
        if (matched.role === 'student') {
          return {
            ok: false,
            error: 'Student accounts cannot access the Admin portal.',
          };
        }
        if (matched.password !== pw) {
          return { ok: false, error: 'Invalid admin password.' };
        }
        setCurrentUserId(matched.user_id);
        pushToast({
          title: `Signed in as ${matched.name}`,
          description: matched.department,
          variant: 'info',
        });
        return { ok: true };
      }

      const stageMeta = db.stages.find((s) => s.role === targetRole);
      const nextIdx = db.users.length + 1;
      const adminEmail = normalizedIdentifier.includes('@')
        ? rawIdentifier
        : `${normalizedIdentifier.replace(/\s+/g, '.')}@baust.edu.bd`;
      const adminName = normalizedIdentifier.includes('@')
        ? rawIdentifier.split('@')[0]
        : rawIdentifier;

      const newAdminId = `USR-${String(nextIdx).padStart(2, '0')}`;
      const newAdmin: User = {
        user_id: newAdminId,
        name: adminName,
        email: adminEmail,
        password: pw,
        role: targetRole,
        department: stageMeta ? `${stageMeta.stage_name} Office` : 'Central Administration',
      };

      const awaitingForNewAdmin = stageMeta
        ? db.proposals.filter(
            (p) => p.status === 'Pending' && p.current_stage === stageMeta.stage_id
          )
        : db.proposals.filter((p) => p.status === 'Pending');

      const backfillNotifications: NotificationRecord[] = awaitingForNewAdmin.map((p) => ({
        notification_id: `NOTIF-${Date.now()}-${newAdminId}-${p.proposal_id}`,
        user_id: newAdminId,
        proposal_id: p.proposal_id,
        message: `Proposal ${p.proposal_id} ("${p.title}") is currently awaiting ${stageMeta?.stage_name ?? 'Admin'} review.`,
        is_read: false,
        created_at: p.updated_at,
      }));

      setDb((prev) => ({
        ...prev,
        users: [...prev.users, newAdmin],
        notifications: [...backfillNotifications, ...prev.notifications],
      }));
      setCurrentUserId(newAdmin.user_id);
      pushToast({
        title: `Signed in as ${newAdmin.name}`,
        description: newAdmin.department,
        variant: awaitingForNewAdmin.length > 0 ? 'warning' : 'success',
      });
      return { ok: true };
    },
    [apiFetch, db.proposals, db.stages, db.users, postgresMode, pushToast, refreshBootstrap]
  );

  const logout = useCallback(async () => {
    authTokenRef.current = null;
    setAuthenticatedUser(null);
    setCurrentUserId(null);
    pushToast({
      title: 'Signed out',
      description: 'Session ended cleanly.',
      variant: 'info',
    });
  }, [pushToast]);

  const switchUser = useCallback(
    async (userId: string) => {
      if (postgresMode) {
        try {
          const { user, token } = await apiFetch<{ user: PublicStoreUser; token: string }>(
            '/api/auth/switch-role',
            {
              method: 'POST',
              body: JSON.stringify({ userId }),
            }
          );
          authTokenRef.current = token;
          setAuthenticatedUser(user);
          setCurrentUserId(user.user_id);
          await refreshBootstrap();
          pushToast({
            title: `Switched role`,
            description: user.department,
            variant: 'info',
          });
        } catch (err) {
          pushToast({
            title: 'Role switch unavailable',
            description: err instanceof Error ? err.message : 'Not permitted.',
            variant: 'error',
          });
        }
        return;
      }

      const target = db.users.find((u) => u.user_id === userId);
      if (!target) return;
      const targetStage = db.stages.find((s) => s.role === target.role);
      const pendingCount = targetStage
        ? db.proposals.filter(
            (p) => p.status === 'Pending' && p.current_stage === targetStage.stage_id
          ).length
        : target.role === 'admin'
          ? db.proposals.filter((p) => p.status === 'Pending').length
          : 0;

      setCurrentUserId(target.user_id);
      pushToast({
        title: `Switched to ${target.name}`,
        description:
          pendingCount > 0
            ? `${pendingCount} proposal${pendingCount > 1 ? 's' : ''} awaiting review.`
            : `${target.department}`,
        variant: pendingCount > 0 ? 'warning' : 'info',
      });
    },
    [apiFetch, db.proposals, db.stages, db.users, postgresMode, pushToast, refreshBootstrap]
  );

  const resetDemoData = useCallback(() => {
    if (postgresMode) return;
    setDb(createSeedData());
    pushToast({
      title: 'Demo data restored',
      description: 'All proposals, versions, approvals, and notifications reset to initial state.',
      variant: 'info',
    });
  }, [postgresMode, pushToast]);

  const createProposal = useCallback(
    async (input: ProposalFormInput, submitImmediately: boolean): Promise<Proposal> => {
      if (!currentUser) {
        throw new Error('Must be signed in to create a proposal.');
      }

      if (postgresMode) {
        const { proposal } = await apiFetch<{ proposal: Proposal }>('/api/proposals', {
          method: 'POST',
          body: JSON.stringify({ ...input, submitImmediately }),
        });
        await refreshBootstrap();
        pushToast({
          title: submitImmediately
            ? `Submitted ${proposal.proposal_id}`
            : `Saved Draft ${proposal.proposal_id}`,
          description: submitImmediately
            ? 'Proposal routed into the approval workflow.'
            : 'You can edit and submit this draft anytime.',
          variant: 'success',
        });
        return proposal;
      }

      const now = new Date().toISOString();
      const nextNum = 1001 + db.proposals.length;
      const proposalId = `PROP-${nextNum}`;
      const versionId = `VER-${nextNum}-1`;

      const requiredStages =
        input.required_stages && input.required_stages.length > 0
          ? [...new Set(input.required_stages)].sort((a, b) => a - b)
          : db.stages.map((s) => s.stage_id);

      const firstStageId = requiredStages[0];
      const firstStage = db.stages.find((s) => s.stage_id === firstStageId);

      const newProposal: Proposal = {
        proposal_id: proposalId,
        student_id: currentUser.user_id,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        department: input.department.trim(),
        requested_amount: Number(input.requested_amount),
        current_stage: submitImmediately ? firstStageId : null,
        required_stages: requiredStages,
        status: submitImmediately ? 'Pending' : 'Draft',
        created_at: now,
        updated_at: now,
      };

      const newVersion: ProposalVersion = {
        version_id: versionId,
        proposal_id: proposalId,
        version_no: 1,
        file_name: input.file_name.trim() || `proposal_${nextNum}_v1.pdf`,
        amount: Number(input.requested_amount),
        description: input.description.trim(),
        items: input.items.map((item, idx) => ({
          ...item,
          item_id: item.item_id || `ITM-${Date.now()}-${idx}`,
        })),
        submitted_at: now,
      };

      const newNotifications: NotificationRecord[] = [];
      if (submitImmediately && firstStage) {
        const recipients = db.users.filter(
          (u) => u.role === firstStage.role || u.role === 'admin'
        );
        recipients.forEach((recipient) => {
          newNotifications.push({
            notification_id: `NOTIF-${Date.now()}-${recipient.user_id}-${Math.random().toString(36).slice(2, 5)}`,
            user_id: recipient.user_id,
            proposal_id: proposalId,
            message: `New proposal ${proposalId} ("${newProposal.title}") submitted by ${currentUser.name} for ${firstStage.stage_name} review.`,
            is_read: false,
            created_at: now,
          });
        });
      }

      setDb((prev) => ({
        ...prev,
        proposals: [newProposal, ...prev.proposals],
        versions: [...prev.versions, newVersion],
        notifications: [...newNotifications, ...prev.notifications],
      }));

      pushToast({
        title: submitImmediately ? `Submitted ${proposalId}` : `Saved Draft ${proposalId}`,
        description: submitImmediately
          ? `Sent to ${firstStage?.stage_name ?? 'first approver'} for review.`
          : 'You can edit and submit this draft anytime.',
        variant: 'success',
      });

      return newProposal;
    },
    [apiFetch, currentUser, db.proposals.length, db.stages, db.users, postgresMode, pushToast, refreshBootstrap]
  );

  const updateDraftProposal = useCallback(
    async (proposalId: string, input: ProposalFormInput): Promise<Proposal> => {
      if (postgresMode) {
        const { proposal } = await apiFetch<{ proposal: Proposal }>(
          `/api/proposals/${encodeURIComponent(proposalId)}`,
          {
            method: 'PUT',
            body: JSON.stringify(input),
          }
        );
        await refreshBootstrap();
        pushToast({
          title: `Updated Draft ${proposalId}`,
          variant: 'success',
        });
        return proposal;
      }

      const now = new Date().toISOString();
      let updatedTarget: Proposal | null = null;
      setDb((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) => {
          if (p.proposal_id !== proposalId) return p;
          updatedTarget = {
            ...p,
            title: input.title.trim(),
            description: input.description.trim(),
            category: input.category,
            department: input.department.trim(),
            requested_amount: Number(input.requested_amount),
            required_stages: input.required_stages ?? p.required_stages,
            updated_at: now,
          };
          return updatedTarget;
        }),
      }));
      if (!updatedTarget) throw new Error('Proposal not found.');
      return updatedTarget;
    },
    [apiFetch, postgresMode, pushToast, refreshBootstrap]
  );

  const deleteDraftProposal = useCallback(
    async (proposalId: string): Promise<{ ok: boolean; error?: string }> => {
      if (postgresMode) {
        try {
          await apiFetch(`/api/proposals/${encodeURIComponent(proposalId)}`, {
            method: 'DELETE',
          });
          await refreshBootstrap();
          pushToast({ title: `Deleted Draft ${proposalId}`, variant: 'info' });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Delete failed.' };
        }
      }

      setDb((prev) => ({
        ...prev,
        proposals: prev.proposals.filter((p) => p.proposal_id !== proposalId),
        versions: prev.versions.filter((v) => v.proposal_id !== proposalId),
        approvals: prev.approvals.filter((a) => a.proposal_id !== proposalId),
        notifications: prev.notifications.filter((n) => n.proposal_id !== proposalId),
      }));
      pushToast({ title: `Deleted Draft ${proposalId}`, variant: 'info' });
      return { ok: true };
    },
    [apiFetch, postgresMode, pushToast, refreshBootstrap]
  );

  const submitDraft = useCallback(
    async (proposalId: string) => {
      if (!currentUser) return;
      if (postgresMode) {
        await apiFetch(`/api/proposals/${encodeURIComponent(proposalId)}/submit`, {
          method: 'POST',
        });
        await refreshBootstrap();
        pushToast({
          title: `Submitted ${proposalId}`,
          description: 'Proposal routed to first approver.',
          variant: 'success',
        });
        return;
      }

      const now = new Date().toISOString();
      const target = db.proposals.find((p) => p.proposal_id === proposalId);
      if (!target || target.status !== 'Draft') return;

      const firstStageId = target.required_stages[0] ?? 1;
      const firstStage = db.stages.find((s) => s.stage_id === firstStageId);
      const createdNotifs: NotificationRecord[] = [];
      if (firstStage) {
        db.users
          .filter((u) => u.role === firstStage.role || u.role === 'admin')
          .forEach((recipient) => {
            createdNotifs.push({
              notification_id: `NOTIF-${Date.now()}-${recipient.user_id}-${Math.random().toString(36).slice(2, 5)}`,
              user_id: recipient.user_id,
              proposal_id: proposalId,
              message: `Proposal ${proposalId} ("${target.title}") submitted by ${currentUser.name} for ${firstStage.stage_name} review.`,
              is_read: false,
              created_at: now,
            });
          });
      }

      setDb((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) =>
          p.proposal_id === proposalId
            ? { ...p, status: 'Pending', current_stage: firstStageId, updated_at: now }
            : p
        ),
        notifications: [...createdNotifs, ...prev.notifications],
      }));

      pushToast({
        title: `Submitted ${proposalId}`,
        description: `Proposal routed to ${firstStage?.stage_name ?? 'Approver'}.`,
        variant: 'success',
      });
    },
    [apiFetch, currentUser, db.proposals, db.stages, db.users, postgresMode, pushToast, refreshBootstrap]
  );

  const resubmitProposal = useCallback(
    async (proposalId: string, input: ProposalFormInput) => {
      if (!currentUser) return;
      if (postgresMode) {
        await apiFetch(`/api/proposals/${encodeURIComponent(proposalId)}/resubmit`, {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        pushToast({
          title: `Resubmitted ${proposalId}`,
          description: 'Routed directly back to the requesting approval stage.',
          variant: 'success',
        });
        return;
      }

      const proposal = db.proposals.find((p) => p.proposal_id === proposalId);
      if (!proposal || proposal.status !== 'Revision Requested' || !proposal.current_stage) {
        return;
      }

      const now = new Date().toISOString();
      const existingVersions = db.versions.filter((v) => v.proposal_id === proposalId);
      const nextVersionNo =
        existingVersions.reduce((max, v) => Math.max(max, v.version_no), 0) + 1;

      const newVersion: ProposalVersion = {
        version_id: `VER-${proposalId.replace('PROP-', '')}-${nextVersionNo}`,
        proposal_id: proposalId,
        version_no: nextVersionNo,
        file_name: input.file_name.trim() || `proposal_v${nextVersionNo}.pdf`,
        amount: Number(input.requested_amount),
        description: input.description.trim(),
        items: input.items.map((item, idx) => ({
          ...item,
          item_id: item.item_id || `ITM-${Date.now()}-${idx}`,
        })),
        submitted_at: now,
      };

      const targetStage = db.stages.find((s) => s.stage_id === proposal.current_stage);
      const createdNotifs: NotificationRecord[] = [];
      if (targetStage) {
        db.users
          .filter((u) => u.role === targetStage.role || u.role === 'admin')
          .forEach((recipient) => {
            createdNotifs.push({
              notification_id: `NOTIF-${Date.now()}-${recipient.user_id}-${Math.random().toString(36).slice(2, 5)}`,
              user_id: recipient.user_id,
              proposal_id: proposalId,
              message: `${currentUser.name} resubmitted ${proposalId} (v${nextVersionNo}) directly to ${targetStage.stage_name} after revision.`,
              is_read: false,
              created_at: now,
            });
          });
      }

      setDb((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) =>
          p.proposal_id === proposalId
            ? {
                ...p,
                title: input.title.trim(),
                description: input.description.trim(),
                category: input.category,
                department: input.department.trim(),
                requested_amount: Number(input.requested_amount),
                required_stages:
                  input.required_stages && input.required_stages.length > 0
                    ? Array.from(
                        new Set([...input.required_stages, proposal.current_stage!])
                      ).sort((a, b) => a - b)
                    : p.required_stages,
                status: 'Pending',
                updated_at: now,
              }
            : p
        ),
        versions: [...prev.versions, newVersion],
        notifications: [...createdNotifs, ...prev.notifications],
      }));

      pushToast({
        title: `Resubmitted ${proposalId} (v${nextVersionNo})`,
        description: `Routed directly back to ${targetStage?.stage_name ?? 'the requesting stage'}.`,
        variant: 'success',
      });
    },
    [apiFetch, currentUser, db.proposals, db.stages, db.users, db.versions, postgresMode, pushToast, refreshBootstrap]
  );

  const actOnProposal = useCallback(
    async (
      proposalId: string,
      action: ApprovalAction,
      comment: string,
      allocatedAmount?: number
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || !currentUserStage) {
        return { ok: false, error: 'Only an authorized approver can perform this action.' };
      }

      if (postgresMode) {
        try {
          await apiFetch(`/api/proposals/${encodeURIComponent(proposalId)}/action`, {
            method: 'POST',
            body: JSON.stringify({ action, comment, allocatedAmount }),
          });
          await refreshBootstrap();
          pushToast({
            title:
              action === 'approve'
                ? `Approved ${proposalId}`
                : action === 'revision'
                  ? `Sent ${proposalId} for Revision`
                  : `Rejected ${proposalId}`,
            variant: action === 'approve' ? 'success' : action === 'revision' ? 'warning' : 'error',
          });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Action failed.' };
        }
      }

      const proposal = db.proposals.find((p) => p.proposal_id === proposalId);
      if (!proposal) return { ok: false, error: 'Proposal not found.' };

      if (proposal.status !== 'Pending' || proposal.current_stage !== currentUserStage.stage_id) {
        return { ok: false, error: 'This proposal is not currently awaiting your stage.' };
      }

      const trimmedComment = comment.trim();
      if ((action === 'revision' || action === 'reject') && !trimmedComment) {
        return {
          ok: false,
          error:
            action === 'revision'
              ? 'A revision comment is mandatory before returning to the student.'
              : 'A rejection reason is mandatory.',
        };
      }

      const proposalVersions = db.versions
        .filter((v) => v.proposal_id === proposalId)
        .sort((a, b) => b.version_no - a.version_no);
      const latestVersion = proposalVersions[0];
      if (!latestVersion) {
        return { ok: false, error: 'Missing proposal version record.' };
      }

      const now = new Date().toISOString();
      const approvalRecord: ApprovalRecord = {
        approval_id: `APR-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        proposal_id: proposalId,
        version_id: latestVersion.version_id,
        stage_id: currentUserStage.stage_id,
        approver_id: currentUser.user_id,
        action,
        comment:
          trimmedComment ||
          (action === 'approve'
            ? `Approved at ${currentUserStage.stage_name} stage.`
            : ''),
        action_at: now,
        allocated_amount:
          action === 'approve' && currentUserStage.role === 'treasurer'
            ? allocatedAmount ?? proposal.requested_amount
            : undefined,
      };

      const createdNotifications: NotificationRecord[] = [];
      let newFundRelease: FundReleaseRecord | null = null;
      let updatedProposal: Proposal = { ...proposal, updated_at: now };

      if (action === 'approve') {
        const nextStageId = proposal.required_stages.find(
          (id) => id > currentUserStage.stage_id
        );
        const nextStage = nextStageId
          ? db.stages.find((s) => s.stage_id === nextStageId)
          : undefined;

        if (nextStage) {
          updatedProposal = {
            ...updatedProposal,
            current_stage: nextStage.stage_id,
            status: 'Pending',
            allocated_amount:
              currentUserStage.role === 'treasurer'
                ? allocatedAmount ?? proposal.requested_amount
                : proposal.allocated_amount,
          };

          createdNotifications.push({
            notification_id: `NOTIF-${Date.now()}-stu`,
            user_id: proposal.student_id,
            proposal_id: proposalId,
            message: `Your proposal ${proposalId} moved to ${nextStage.stage_name} after ${currentUserStage.stage_name} approval.`,
            is_read: false,
            created_at: now,
          });

          db.users
            .filter((u) => u.role === nextStage.role || u.role === 'admin')
            .forEach((recipient) => {
              createdNotifications.push({
                notification_id: `NOTIF-${Date.now()}-${recipient.user_id}-apr`,
                user_id: recipient.user_id,
                proposal_id: proposalId,
                message: `${proposalId} ("${proposal.title}") moved to ${nextStage.stage_name} and is awaiting review.`,
                is_read: false,
                created_at: now,
              });
            });

          pushToast({
            title: `Approved at ${currentUserStage.stage_name}`,
            description: `${proposalId} forwarded to ${nextStage.stage_name}.`,
            variant: 'success',
          });
        } else {
          const finalAmount =
            allocatedAmount ?? proposal.allocated_amount ?? proposal.requested_amount;

          updatedProposal = {
            ...updatedProposal,
            status: 'Approved',
            allocated_amount: finalAmount,
          };

          newFundRelease = {
            release_id: `REL-${proposalId.replace('PROP-', '')}`,
            proposal_id: proposalId,
            released_amount: finalAmount,
            released_by: currentUser.user_id,
            released_at: now,
          };

          createdNotifications.push({
            notification_id: `NOTIF-${Date.now()}-rel`,
            user_id: proposal.student_id,
            proposal_id: proposalId,
            message: `Final approval granted by ${currentUserStage.stage_name}! ${formatBDT(finalAmount)} fund released for ${proposalId}.`,
            is_read: false,
            created_at: now,
          });

          db.users
            .filter((u) => u.role === 'admin')
            .forEach((adminUser) => {
              createdNotifications.push({
                notification_id: `NOTIF-${Date.now()}-${adminUser.user_id}-rel`,
                user_id: adminUser.user_id,
                proposal_id: proposalId,
                message: `${proposalId} ("${proposal.title}") received final approval and ${formatBDT(finalAmount)} fund release.`,
                is_read: false,
                created_at: now,
              });
            });

          pushToast({
            title: `Final Approval & Fund Released`,
            description: `${formatBDT(finalAmount)} released for ${proposalId}.`,
            variant: 'success',
          });
        }
      } else if (action === 'revision') {
        updatedProposal = {
          ...updatedProposal,
          status: 'Revision Requested',
        };

        createdNotifications.push({
          notification_id: `NOTIF-${Date.now()}-rev`,
          user_id: proposal.student_id,
          proposal_id: proposalId,
          message: `${currentUserStage.stage_name} requested a revision on ${proposalId}: "${trimmedComment}"`,
          is_read: false,
          created_at: now,
        });

        pushToast({
          title: `Sent ${proposalId} for Revision`,
          description: `Student notified. Resubmission will return directly to ${currentUserStage.stage_name}.`,
          variant: 'warning',
        });
      } else {
        updatedProposal = {
          ...updatedProposal,
          status: 'Rejected',
        };

        createdNotifications.push({
          notification_id: `NOTIF-${Date.now()}-rej`,
          user_id: proposal.student_id,
          proposal_id: proposalId,
          message: `${proposalId} was rejected at ${currentUserStage.stage_name} stage: "${trimmedComment}"`,
          is_read: false,
          created_at: now,
        });

        pushToast({
          title: `Rejected ${proposalId}`,
          description: 'Student has been notified with the rejection reason.',
          variant: 'error',
        });
      }

      setDb((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) =>
          p.proposal_id === proposalId ? updatedProposal : p
        ),
        approvals: [...prev.approvals, approvalRecord],
        notifications: [...createdNotifications, ...prev.notifications],
        fundReleases: newFundRelease
          ? [...prev.fundReleases, newFundRelease]
          : prev.fundReleases,
      }));

      return { ok: true };
    },
    [apiFetch, currentUser, currentUserStage, db.proposals, db.stages, db.users, db.versions, postgresMode, pushToast, refreshBootstrap]
  );

  const toggleIgnoreStage = useCallback(
    async (proposalId: string, stageId: number): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser) return { ok: false, error: 'Must be signed in.' };

      if (postgresMode) {
        try {
          await apiFetch(`/api/proposals/${encodeURIComponent(proposalId)}/toggle-stage`, {
            method: 'POST',
            body: JSON.stringify({ stageId }),
          });
          await refreshBootstrap();
          pushToast({ title: 'Updated required approval stages', variant: 'info' });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Update failed.' };
        }
      }

      const proposal = db.proposals.find((p) => p.proposal_id === proposalId);
      if (!proposal) return { ok: false, error: 'Proposal not found.' };

      if (proposal.status === 'Approved' || proposal.status === 'Rejected') {
        return { ok: false, error: 'Cannot modify stages on a finalized proposal.' };
      }

      const stageObj = db.stages.find((s) => s.stage_id === stageId);
      if (!stageObj) return { ok: false, error: 'Invalid stage.' };

      const alreadyCompleted =
        proposal.status !== 'Draft' &&
        proposal.current_stage !== null &&
        stageId < proposal.current_stage &&
        proposal.required_stages.includes(stageId);

      if (alreadyCompleted) {
        return { ok: false, error: `${stageObj.stage_name} has already approved this proposal.` };
      }

      if (proposal.status === 'Revision Requested' && proposal.current_stage === stageId) {
        return {
          ok: false,
          error: `Cannot ignore ${stageObj.stage_name} while a revision requested by them is open.`,
        };
      }

      const isCurrentlyRequired = proposal.required_stages.includes(stageId);
      const now = new Date().toISOString();

      if (isCurrentlyRequired) {
        const nextRequired = proposal.required_stages.filter((id) => id !== stageId);
        if (nextRequired.length === 0) {
          return {
            ok: false,
            error: 'At least one approval stage must remain active.',
          };
        }

        let updatedProposal: Proposal = {
          ...proposal,
          required_stages: nextRequired,
          updated_at: now,
        };
        const newNotifications: NotificationRecord[] = [];
        let newFundRelease: FundReleaseRecord | null = null;

        if (proposal.status === 'Pending' && proposal.current_stage === stageId) {
          const nextActiveId = nextRequired.find((id) => id > stageId);
          if (nextActiveId) {
            const nextStage = db.stages.find((s) => s.stage_id === nextActiveId);
            updatedProposal = {
              ...updatedProposal,
              current_stage: nextActiveId,
            };

            if (nextStage) {
              db.users
                .filter((u) => u.role === nextStage.role || u.role === 'admin')
                .forEach((recipient) => {
                  newNotifications.push({
                    notification_id: `NOTIF-${Date.now()}-${recipient.user_id}-skip`,
                    user_id: recipient.user_id,
                    proposal_id: proposalId,
                    message: `${stageObj.stage_name} approval was skipped for ${proposalId}. Routed directly to ${nextStage.stage_name}.`,
                    is_read: false,
                    created_at: now,
                  });
                });
              newNotifications.push({
                notification_id: `NOTIF-${Date.now()}-skip-stu`,
                user_id: proposal.student_id,
                proposal_id: proposalId,
                message: `${stageObj.stage_name} stage was ignored for ${proposalId}; moved to ${nextStage.stage_name}.`,
                is_read: false,
                created_at: now,
              });
            }

            pushToast({
              title: `Ignored ${stageObj.stage_name}`,
              description: `${proposalId} routed directly to ${nextStage?.stage_name ?? 'next stage'}.`,
              variant: 'info',
            });
          } else {
            const finalAmount = proposal.allocated_amount ?? proposal.requested_amount;
            updatedProposal = {
              ...updatedProposal,
              status: 'Approved',
              allocated_amount: finalAmount,
            };
            newFundRelease = {
              release_id: `REL-${proposalId.replace('PROP-', '')}`,
              proposal_id: proposalId,
              released_amount: finalAmount,
              released_by: currentUser.user_id,
              released_at: now,
            };
            newNotifications.push({
              notification_id: `NOTIF-${Date.now()}-skip-rel`,
              user_id: proposal.student_id,
              proposal_id: proposalId,
              message: `${stageObj.stage_name} stage skipped; ${proposalId} is Approved and ${formatBDT(finalAmount)} released.`,
              is_read: false,
              created_at: now,
            });
            pushToast({
              title: `Ignored ${stageObj.stage_name} & Released Fund`,
              description: `${proposalId} finalized with ${formatBDT(finalAmount)}.`,
              variant: 'success',
            });
          }
        } else {
          pushToast({
            title: `Ignored ${stageObj.stage_name}`,
            description: `${stageObj.stage_name} approval will be skipped for ${proposalId}.`,
            variant: 'info',
          });
        }

        setDb((prev) => ({
          ...prev,
          proposals: prev.proposals.map((p) =>
            p.proposal_id === proposalId ? updatedProposal : p
          ),
          notifications: [...newNotifications, ...prev.notifications],
          fundReleases: newFundRelease
            ? [...prev.fundReleases, newFundRelease]
            : prev.fundReleases,
        }));
      } else {
        const nextRequired = [...proposal.required_stages, stageId].sort((a, b) => a - b);
        setDb((prev) => ({
          ...prev,
          proposals: prev.proposals.map((p) =>
            p.proposal_id === proposalId
              ? { ...p, required_stages: nextRequired, updated_at: now }
              : p
          ),
        }));
        pushToast({
          title: `Restored ${stageObj.stage_name}`,
          description: `${stageObj.stage_name} approval is now required for ${proposalId}.`,
          variant: 'info',
        });
      }

      return { ok: true };
    },
    [apiFetch, currentUser, db.proposals, db.stages, db.users, postgresMode, pushToast, refreshBootstrap]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (postgresMode) {
        await apiFetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
          method: 'PATCH',
        });
      }
      setDb((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.notification_id === notificationId ? { ...n, is_read: true } : n
        ),
      }));
    },
    [apiFetch, postgresMode]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUserId) return;
    if (postgresMode) {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    }
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.user_id === currentUserId ? { ...n, is_read: true } : n
      ),
    }));
  }, [apiFetch, currentUserId, postgresMode]);

  const value: UniFundContextValue = {
    users: db.users,
    stages: db.stages,
    proposals: db.proposals,
    versions: db.versions,
    approvals: db.approvals,
    notifications: db.notifications,
    fundReleases: db.fundReleases,
    currentUser,
    currentUserStage,
    demoRoleSwitchAllowed,
    toasts,
    login,
    logout,
    switchUser,
    resetDemoData,
    createProposal,
    updateDraftProposal,
    deleteDraftProposal,
    submitDraft,
    resubmitProposal,
    actOnProposal,
    toggleIgnoreStage,
    markNotificationRead,
    markAllNotificationsRead,
    pushToast,
    dismissToast,
  };

  return <UniFundContext.Provider value={value}>{children}</UniFundContext.Provider>;
}

export function useUniFundStore(): UniFundContextValue {
  const ctx = useContext(UniFundContext);
  if (!ctx) {
    throw new Error('useUniFundStore must be used within a UniFundProvider');
  }
  return ctx;
}
