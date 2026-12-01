import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { INITIAL_STAGES } from '../data/seedData.ts';
import { hashPassword, verifyPassword } from '../lib/security.ts';
import type {
  ApprovalAction,
  ApprovalRecord,
  ApprovalStage,
  BudgetItem,
  FundReleaseRecord,
  NotificationRecord,
  Proposal,
  ProposalCategory,
  ProposalStatus,
  ProposalVersion,
  User,
  UserRole,
} from '../types/dbms.ts';
import { formatBDT } from '../utils/format.ts';
import { db } from './index.ts';
import {
  approvals,
  approvalStages,
  fundReleases,
  notifications,
  proposalBudgetItems,
  proposals,
  proposalVersions,
  users,
} from './schema.ts';
import { ensureDatabaseSeeded } from './seed.ts';

export type PublicUser = Omit<User, 'password'>;

export interface ProposalInputPayload {
  title: string;
  department: string;
  description: string;
  requested_amount: number;
  category: ProposalCategory;
  file_name: string;
  items: BudgetItem[];
  required_stages?: number[];
}

export class DomainError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function toPublicUser(row: typeof users.$inferSelect): PublicUser {
  return {
    user_id: row.userId,
    name: row.name,
    email: row.email,
    role: row.role as UserRole,
    department: row.department,
    id_number: row.idNumber ?? undefined,
  };
}

