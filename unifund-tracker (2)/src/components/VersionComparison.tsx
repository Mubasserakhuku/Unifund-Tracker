import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, FileText, GitCompare } from 'lucide-react';
import { ProposalVersion } from '../types/dbms';
import { formatBDT, formatDateTime } from '../utils/format';

interface VersionComparisonProps {
  versions: ProposalVersion[];
}

interface DiffToken {
  text: string;
  kind: 'same' | 'added' | 'removed';
}

function diffWords(oldText: string, newText: string): { oldTokens: DiffToken[]; newTokens: DiffToken[] } {
  const a = oldText.trim().split(/\s+/).filter(Boolean);
  const b = newText.trim().split(/\s+/).filter(Boolean);

  // Simple LCS-based word diff for crisp highlighting
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const oldTokens: DiffToken[] = [];
  const newTokens: DiffToken[] = [];

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      oldTokens.push({ text: a[i], kind: 'same' });
      newTokens.push({ text: b[j], kind: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      oldTokens.push({ text: a[i], kind: 'removed' });
      i++;
    } else {
      newTokens.push({ text: b[j], kind: 'added' });
      j++;
    }
  }
  while (i < m) {
    oldTokens.push({ text: a[i], kind: 'removed' });
    i++;
  }
  while (j < n) {
    newTokens.push({ text: b[j], kind: 'added' });
    j++;
  }

  return { oldTokens, newTokens };
}

