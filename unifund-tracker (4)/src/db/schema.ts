import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    userId: text('user_id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull().default(''),
    role: text('role').notNull(),
    department: text('department').notNull(),
    idNumber: text('id_number'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role').on(table.role),
    uniqueIndex('uq_users_id_number').on(table.idNumber),
  ]
);

export const approvalStages = pgTable('approval_stages', {
  stageId: integer('stage_id').primaryKey(),
  stageName: text('stage_name').notNull(),
  stageOrder: integer('stage_order').notNull().unique(),
  role: text('role').notNull().unique(),
});

export const proposals = pgTable(
  'proposals',
  {
    proposalId: text('proposal_id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => users.userId, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    department: text('department').notNull(),
    requestedAmount: integer('requested_amount').notNull(),
    currentStage: integer('current_stage').references(() => approvalStages.stageId, {
      onDelete: 'set null',
    }),
    requiredStages: integer('required_stages').array().notNull(),
    status: text('status').notNull(),
    allocatedAmount: integer('allocated_amount'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_proposals_student_id').on(table.studentId),
    index('idx_proposals_status_stage').on(table.status, table.currentStage),
    index('idx_proposals_updated_at').on(table.updatedAt),
  ]
);

export const proposalVersions = pgTable(
  'proposal_versions',
  {
    versionId: text('version_id').primaryKey(),
    proposalId: text('proposal_id')
      .notNull()
      .references(() => proposals.proposalId, { onDelete: 'cascade' }),
    versionNo: integer('version_no').notNull(),
    fileName: text('file_name').notNull(),
    amount: integer('amount').notNull(),
    description: text('description').notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_proposal_versions_proposal_ver').on(table.proposalId, table.versionNo),
  ]
);

export const proposalBudgetItems = pgTable(
  'proposal_budget_items',
  {
    itemId: text('item_id').primaryKey(),
    versionId: text('version_id')
      .notNull()
      .references(() => proposalVersions.versionId, { onDelete: 'cascade' }),
    itemName: text('item_name').notNull(),
    qty: integer('qty').notNull(),
    unitCost: integer('unit_cost').notNull(),
  },
  (table) => [index('idx_budget_items_version_id').on(table.versionId)]
);

export const approvals = pgTable(
  'approvals',
  {
    approvalId: text('approval_id').primaryKey(),
    proposalId: text('proposal_id')
      .notNull()
      .references(() => proposals.proposalId, { onDelete: 'cascade' }),
    versionId: text('version_id')
      .notNull()
      .references(() => proposalVersions.versionId, { onDelete: 'cascade' }),
    stageId: integer('stage_id')
      .notNull()
      .references(() => approvalStages.stageId, { onDelete: 'restrict' }),
    approverId: text('approver_id')
      .notNull()
      .references(() => users.userId, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    comment: text('comment').notNull(),
    allocatedAmount: integer('allocated_amount'),
    actionAt: timestamp('action_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_approvals_proposal_action_at').on(table.proposalId, table.actionAt),
    index('idx_approvals_approver_id').on(table.approverId),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    notificationId: text('notification_id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.userId, { onDelete: 'cascade' }),
    proposalId: text('proposal_id')
      .notNull()
      .references(() => proposals.proposalId, { onDelete: 'cascade' }),
    message: text('message').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_user_read_created').on(
      table.userId,
      table.isRead,
      table.createdAt
    ),
  ]
);

export const fundReleases = pgTable(
  'fund_releases',
  {
    releaseId: text('release_id').primaryKey(),
    proposalId: text('proposal_id')
      .notNull()
      .unique()
      .references(() => proposals.proposalId, { onDelete: 'cascade' }),
    releasedAmount: integer('released_amount').notNull(),
    releasedBy: text('released_by')
      .notNull()
      .references(() => users.userId, { onDelete: 'restrict' }),
    releasedAt: timestamp('released_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_fund_releases_released_by').on(table.releasedBy)]
);

// Relational definitions for Drizzle relational queries
export const usersRelations = relations(users, ({ many }) => ({
  proposals: many(proposals),
  approvals: many(approvals),
  notifications: many(notifications),
  fundReleases: many(fundReleases),
}));

export const approvalStagesRelations = relations(approvalStages, ({ many }) => ({
  proposals: many(proposals),
  approvals: many(approvals),
}));

export const proposalsRelations = relations(proposals, ({ one, many }) => ({
  applicant: one(users, {
    fields: [proposals.studentId],
    references: [users.userId],
  }),
  stage: one(approvalStages, {
    fields: [proposals.currentStage],
    references: [approvalStages.stageId],
  }),
  versions: many(proposalVersions),
  approvals: many(approvals),
  notifications: many(notifications),
  fundRelease: one(fundReleases),
}));

export const proposalVersionsRelations = relations(proposalVersions, ({ one, many }) => ({
  proposal: one(proposals, {
    fields: [proposalVersions.proposalId],
    references: [proposals.proposalId],
  }),
  items: many(proposalBudgetItems),
  approvals: many(approvals),
}));

export const proposalBudgetItemsRelations = relations(proposalBudgetItems, ({ one }) => ({
  version: one(proposalVersions, {
    fields: [proposalBudgetItems.versionId],
    references: [proposalVersions.versionId],
  }),
}));

export const approvalsRelations = relations(approvals, ({ one }) => ({
  proposal: one(proposals, {
    fields: [approvals.proposalId],
    references: [proposals.proposalId],
  }),
  version: one(proposalVersions, {
    fields: [approvals.versionId],
    references: [proposalVersions.versionId],
  }),
  stage: one(approvalStages, {
    fields: [approvals.stageId],
    references: [approvalStages.stageId],
  }),
  approver: one(users, {
    fields: [approvals.approverId],
    references: [users.userId],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, {
    fields: [notifications.userId],
    references: [users.userId],
  }),
  proposal: one(proposals, {
    fields: [notifications.proposalId],
    references: [proposals.proposalId],
  }),
}));

export const fundReleasesRelations = relations(fundReleases, ({ one }) => ({
  proposal: one(proposals, {
    fields: [fundReleases.proposalId],
    references: [proposals.proposalId],
  }),
  authorizer: one(users, {
    fields: [fundReleases.releasedBy],
    references: [users.userId],
  }),
}));
