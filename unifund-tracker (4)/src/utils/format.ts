import type { UserRole } from '../types/dbms.ts';

export function formatBDT(amount: number): string {
  return `৳${amount.toLocaleString('en-BD')}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeTime(iso: string): string {
  const now = new Date().getTime();
  const target = new Date(iso).getTime();
  const diffMin = Math.round((now - target) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(iso);
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'student':
      return 'Student';
    case 'teacher':
      return 'Teacher';
    case 'dept_head':
      return 'Department Head';
    case 'asw':
      return 'ASW (Student Welfare)';
    case 'iqac':
      return 'IQAC Director';
    case 'treasurer':
      return 'Treasurer';
    case 'vc':
      return 'Vice Chancellor';
    case 'admin':
      return 'System Admin';
  }
}

export function getShortRoleLabel(role: UserRole): string {
  switch (role) {
    case 'student':
      return 'Student';
    case 'teacher':
      return 'Teacher';
    case 'dept_head':
      return 'Dept Head';
    case 'asw':
      return 'ASW';
    case 'iqac':
      return 'IQAC';
    case 'treasurer':
      return 'Treasurer';
    case 'vc':
      return 'Vice Chancellor';
    case 'admin':
      return 'Admin';
  }
}
