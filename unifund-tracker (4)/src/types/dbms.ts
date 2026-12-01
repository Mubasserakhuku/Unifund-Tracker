/**
 * DBMS-Aligned Data Model for UniFund Tracker
 * Mirrors the relational schema:
 * - Users(user_id, name, email, password, role, department, id_number)
 * - Proposals(proposal_id, student_id, title, description, category, department, requested_amount, current_stage, status, created_at, updated_at)
 * - Proposal_Versions(version_id, proposal_id, version_no, file_name, amount, description, submitted_at)
 * - Approval_Stages(stage_id, stage_name, stage_order, role)
 * - Approvals(approval_id, proposal_id, version_id, stage_id, approver_id, action, comment, action_at)
 * - Notifications(notification_id, user_id, proposal_id, message, is_read, created_at)
 * - Fund_Release(release_id, proposal_id, released_amount, released_by, released_at)
 */

export type UserRole =
  | 'student'
  | 'teacher'
  | 'dept_head'
  | 'asw'
  | 'iqac'
  | 'treasurer'
  | 'vc'
  | 'admin';

export type ProposalStatus =
  | 'Draft'
  | 'Pending'
  | 'Revision Requested'
  | 'Rejected'
  | 'Approved';

export type ProposalCategory = 'Event' | 'Research' | 'Club' | 'Lab' | 'Other';

export type ApprovalAction = 'approve' | 'revision' | 'reject';

export interface User {
  user_id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  department: string;
  /** Student university ID number used with unique name for student login */
  id_number?: string;
}

export interface BudgetItem {
  item_id: string;
  item_name: string;
  qty: number;
  unit_cost: number;
}

export interface Proposal {
  proposal_id: string;
  student_id: string;
  title: string;
  description: string;
  category: ProposalCategory;
  department: string;
  requested_amount: number;
  /** Foreign key -> Approval_Stages.stage_id (1..5), or null if Draft */
  current_stage: number | null;
  /** Ordered list of active stage_ids required for this proposal (allows ignoring stages) */
  required_stages: number[];
  status: ProposalStatus;
  /** Optional allocated amount confirmed by Treasurer prior to VC final release */
  allocated_amount?: number;
  created_at: string;
  updated_at: string;
}

export interface ProposalVersion {
  version_id: string;
  proposal_id: string;
  version_no: number;
  file_name: string;
  amount: number;
  description: string;
  items: BudgetItem[];
  submitted_at: string;
}

export interface ApprovalStage {
  stage_id: number;
  stage_name: string;
  stage_order: number;
  role: Exclude<UserRole, 'student' | 'teacher' | 'admin'>;
}

export interface ApprovalRecord {
  approval_id: string;
  proposal_id: string;
  version_id: string;
  stage_id: number;
  approver_id: string;
  action: ApprovalAction;
  comment: string;
  action_at: string;
  allocated_amount?: number;
}

export interface NotificationRecord {
  notification_id: string;
  user_id: string;
  proposal_id: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface FundReleaseRecord {
  release_id: string;
  proposal_id: string;
  released_amount: number;
  released_by: string;
  released_at: string;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'error';
}