function toProposal(row: typeof proposals.$inferSelect): Proposal {
  return {
    proposal_id: row.proposalId,
    student_id: row.studentId,
    title: row.title,
    description: row.description,
    category: row.category as ProposalCategory,
    department: row.department,
    requested_amount: row.requestedAmount,
    current_stage: row.currentStage,
    required_stages: row.requiredStages,
    status: row.status as ProposalStatus,
    allocated_amount: row.allocatedAmount ?? undefined,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function toApproval(row: typeof approvals.$inferSelect): ApprovalRecord {
  return {
    approval_id: row.approvalId,
    proposal_id: row.proposalId,
    version_id: row.versionId,
    stage_id: row.stageId,
    approver_id: row.approverId,
    action: row.action as ApprovalAction,
    comment: row.comment,
    action_at: row.actionAt.toISOString(),
    allocated_amount: row.allocatedAmount ?? undefined,
  };
}

function toNotification(row: typeof notifications.$inferSelect): NotificationRecord {
  return {
    notification_id: row.notificationId,
    user_id: row.userId,
    proposal_id: row.proposalId,
    message: row.message,
    is_read: row.isRead,
    created_at: row.createdAt.toISOString(),
  };
}

function toFundRelease(row: typeof fundReleases.$inferSelect): FundReleaseRecord {
  return {
    release_id: row.releaseId,
    proposal_id: row.proposalId,
    released_amount: row.releasedAmount,
    released_by: row.releasedBy,
    released_at: row.releasedAt.toISOString(),
  };
}

async function nextSequenceId(prefix: string): Promise<string> {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
  return `${prefix}-${suffix}`;
}

export async function testDatabaseConnectivity(): Promise<{
  connected: boolean;
  tablesCount: number;
}> {
  try {
    await db.execute(sql`SELECT 1`);
    const result = await db.execute(
      sql`SELECT COUNT(*)::int AS table_count FROM information_schema.tables WHERE table_schema = 'public'`
    );
    const firstRow = result.rows?.[0] as { table_count?: number } | undefined;
    return {
      connected: true,
      tablesCount: Number(firstRow?.table_count ?? 0),
    };
  } catch (error) {
    console.error('Database connectivity check failed:', error);
    throw new Error('Unable to connect to PostgreSQL database.', { cause: error });
  }
}

export async function authenticatePortalLogin(credentials: {
  portalType: 'student' | 'teacher' | 'admin';
  studentName?: string;
  idNumber?: string;
  teacherName?: string;
  department?: string;
  email?: string;
  password?: string;
  adminRole?: Exclude<UserRole, 'student' | 'teacher'>;
}): Promise<PublicUser> {
  try {
    await ensureDatabaseSeeded();

    if (credentials.portalType === 'student') {
      const rawName = (credentials.studentName ?? '').trim();
      const cleanName = rawName.toLowerCase();
      const cleanId = (credentials.idNumber ?? '').trim();

      if (!cleanName || !cleanId) {
        throw new DomainError(400, 'Please enter both your unique name and student ID number.');
      }

      const existingStudents = await db
        .select()
        .from(users)
        .where(eq(users.role, 'student'));

      const matchedStudent = existingStudents.find(
        (u) => u.name.toLowerCase() === cleanName && (u.idNumber ?? '') === cleanId
      );
      if (matchedStudent) {
        return toPublicUser(matchedStudent);
      }

      if (existingStudents.some((u) => u.name.toLowerCase() === cleanName)) {
        throw new DomainError(
          409,
          'This student name is already registered with a different ID number.'
        );
      }

      if (existingStudents.some((u) => (u.idNumber ?? '') === cleanId)) {
        throw new DomainError(
          409,
          'This ID number is already registered under a different student name.'
        );
      }

      const newUserId = await nextSequenceId('USR');
      const [created] = await db
        .insert(users)
        .values({
          userId: newUserId,
          name: rawName,
          idNumber: cleanId,
          email: `${cleanId.toLowerCase()}@student.baust.edu.bd`,
          passwordHash: '',
          role: 'student',
          department: credentials.department?.trim() || 'Computer Science & Engineering',
        })
        .returning();

      return toPublicUser(created);
    }

    if (credentials.portalType === 'teacher') {
      const rawEmail = (credentials.email ?? '').trim();
      const normalizedEmail = rawEmail.toLowerCase();
      const rawName = (credentials.teacherName ?? '').trim();
      const pw = credentials.password ?? '';

      if (!normalizedEmail || !pw) {
        throw new DomainError(400, 'Please enter your university email and password.');
      }

      const [matched] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (matched) {
        if (matched.role === 'student') {
          throw new DomainError(
            403,
            'This account belongs to a Student. Switch to the Student tab.'
          );
        }
        if (!verifyPassword(pw, matched.passwordHash)) {
          throw new DomainError(401, 'Invalid password for this teacher account.');
        }
        return toPublicUser(matched);
      }

      if (!rawName) {
        throw new DomainError(400, 'Please enter your name to sign in as a new teacher.');
      }

      const newUserId = await nextSequenceId('USR');
      const [created] = await db
        .insert(users)
        .values({
          userId: newUserId,
          name: rawName,
          email: normalizedEmail,
          passwordHash: hashPassword(pw),
          role: 'teacher',
          department: credentials.department?.trim() || 'Computer Science & Engineering',
        })
        .returning();

      return toPublicUser(created);
    }

    // Admin portal
    const rawIdentifier = (credentials.email ?? '').trim();
    const normalizedIdentifier = rawIdentifier.toLowerCase();
    const pw = credentials.password ?? '';
    const targetRole = credentials.adminRole ?? 'admin';

    if (!normalizedIdentifier || !pw) {
      throw new DomainError(400, 'Please enter admin email/name and password.');
    }

    const roleUsers = await db.select().from(users).where(eq(users.role, targetRole));
    const matched = roleUsers.find(
      (u) =>
        u.email.toLowerCase() === normalizedIdentifier ||
        u.name.toLowerCase() === normalizedIdentifier
    );

    if (matched) {
      if (!verifyPassword(pw, matched.passwordHash)) {
        throw new DomainError(401, 'Invalid admin password.');
      }
      return toPublicUser(matched);
    }

    const stageMeta = INITIAL_STAGES.find((s) => s.role === targetRole);
    const newAdminId = await nextSequenceId('USR');
    const adminEmail = normalizedIdentifier.includes('@')
      ? normalizedIdentifier
      : `${normalizedIdentifier.replace(/\s+/g, '.')}@baust.edu.bd`;
    const adminName = normalizedIdentifier.includes('@')
      ? rawIdentifier.split('@')[0]
      : rawIdentifier;

    const createdAdmin = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          userId: newAdminId,
          name: adminName,
          email: adminEmail,
          passwordHash: hashPassword(pw),
          role: targetRole,
          department: stageMeta ? `${stageMeta.stage_name} Office` : 'Central Administration',
        })
        .returning();

      const pendingRows = stageMeta
        ? await tx
            .select()
            .from(proposals)
            .where(
              and(eq(proposals.status, 'Pending'), eq(proposals.currentStage, stageMeta.stage_id))
            )
        : await tx.select().from(proposals).where(eq(proposals.status, 'Pending'));

      if (pendingRows.length > 0) {
        await tx.insert(notifications).values(
          pendingRows.map((p) => ({
            notificationId: `NOTIF-${Date.now()}-${newAdminId}-${p.proposalId}`,
            userId: newAdminId,
            proposalId: p.proposalId,
            message: `Proposal ${p.proposalId} ("${p.title}") is currently awaiting ${stageMeta?.stage_name ?? 'Admin'} review.`,
            isRead: false,
            createdAt: p.updatedAt,
          }))
        );
      }

      return inserted;
    });

    return toPublicUser(createdAdmin);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Portal login failed:', error);
    throw new Error('Unable to complete sign-in. Please try again.', { cause: error });
  }
}

