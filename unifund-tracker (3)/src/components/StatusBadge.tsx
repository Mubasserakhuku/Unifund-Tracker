import { CheckCircle2, Clock, FileEdit, RotateCcw, XCircle } from 'lucide-react';
import { ProposalStatus } from '../types/dbms';

interface StatusBadgeProps {
  status: ProposalStatus;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const sizeClasses =
    size === 'sm' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-3 py-1.5 text-sm gap-2';

  switch (status) {
    case 'Approved':
      return (
        <span
          className={`inline-flex items-center font-medium rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap shrink-0 ${sizeClasses}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Approved</span>
        </span>
      );
    case 'Pending':
      return (
        <span
          className={`inline-flex items-center font-medium rounded-md border bg-amber-50 text-amber-800 border-amber-200 whitespace-nowrap shrink-0 ${sizeClasses}`}
        >
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Pending</span>
        </span>
      );
    case 'Revision Requested':
      return (
        <span
          className={`inline-flex items-center font-medium rounded-md border bg-orange-50 text-orange-800 border-orange-200 whitespace-nowrap shrink-0 ${sizeClasses}`}
        >
          <RotateCcw className="w-3.5 h-3.5 text-orange-600 shrink-0" />
          <span>Revision Requested</span>
        </span>
      );
    case 'Rejected':
      return (
        <span
          className={`inline-flex items-center font-medium rounded-md border bg-red-50 text-red-800 border-red-200 whitespace-nowrap shrink-0 ${sizeClasses}`}
        >
          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          <span>Rejected</span>
        </span>
      );
    case 'Draft':
      return (
        <span
          className={`inline-flex items-center font-medium rounded-md border bg-slate-100 text-slate-700 border-slate-200 whitespace-nowrap shrink-0 ${sizeClasses}`}
        >
          <FileEdit className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>Draft</span>
        </span>
      );
  }
}