export function VersionComparison({ versions }: VersionComparisonProps) {
  const sorted = [...versions].sort((a, b) => a.version_no - b.version_no);
  const [leftVersionNo, setLeftVersionNo] = useState<number>(
    sorted.length >= 2 ? sorted[sorted.length - 2].version_no : sorted[0]?.version_no ?? 1
  );
  const [rightVersionNo, setRightVersionNo] = useState<number>(
    sorted.length >= 1 ? sorted[sorted.length - 1].version_no : 1
  );

  useEffect(() => {
    if (sorted.length >= 2) {
      setLeftVersionNo(sorted[sorted.length - 2].version_no);
      setRightVersionNo(sorted[sorted.length - 1].version_no);
    } else if (sorted.length === 1) {
      setLeftVersionNo(sorted[0].version_no);
      setRightVersionNo(sorted[0].version_no);
    }
  }, [versions.length]);

  if (sorted.length === 0) return null;

  if (sorted.length === 1) {
    const v1 = sorted[0];
    return (
      <div className="bg-white border border-emerald-200/70 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-emerald-100">
          <div className="flex items-center gap-2.5">
            <GitCompare className="w-5 h-5 text-emerald-800" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">Version Comparison</h3>
              <p className="text-xs text-slate-500">
                Currently at initial submission (v1). Side-by-side comparison appears when a revision is submitted.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-600">1 version recorded</span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Attachment (v1)</p>
            <p className="font-mono text-xs text-slate-900 mt-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate">{v1.file_name}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Amount</p>
            <p className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
              {formatBDT(v1.amount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Submitted At</p>
            <p className="text-slate-700 mt-1">{formatDateTime(v1.submitted_at)}</p>
          </div>
        </div>
      </div>
    );
  }

  const prev = sorted.find((v) => v.version_no === leftVersionNo) ?? sorted[sorted.length - 2];
  const latest = sorted.find((v) => v.version_no === rightVersionNo) ?? sorted[sorted.length - 1];

  const amountDelta = latest.amount - prev.amount;
  const fileChanged = prev.file_name !== latest.file_name;
  const { oldTokens, newTokens } = diffWords(prev.description, latest.description);

  return (
    <div className="bg-white border border-emerald-200/70 rounded-xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-emerald-100">
        <div className="flex items-center gap-2.5">
          <GitCompare className="w-5 h-5 text-emerald-800" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">Version Comparison</h3>
            <p className="text-xs text-slate-500">
              Side-by-side comparison highlighting attachment, budget, and scope differences
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="text-slate-500" htmlFor="compare-left">
            Previous
          </label>
          <select
            id="compare-left"
            value={prev.version_no}
            onChange={(e) => setLeftVersionNo(Number(e.target.value))}
            className="border border-emerald-200 rounded-lg px-2.5 py-1.5 bg-emerald-50/40 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {sorted.map((v) => (
              <option key={v.version_id} value={v.version_no}>
                v{v.version_no} ({formatBDT(v.amount)})
              </option>
            ))}
          </select>
          <span className="text-slate-400">vs</span>
          <label className="text-slate-500" htmlFor="compare-right">
            Revised
          </label>
          <select
            id="compare-right"
            value={latest.version_no}
            onChange={(e) => setRightVersionNo(Number(e.target.value))}
            className="border border-emerald-200 rounded-lg px-2.5 py-1.5 bg-emerald-50/40 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {sorted.map((v) => (
              <option key={v.version_id} value={v.version_no}>
                v{v.version_no} ({formatBDT(v.amount)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Difference summary strip */}
      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 bg-emerald-50/50 border border-emerald-100 rounded-lg px-4 py-2.5">
        <span className="font-medium text-slate-800">Detected Changes:</span>
        <span>
          File:{' '}
          {fileChanged ? (
            <span className="font-semibold text-emerald-800">Updated attachment</span>
          ) : (
            <span>Unchanged</span>
          )}
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1">
          Budget Delta:{' '}
          {amountDelta === 0 ? (
            <span className="font-mono font-medium text-slate-700">No change (৳0)</span>
          ) : amountDelta > 0 ? (
            <span className="inline-flex items-center font-mono font-semibold text-orange-700 tabular-nums">
              <ArrowUpRight className="w-3.5 h-3.5" />+{formatBDT(amountDelta)}
            </span>
          ) : (
            <span className="inline-flex items-center font-mono font-semibold text-emerald-700 tabular-nums">
              <ArrowDownRight className="w-3.5 h-3.5" />-{formatBDT(Math.abs(amountDelta))}
            </span>
          )}
        </span>
      </div>

      {/* Side-by-side comparison columns */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Previous Version */}
        <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/50">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <span className="text-sm font-semibold text-slate-800">
              Version v{prev.version_no} (Earlier)
            </span>
            <span className="text-xs text-slate-500">{formatDateTime(prev.submitted_at)}</span>
          </div>

          <div className="mt-3 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Uploaded File</span>
              <span
                className={`font-mono text-xs px-2 py-0.5 rounded ${
                  fileChanged
                    ? 'bg-red-50 text-red-800 line-through decoration-red-400'
                    : 'text-slate-800'
                }`}
              >
                {prev.file_name}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Requested Amount</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  amountDelta !== 0 ? 'text-slate-600' : 'text-slate-900'
                }`}
              >
                {formatBDT(prev.amount)}
              </span>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1">Description</p>
              <p className="text-xs leading-relaxed text-slate-700 bg-white border border-slate-200 rounded-md p-3">
                {oldTokens.map((tok, idx) => (
                  <span
                    key={idx}
                    className={
                      tok.kind === 'removed'
                        ? 'bg-red-100 text-red-900 line-through px-0.5 rounded mx-0.5'
                        : 'mr-1'
                    }
                  >
                    {tok.text}
                  </span>
                ))}
              </p>
            </div>
          </div>
        </div>

        {/* Latest / Revised Version */}
        <div className="border border-emerald-200 rounded-lg p-4 bg-emerald-50/30">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-emerald-100">
            <span className="text-sm font-semibold text-emerald-900">
              Version v{latest.version_no} (Revised)
            </span>
            <span className="text-xs text-slate-500">{formatDateTime(latest.submitted_at)}</span>
          </div>

          <div className="mt-3 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Uploaded File</span>
              <span
                className={`font-mono text-xs px-2 py-0.5 rounded ${
                  fileChanged
                    ? 'bg-emerald-100 text-emerald-900 font-semibold'
                    : 'text-slate-800'
                }`}
              >
                {latest.file_name}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Requested Amount</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-900">
                {formatBDT(latest.amount)}
              </span>
            </div>

            <div>
              <p className="text-xs text-slate-500 mb-1">Description</p>
              <p className="text-xs leading-relaxed text-slate-700 bg-white border border-emerald-100 rounded-md p-3">
                {newTokens.map((tok, idx) => (
                  <span
                    key={idx}
                    className={
                      tok.kind === 'added'
                        ? 'bg-emerald-100 text-emerald-900 font-medium px-0.5 rounded mx-0.5'
                        : 'mr-1'
                    }
                  >
                    {tok.text}
                  </span>
                ))}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
