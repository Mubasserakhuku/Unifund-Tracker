import { count } from 'drizzle-orm';
import { createSeedData, INITIAL_STAGES } from '../data/seedData.ts';
import { hashPassword } from '../lib/security.ts';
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

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  try {
    // Always ensure the 5 university approval stages exist
    await db
      .insert(approvalStages)
      .values(
        INITIAL_STAGES.map((s) => ({
          stageId: s.stage_id,
          stageName: s.stage_name,
          stageOrder: s.stage_order,
          role: s.role,
        }))
      )
      .onConflictDoNothing();

    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    if (Number(userCount) > 0) {
      return;
    }

    const allowDemoSeed =
      process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DATA === 'true';
    if (!allowDemoSeed) {
      return;
    }

    const demoPassword = process.env.SEED_DEMO_PASSWORD || '1234';
    const seed = createSeedData();

    await db.transaction(async (tx) => {
      await tx
        .insert(users)
        .values(
          seed.users.map((u) => ({
            userId: u.user_id,
            name: u.name,
            email: u.email.toLowerCase(),
            passwordHash: hashPassword(demoPassword),
            role: u.role,
            department: u.department,
            idNumber: u.id_number ?? null,
          }))
        )
        .onConflictDoNothing();

      await tx
        .insert(proposals)
        .values(
          seed.proposals.map((p) => ({
            proposalId: p.proposal_id,
            studentId: p.student_id,
            title: p.title,
            description: p.description,
            category: p.category,
            department: p.department,
            requestedAmount: p.requested_amount,
            currentStage: p.current_stage,
            requiredStages: p.required_stages,
            status: p.status,
            allocatedAmount: p.allocated_amount ?? null,
            createdAt: new Date(p.created_at),
            updatedAt: new Date(p.updated_at),
          }))
        )
        .onConflictDoNothing();

      await tx
        .insert(proposalVersions)
        .values(
          seed.versions.map((v) => ({
            versionId: v.version_id,
            proposalId: v.proposal_id,
            versionNo: v.version_no,
            fileName: v.file_name,
            amount: v.amount,
            description: v.description,
            submittedAt: new Date(v.submitted_at),
          }))
        )
        .onConflictDoNothing();

      const itemRows = seed.versions.flatMap((v) =>
        v.items.map((it) => ({
          itemId: it.item_id,
          versionId: v.version_id,
          itemName: it.item_name,
          qty: it.qty,
          unitCost: it.unit_cost,
        }))
      );
      if (itemRows.length > 0) {
        await tx.insert(proposalBudgetItems).values(itemRows).onConflictDoNothing();
      }

      if (seed.approvals.length > 0) {
        await tx
          .insert(approvals)
          .values(
            seed.approvals.map((a) => ({
              approvalId: a.approval_id,
              proposalId: a.proposal_id,
              versionId: a.version_id,
              stageId: a.stage_id,
              approverId: a.approver_id,
              action: a.action,
              comment: a.comment,
              allocatedAmount: a.allocated_amount ?? null,
              actionAt: new Date(a.action_at),
            }))
          )
          .onConflictDoNothing();
      }

      if (seed.notifications.length > 0) {
        await tx
          .insert(notifications)
          .values(
            seed.notifications.map((n) => ({
              notificationId: n.notification_id,
              userId: n.user_id,
              proposalId: n.proposal_id,
              message: n.message,
              isRead: n.is_read,
              createdAt: new Date(n.created_at),
            }))
          )
          .onConflictDoNothing();
      }

      if (seed.fundReleases.length > 0) {
        await tx
          .insert(fundReleases)
          .values(
            seed.fundReleases.map((r) => ({
              releaseId: r.release_id,
              proposalId: r.proposal_id,
              releasedAmount: r.released_amount,
              releasedBy: r.released_by,
              releasedAt: new Date(r.released_at),
            }))
          )
          .onConflictDoNothing();
      }
    });
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('Failed to initialize database seed data.', { cause: error });
  }
}