export async function getUserById(userId: string): Promise<PublicUser | null> {
  try {
    const [row] = await db.select().from(users).where(eq(users.userId, userId)).limit(1);
    return row ? toPublicUser(row) : null;
  } catch (error) {
    console.error('Failed to fetch user:', error);
    throw new Error('Database query failed.', { cause: error });
  }
}

export async function getBootstrapSnapshot(authUser: PublicUser): Promise<{
  users: PublicUser[];
  stages: ApprovalStage[];
  proposals: Proposal[];
  versions: ProposalVersion[];
  approvals: ApprovalRecord[];
  notifications: NotificationRecord[];
  fundReleases: FundReleaseRecord[];
}> {
  try {
    await ensureDatabaseSeeded();

    const [allUsers, allStages] = await Promise.all([
      db.select().from(users).orderBy(asc(users.userId)),
      db.select().from(approvalStages).orderBy(asc(approvalStages.stageOrder)),
    ]);

    const isApplicantOnly = authUser.role === 'student' || authUser.role === 'teacher';
    const proposalRows = isApplicantOnly
      ? await db
          .select()
          .from(proposals)
          .where(eq(proposals.studentId, authUser.user_id))
          .orderBy(desc(proposals.updatedAt))
      : await db.select().from(proposals).orderBy(desc(proposals.updatedAt));

    const proposalIds = proposalRows.map((p) => p.proposalId);

    let versionRows: (typeof proposalVersions.$inferSelect)[] = [];
    let itemRows: (typeof proposalBudgetItems.$inferSelect)[] = [];
    let approvalRows: (typeof approvals.$inferSelect)[] = [];
    let releaseRows: (typeof fundReleases.$inferSelect)[] = [];

    if (proposalIds.length > 0) {
      [versionRows, approvalRows, releaseRows] = await Promise.all([
        db
          .select()
          .from(proposalVersions)
          .where(inArray(proposalVersions.proposalId, proposalIds))
          .orderBy(asc(proposalVersions.versionNo)),
        db
          .select()
          .from(approvals)
          .where(inArray(approvals.proposalId, proposalIds))
          .orderBy(asc(approvals.actionAt)),
        db
          .select()
          .from(fundReleases)
          .where(inArray(fundReleases.proposalId, proposalIds)),
      ]);

      const versionIds = versionRows.map((v) => v.versionId);
      if (versionIds.length > 0) {
        itemRows = await db
          .select()
          .from(proposalBudgetItems)
          .where(inArray(proposalBudgetItems.versionId, versionIds));
      }
    }

    const notificationRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, authUser.user_id))
      .orderBy(desc(notifications.createdAt));

    const itemsByVersion = new Map<string, BudgetItem[]>();
    for (const row of itemRows) {
      const list = itemsByVersion.get(row.versionId) ?? [];
      list.push({
        item_id: row.itemId,
        item_name: row.itemName,
        qty: row.qty,
        unit_cost: row.unitCost,
      });
      itemsByVersion.set(row.versionId, list);
    }

    const mappedVersions: ProposalVersion[] = versionRows.map((v) => ({
      version_id: v.versionId,
      proposal_id: v.proposalId,
      version_no: v.versionNo,
      file_name: v.fileName,
      amount: v.amount,
      description: v.description,
      items: itemsByVersion.get(v.versionId) ?? [],
      submitted_at: v.submittedAt.toISOString(),
    }));

    return {
      users: allUsers.map(toPublicUser),
      stages: allStages.map((s) => ({
        stage_id: s.stageId,
        stage_name: s.stageName,
        stage_order: s.stageOrder,
        role: s.role as ApprovalStage['role'],
      })),
      proposals: proposalRows.map(toProposal),
      versions: mappedVersions,
      approvals: approvalRows.map(toApproval),
      notifications: notificationRows.map(toNotification),
      fundReleases: releaseRows.map(toFundRelease),
    };
  } catch (error) {
    console.error('Failed to load bootstrap snapshot:', error);
    throw new Error('Failed to load database state.', { cause: error });
  }
}

