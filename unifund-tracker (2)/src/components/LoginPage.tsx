import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  GraduationCap,
  Hash,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { UserRole } from '../types/dbms';
import { UniversityCrest } from './UniversityCrest';

const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Electrical & Electronic Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Business Administration',
  'English',
];

type AdminRoleOption = Exclude<UserRole, 'student' | 'teacher' | 'admin'>;

const ADMIN_ROLE_OPTIONS: { value: AdminRoleOption; label: string }[] = [
  { value: 'dept_head', label: 'Department Head' },
  { value: 'asw', label: 'ASW' },
  { value: 'iqac', label: 'IQAC' },
  { value: 'treasurer', label: 'Treasurer' },
  { value: 'vc', label: 'Vice Chancellor' },
];

export function LoginPage() {
  const { login } = useUniFundStore();
  const [portalType, setPortalType] = useState<'student' | 'teacher' | 'admin'>('student');

  // Student credentials
  const [studentName, setStudentName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);

  // Teacher credentials
  const [teacherName, setTeacherName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Admin credentials
  const [adminRole, setAdminRole] = useState<AdminRoleOption>('dept_head');
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res =
        portalType === 'student'
          ? await login({ portalType: 'student', studentName, idNumber, department })
          : portalType === 'teacher'
            ? await login({ portalType: 'teacher', teacherName, department, email, password })
            : await login({
                portalType: 'admin',
                adminRole,
                email: adminIdentifier,
                password: adminPassword,
              });

      if (!res.ok) {
        setError(res.error ?? 'Unable to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-emerald-100/60 flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-md mx-auto">
        <div className="bg-white border border-emerald-200/80 rounded-2xl shadow-sm p-7 sm:p-8">
          <div className="flex items-center gap-3.5 mb-6">
            <UniversityCrest className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-emerald-800">BAUST</p>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                UniFund Tracker
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-600 mb-6">
            Budget Proposal &amp; Multi-Stage Fund Release Management System
          </p>

          {/* Role Selector Tabs: Student / Teacher / Admin */}
          <div
            className="grid grid-cols-3 gap-1 p-1 bg-emerald-50/90 border border-emerald-100 rounded-lg mb-5"
            role="tablist"
            aria-label="Portal Role"
          >
            <button
              type="button"
              role="tab"
              aria-selected={portalType === 'student'}
              onClick={() => {
                setPortalType('student');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                portalType === 'student'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-slate-600 hover:text-emerald-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Student</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalType === 'teacher'}
              onClick={() => {
                setPortalType('teacher');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                portalType === 'teacher'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-slate-600 hover:text-emerald-900'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Teacher</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalType === 'admin'}
              onClick={() => {
                setPortalType('admin');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                portalType === 'admin'
                  ? 'bg-white text-emerald-900 shadow-sm'
                  : 'text-slate-600 hover:text-emerald-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                {error}
              </div>
            )}

            {portalType === 'student' && (
              <>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-student-name"
                  >
                    Unique Student Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-student-name"
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-student-id"
                  >
                    BAUST ID Number
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-student-id"
                      type="text"
                      required
                      value={idNumber}
                      onChange={(e) => setIdNumber(e.target.value)}
                      placeholder="e.g., 220101045"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-student-dept"
                  >
                    Department
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <select
                      id="login-student-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    >
                      {DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {portalType === 'teacher' && (
              <>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-teacher-name"
                  >
                    Teacher Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-teacher-name"
                      type="text"
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="Enter your name (optional if existing email)"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-email"
                  >
                    University Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="teacher@baust.edu.bd"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-teacher-dept"
                  >
                    Department
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <select
                      id="login-teacher-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    >
                      {DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-password"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>
              </>
            )}

            {portalType === 'admin' && (
              <>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-admin-role"
                  >
                    Admin Role / Designation
                  </label>
                  <div className="relative">
                    <ShieldCheck className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <select
                      id="login-admin-role"
                      value={adminRole}
                      onChange={(e) => setAdminRole(e.target.value as AdminRoleOption)}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    >
                      {ADMIN_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-admin-id"
                  >
                    Admin Email or Name
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-admin-id"
                      type="text"
                      required
                      value={adminIdentifier}
                      onChange={(e) => setAdminIdentifier(e.target.value)}
                      placeholder="e.g., head@baust.edu.bd or name"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                    htmlFor="login-admin-password"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-admin-password"
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors shadow-sm cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Signing in...'
                  : portalType === 'student'
                    ? 'Login to Student Portal'
                    : portalType === 'teacher'
                      ? 'Login to Teacher Portal'
                      : 'Login to Admin Portal'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