export async function createProposalRecord(
  authUser: PublicUser,
  input: ProposalInputPayload,
  submitImmediately: boolean
): Promise<Proposal> {
  try {
    const now = new Date();
    const allStages = await db
      .select()
      .from(approvalStages)
      .orderBy(asc(approvalStages.stageOrder));

    const requiredStages =
      input.required_stages && input.required_stages.length > 0
        ? [...new Set(input.required_stages)].sort((a, b) => a - b)
        : allStages.map((s) => s.stageId);

    const firstStageId = requiredStages[0] ?? 1;
    const firstStage = allStages.find((s) => s.stageId === firstStageId);

    const existingCountRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(proposals);
    const nextNum = 1001 + Number(existingCountRes[0]?.count ?? 0);
    const randSuffix = Math.random().toString(36).slice(2, 5).toUpperCase();
    const proposalId = `PROP-${nextNum}-${randSuffix}`;
    const versionId = `VER-${nextNum}-${randSuffix}-1`;

    const created = await db.transaction(async (tx) => {
      const [insertedProposal] = await tx
        .insert(proposals)
        .values({
          proposalId,
          studentId: authUser.user_id,
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          department: input.department.trim(),
          requestedAmount: Math.round(Number(input.requested_amount)),
          currentStage: submitImmediately ? firstStageId : null,
          requiredStages,
          status: submitImmediately ? 'Pending' : 'Draft',
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(proposalVersions).values({
        versionId,
        proposalId,
        versionNo: 1,
        fileName: input.file_name.trim() || `proposal_${nextNum}_v1.pdf`,
        amount: Math.round(Number(input.requested_amount)),
        description: input.description.trim(),
        submittedAt: now,
      });

      const cleanedItems = input.items.filter((it) => it.item_name.trim().length > 0);
      if (cleanedItems.length > 0) {
        await tx.insert(proposalBudgetItems).values(
          cleanedItems.map((it, idx) => ({
            itemId: `ITM-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            versionId,
            itemName: it.item_name.trim(),
            qty: Math.max(1, Math.round(Number(it.qty) || 1)),
            unitCost: Math.max(0, Math.round(Number(it.unit_cost) || 0)),
          }))
        );
      }

      if (submitImmediately && firstStage) {
        const recipients = await tx
          .select()
          .from(users)
          .where(inArray(users.role, [firstStage.role, 'admin']));

        if (recipients.length > 0) {
          await tx.insert(notifications).values(
            recipients.map((recipient) => ({
              notificationId: `NOTIF-${Date.now()}-${recipient.userId}-${Math.random().toString(36).slice(2, 6)}`,
              userId: recipient.userId,
              proposalId,
              message: `New proposal ${proposalId} ("${insertedProposal.title}") submitted by ${authUser.name} for ${firstStage.stageName} review.`,
              isRead: false,
              createdAt: now,
            }))
          );
        }
      }

      return insertedProposal;
    });

    return toProposal(created);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to create proposal:', error);
    throw new Error('Failed to create proposal.', { cause: error });
  }
}

export async function updateDraftProposalRecord(
  authUser: PublicUser,
  proposalId: string,
  input: ProposalInputPayload
): Promise<Proposal> {
  try {
    const [existing] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!existing) throw new DomainError(404, 'Proposal not found.');
    if (existing.studentId !== authUser.user_id) {
      throw new DomainError(403, 'You can only modify your own proposals.');
    }
    if (existing.status !== 'Draft') {
      throw new DomainError(400, 'Only Draft proposals can be edited directly.');
    }

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(proposals)
        .set({
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          department: input.department.trim(),
          requestedAmount: Math.round(Number(input.requested_amount)),
          requiredStages:
            input.required_stages && input.required_stages.length > 0
              ? [...new Set(input.required_stages)].sort((a, b) => a - b)
              : existing.requiredStages,
          updatedAt: now,
        })
        .where(eq(proposals.proposalId, proposalId))
        .returning();

      const [latestVer] = await tx
        .select()
        .from(proposalVersions)
        .where(eq(proposalVersions.proposalId, proposalId))
        .orderBy(desc(proposalVersions.versionNo))
        .limit(1);

      if (latestVer) {
        await tx
          .update(proposalVersions)
          .set({
            fileName: input.file_name.trim() || latestVer.fileName,
            amount: Math.round(Number(input.requested_amount)),
            description: input.description.trim(),
          })
          .where(eq(proposalVersions.versionId, latestVer.versionId));

        await tx
          .delete(proposalBudgetItems)
          .where(eq(proposalBudgetItems.versionId, latestVer.versionId));

        const cleanedItems = input.items.filter((it) => it.item_name.trim().length > 0);
        if (cleanedItems.length > 0) {
          await tx.insert(proposalBudgetItems).values(
            cleanedItems.map((it, idx) => ({
              itemId: `ITM-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
              versionId: latestVer.versionId,
              itemName: it.item_name.trim(),
              qty: Math.max(1, Math.round(Number(it.qty) || 1)),
              unitCost: Math.max(0, Math.round(Number(it.unit_cost) || 0)),
            }))
          );
        }
      }

      return row;
    });

    return toProposal(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to update draft proposal:', error);
    throw new Error('Failed to update draft proposal.', { cause: error });
  }
}

export async function deleteDraftProposalRecord(
  authUser: PublicUser,
  proposalId: string
): Promise<void> {
  try {
    const [existing] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!existing) throw new DomainError(404, 'Proposal not found.');
    if (existing.studentId !== authUser.user_id && authUser.role !== 'admin') {
      throw new DomainError(403, 'You do not have permission to delete this proposal.');
    }
    if (existing.status !== 'Draft') {
      throw new DomainError(400, 'Only Draft proposals can be deleted.');
    }

    await db.delete(proposals).where(eq(proposals.proposalId, proposalId));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to delete draft proposal:', error);
    throw new Error('Failed to delete draft proposal.', { cause: error });
  }
}

export async function submitDraftRecord(
  authUser: PublicUser,
  proposalId: string
): Promise<Proposal> {
  try {
    const [target] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!target) throw new DomainError(404, 'Proposal not found.');
    if (target.studentId !== authUser.user_id) {
      throw new DomainError(403, 'You can only submit your own drafts.');
    }
    if (target.status !== 'Draft') {
      throw new DomainError(400, 'Only Draft proposals can be submitted.');
    }

    const firstStageId = target.requiredStages[0] ?? 1;
    const [firstStage] = await db
      .select()
      .from(approvalStages)
      .where(eq(approvalStages.stageId, firstStageId))
      .limit(1);

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(proposals)
        .set({
          status: 'Pending',
          currentStage: firstStageId,
          updatedAt: now,
        })
        .where(eq(proposals.proposalId, proposalId))
        .returning();

      if (firstStage) {
        const recipients = await tx
          .select()
          .from(users)
          .where(inArray(users.role, [firstStage.role, 'admin']));

        if (recipients.length > 0) {
          await tx.insert(notifications).values(
            recipients.map((recipient) => ({
              notificationId: `NOTIF-${Date.now()}-${recipient.userId}-${Math.random().toString(36).slice(2, 6)}`,
              userId: recipient.userId,
              proposalId,
              message: `Proposal ${proposalId} ("${target.title}") submitted by ${authUser.name} for ${firstStage.stageName} review.`,
              isRead: false,
              createdAt: now,
            }))
          );
        }
      }

      return row;
    });

    return toProposal(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to submit draft:', error);
    throw new Error('Failed to submit draft proposal.', { cause: error });
  }
}

export async function resubmitProposalRecord(
  authUser: PublicUser,
  proposalId: string,
  input: ProposalInputPayload
): Promise<Proposal> {
  try {
    const [proposal] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!proposal) throw new DomainError(404, 'Proposal not found.');
    if (proposal.studentId !== authUser.user_id) {
      throw new DomainError(403, 'You can only resubmit your own proposals.');
    }
    if (proposal.status !== 'Revision Requested' || !proposal.currentStage) {
      throw new DomainError(400, 'Proposal is not currently awaiting revision.');
    }

    const existingVersions = await db
      .select()
      .from(proposalVersions)
      .where(eq(proposalVersions.proposalId, proposalId));
    const nextVersionNo =
      existingVersions.reduce((max, v) => Math.max(max, v.versionNo), 0) + 1;

    const versionId = `VER-${proposalId.replace('PROP-', '')}-${nextVersionNo}`;
    const now = new Date();

    const [targetStage] = await db
      .select()
      .from(approvalStages)
      .where(eq(approvalStages.stageId, proposal.currentStage))
      .limit(1);

    const updated = await db.transaction(async (tx) => {
      const nextRequired =
        input.required_stages && input.required_stages.length > 0
          ? Array.from(new Set([...input.required_stages, proposal.currentStage!])).sort(
              (a, b) => a - b
            )
          : proposal.requiredStages;

      const [row] = await tx
        .update(proposals)
        .set({
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          department: input.department.trim(),
          requestedAmount: Math.round(Number(input.requested_amount)),
          requiredStages: nextRequired,
          status: 'Pending',
          updatedAt: now,
        })
        .where(eq(proposals.proposalId, proposalId))
        .returning();

      await tx.insert(proposalVersions).values({
        versionId,
        proposalId,
        versionNo: nextVersionNo,
        fileName: input.file_name.trim() || `proposal_v${nextVersionNo}.pdf`,
        amount: Math.round(Number(input.requested_amount)),
        description: input.description.trim(),
        submittedAt: now,
      });

      const cleanedItems = input.items.filter((it) => it.item_name.trim().length > 0);
      if (cleanedItems.length > 0) {
        await tx.insert(proposalBudgetItems).values(
          cleanedItems.map((it, idx) => ({
            itemId: `ITM-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            versionId,
            itemName: it.item_name.trim(),
            qty: Math.max(1, Math.round(Number(it.qty) || 1)),
            unitCost: Math.max(0, Math.round(Number(it.unit_cost) || 0)),
          }))
        );
      }

      if (targetStage) {
        const recipients = await tx
          .select()
          .from(users)
          .where(inArray(users.role, [targetStage.role, 'admin']));

        if (recipients.length > 0) {
          await tx.insert(notifications).values(
            recipients.map((recipient) => ({
              notificationId: `NOTIF-${Date.now()}-${recipient.userId}-${Math.random().toString(36).slice(2, 6)}`,
              userId: recipient.userId,
              proposalId,
              message: `${authUser.name} resubmitted ${proposalId} (v${nextVersionNo}) directly to ${targetStage.stageName} after revision.`,
              isRead: false,
              createdAt: now,
            }))
          );
        }
      }

      return row;
    });

    return toProposal(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to resubmit proposal:', error);
    throw new Error('Failed to resubmit proposal.', { cause: error });
  }
}

export async function actOnProposalRecord(
  authUser: PublicUser,
  proposalId: string,
  action: ApprovalAction,
  comment: string,
  allocatedAmount?: number
): Promise<Proposal> {
  try {
    const [userStage] = await db
      .select()
      .from(approvalStages)
      .where(eq(approvalStages.role, authUser.role))
      .limit(1);

    if (!userStage) {
      throw new DomainError(403, 'Only an authorized stage approver can perform this action.');
    }

    const [proposal] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!proposal) throw new DomainError(404, 'Proposal not found.');
    if (proposal.status !== 'Pending' || proposal.currentStage !== userStage.stageId) {
      throw new DomainError(409, 'This proposal is not currently awaiting your stage.');
    }

    const trimmedComment = (comment ?? '').trim();
    if ((action === 'revision' || action === 'reject') && !trimmedComment) {
      throw new DomainError(
        400,
        action === 'revision'
          ? 'A revision comment is mandatory before returning to the applicant.'
          : 'A rejection reason is mandatory.'
      );
    }

    const [latestVersion] = await db
      .select()
      .from(proposalVersions)
      .where(eq(proposalVersions.proposalId, proposalId))
      .orderBy(desc(proposalVersions.versionNo))
      .limit(1);

    if (!latestVersion) {
      throw new DomainError(400, 'Missing proposal version record.');
    }

    const allStages = await db
      .select()
      .from(approvalStages)
      .orderBy(asc(approvalStages.stageOrder));

    const now = new Date();
    const resolvedAllocated =
      action === 'approve' && userStage.role === 'treasurer'
        ? Math.max(1, Math.round(Number(allocatedAmount ?? proposal.requestedAmount)))
        : undefined;

    const updated = await db.transaction(async (tx) => {
      await tx.insert(approvals).values({
        approvalId: `APR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        proposalId,
        versionId: latestVersion.versionId,
        stageId: userStage.stageId,
        approverId: authUser.user_id,
        action,
        comment:
          trimmedComment ||
          (action === 'approve' ? `Approved at ${userStage.stageName} stage.` : ''),
        allocatedAmount: resolvedAllocated ?? null,
        actionAt: now,
      });

      if (action === 'approve') {
        const nextStageId = proposal.requiredStages.find((id) => id > userStage.stageId);
        const nextStage = nextStageId
          ? allStages.find((s) => s.stageId === nextStageId)
          : undefined;

        if (nextStage) {
          const [row] = await tx
            .update(proposals)
            .set({
              currentStage: nextStage.stageId,
              status: 'Pending',
              allocatedAmount:
                userStage.role === 'treasurer'
                  ? resolvedAllocated ?? proposal.requestedAmount
                  : proposal.allocatedAmount,
              updatedAt: now,
            })
            .where(eq(proposals.proposalId, proposalId))
            .returning();

          const recipients = await tx
            .select()
            .from(users)
            .where(inArray(users.role, [nextStage.role, 'admin']));

          const notifRows = [
            {
              notificationId: `NOTIF-${Date.now()}-stu-${Math.random().toString(36).slice(2, 5)}`,
              userId: proposal.studentId,
              proposalId,
              message: `Your proposal ${proposalId} moved to ${nextStage.stageName} after ${userStage.stageName} approval.`,
              isRead: false,
              createdAt: now,
            },
            ...recipients.map((r) => ({
              notificationId: `NOTIF-${Date.now()}-${r.userId}-${Math.random().toString(36).slice(2, 5)}`,
              userId: r.userId,
              proposalId,
              message: `${proposalId} ("${proposal.title}") moved to ${nextStage.stageName} and is awaiting review.`,
              isRead: false,
              createdAt: now,
            })),
          ];

          await tx.insert(notifications).values(notifRows);
          return row;
        } else {
          const finalAmount =
            resolvedAllocated ?? proposal.allocatedAmount ?? proposal.requestedAmount;

          const [row] = await tx
            .update(proposals)
            .set({
              status: 'Approved',
              allocatedAmount: finalAmount,
              updatedAt: now,
            })
            .where(eq(proposals.proposalId, proposalId))
            .returning();

          await tx
            .insert(fundReleases)
            .values({
              releaseId: `REL-${proposalId.replace('PROP-', '')}`,
              proposalId,
              releasedAmount: finalAmount,
              releasedBy: authUser.user_id,
              releasedAt: now,
            })
            .onConflictDoNothing();

          const adminUsers = await tx.select().from(users).where(eq(users.role, 'admin'));
          await tx.insert(notifications).values([
            {
              notificationId: `NOTIF-${Date.now()}-rel-${Math.random().toString(36).slice(2, 5)}`,
              userId: proposal.studentId,
              proposalId,
              message: `Final approval granted by ${userStage.stageName}! ${formatBDT(finalAmount)} fund released for ${proposalId}.`,
              isRead: false,
              createdAt: now,
            },
            ...adminUsers.map((adminUser) => ({
              notificationId: `NOTIF-${Date.now()}-${adminUser.userId}-rel`,
              userId: adminUser.userId,
              proposalId,
              message: `${proposalId} ("${proposal.title}") received final approval and ${formatBDT(finalAmount)} fund release.`,
              isRead: false,
              createdAt: now,
            })),
          ]);

          return row;
        }
      } else if (action === 'revision') {
        const [row] = await tx
          .update(proposals)
          .set({
            status: 'Revision Requested',
            updatedAt: now,
          })
          .where(eq(proposals.proposalId, proposalId))
          .returning();

        await tx.insert(notifications).values({
          notificationId: `NOTIF-${Date.now()}-rev-${Math.random().toString(36).slice(2, 5)}`,
          userId: proposal.studentId,
          proposalId,
          message: `${userStage.stageName} requested a revision on ${proposalId}: "${trimmedComment}"`,
          isRead: false,
          createdAt: now,
        });

        return row;
      } else {
        const [row] = await tx
          .update(proposals)
          .set({
            status: 'Rejected',
            updatedAt: now,
          })
          .where(eq(proposals.proposalId, proposalId))
          .returning();

        await tx.insert(notifications).values({
          notificationId: `NOTIF-${Date.now()}-rej-${Math.random().toString(36).slice(2, 5)}`,
          userId: proposal.studentId,
          proposalId,
          message: `${proposalId} was rejected at ${userStage.stageName} stage: "${trimmedComment}"`,
          isRead: false,
          createdAt: now,
        });

        return row;
      }
    });

    return toProposal(updated);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to process proposal decision:', error);
    throw new Error('Failed to process approval decision.', { cause: error });
  }
}

export async function toggleIgnoreStageRecord(
  authUser: PublicUser,
  proposalId: string,
  stageId: number
): Promise<Proposal> {
  try {
    const [proposal] = await db
      .select()
      .from(proposals)
      .where(eq(proposals.proposalId, proposalId))
      .limit(1);

    if (!proposal) throw new DomainError(404, 'Proposal not found.');
    if (proposal.studentId !== authUser.user_id && authUser.role !== 'admin') {
      throw new DomainError(403, 'Not authorized to modify stages for this proposal.');
    }
    if (proposal.status === 'Approved' || proposal.status === 'Rejected') {
      throw new DomainError(400, 'Cannot modify stages on a finalized proposal.');
    }

    const [stageObj] = await db
      .select()
      .from(approvalStages)
      .where(eq(approvalStages.stageId, stageId))
      .limit(1);

    if (!stageObj) throw new DomainError(400, 'Invalid stage.');

    const alreadyCompleted =
      proposal.status !== 'Draft' &&
      proposal.currentStage !== null &&
      stageId < proposal.currentStage &&
      proposal.requiredStages.includes(stageId);

    if (alreadyCompleted) {
      throw new DomainError(400, `${stageObj.stageName} has already approved this proposal.`);
    }

    if (proposal.status === 'Revision Requested' && proposal.currentStage === stageId) {
      throw new DomainError(
        400,
        `Cannot ignore ${stageObj.stageName} while a revision requested by them is open.`
      );
    }

    const now = new Date();
    const isCurrentlyRequired = proposal.requiredStages.includes(stageId);

    if (isCurrentlyRequired) {
      const nextRequired = proposal.requiredStages.filter((id) => id !== stageId);
      if (nextRequired.length === 0) {
        throw new DomainError(400, 'At least one approval stage must remain active.');
      }

      const updated = await db.transaction(async (tx) => {
        if (proposal.status === 'Pending' && proposal.currentStage === stageId) {
          const nextActiveId = nextRequired.find((id) => id > stageId);
          if (nextActiveId) {
            const [nextStage] = await tx
              .select()
              .from(approvalStages)
              .where(eq(approvalStages.stageId, nextActiveId))
              .limit(1);

            const [row] = await tx
              .update(proposals)
              .set({
                requiredStages: nextRequired,
                currentStage: nextActiveId,
                updatedAt: now,
              })
              .where(eq(proposals.proposalId, proposalId))
              .returning();

            if (nextStage) {
              const recipients = await tx
                .select()
                .from(users)
                .where(inArray(users.role, [nextStage.role, 'admin']));

              await tx.insert(notifications).values([
                ...recipients.map((r) => ({
                  notificationId: `NOTIF-${Date.now()}-${r.userId}-skip`,
                  userId: r.userId,
                  proposalId,
                  message: `${stageObj.stageName} approval was skipped for ${proposalId}. Routed directly to ${nextStage.stageName}.`,
                  isRead: false,
                  createdAt: now,
                })),
                {
                  notificationId: `NOTIF-${Date.now()}-skip-stu`,
                  userId: proposal.studentId,
                  proposalId,
                  message: `${stageObj.stageName} stage was ignored for ${proposalId}; moved to ${nextStage.stageName}.`,
                  isRead: false,
                  createdAt: now,
                },
              ]);
            }
            return row;
          } else {
            const finalAmount = proposal.allocatedAmount ?? proposal.requestedAmount;
            const [row] = await tx
              .update(proposals)
              .set({
                requiredStages: nextRequired,
                status: 'Approved',
                allocatedAmount: finalAmount,
                updatedAt: now,
              })
              .where(eq(proposals.proposalId, proposalId))
              .returning();

            await tx
              .insert(fundReleases)
              .values({
                releaseId: `REL-${proposalId.replace('PROP-', '')}`,
                proposalId,
                releasedAmount: finalAmount,
                releasedBy: authUser.user_id,
                releasedAt: now,
              })
              .onConflictDoNothing();

            await tx.insert(notifications).values({
              notificationId: `NOTIF-${Date.now()}-skip-rel`,
              userId: proposal.studentId,
              proposalId,
              message: `${stageObj.stageName} stage skipped; ${proposalId} is Approved and ${formatBDT(finalAmount)} released.`,
              isRead: false,
              createdAt: now,
            });
            return row;
          }
        }

        const [row] = await tx
          .update(proposals)
          .set({
            requiredStages: nextRequired,
            updatedAt: now,
          })
          .where(eq(proposals.proposalId, proposalId))
          .returning();
        return row;
      });

      return toProposal(updated);
    } else {
      const nextRequired = [...proposal.requiredStages, stageId].sort((a, b) => a - b);
      const [updated] = await db
        .update(proposals)
        .set({
          requiredStages: nextRequired,
          updatedAt: now,
        })
        .where(eq(proposals.proposalId, proposalId))
        .returning();

      return toProposal(updated);
    }
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Failed to toggle stage:', error);
    throw new Error('Failed to update required approval stages.', { cause: error });
  }
}

export async function markNotificationReadRecord(
  authUser: PublicUser,
  notificationId: string
): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.notificationId, notificationId),
          eq(notifications.userId, authUser.user_id)
        )
      );
  } catch (error) {
    console.error('Failed to mark notification read:', error);
    throw new Error('Failed to update notification.', { cause: error });
  }
}

export async function markAllNotificationsReadRecord(authUser: PublicUser): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, authUser.user_id));
  } catch (error) {
    console.error('Failed to mark all notifications read:', error);
    throw new Error('Failed to update notifications.', { cause: error });
  }
}
