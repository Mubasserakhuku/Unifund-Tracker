import { useMemo, useState } from 'react';
import { Bell, CheckCheck, ChevronRight } from 'lucide-react';
import { useUniFundStore } from '../store/useUniFundStore';
import { formatDateTime, formatRelativeTime } from '../utils/format';

interface NotificationsPageProps {
  onOpenProposal: (proposalId: string) => void;
}

export function NotificationsPage({ onOpenProposal }: NotificationsPageProps) {
  const { currentUser, notifications, markNotificationRead, markAllNotificationsRead } =
    useUniFundStore();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    return notifications
      .filter((n) => n.user_id === currentUser.user_id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [notifications, currentUser]);

  const unreadCount = userNotifications.filter((n) => !n.is_read).length;
  const visibleNotifications =
    filter === 'unread' ? userNotifications.filter((n) => !n.is_read) : userNotifications;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Notifications</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time workflow alerts for {currentUser?.name} ({unreadCount} unread)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-emerald-50 border border-emerald-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                filter === 'all'
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-emerald-900'
              }`}
            >
              All ({userNotifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                filter === 'unread'
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-slate-600 hover:text-emerald-900'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-emerald-200/70 rounded-xl overflow-hidden">
        {visibleNotifications.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <Bell className="w-8 h-8 text-emerald-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-700">
              {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Workflow actions across proposals will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-emerald-100/70">
            {visibleNotifications.map((notif) => (
              <button
                key={notif.notification_id}
                type="button"
                onClick={() => {
                  markNotificationRead(notif.notification_id);
                  onOpenProposal(notif.proposal_id);
                }}
                className={`w-full text-left px-5 py-4 flex items-start justify-between gap-4 transition-colors hover:bg-emerald-50/40 ${
                  !notif.is_read ? 'bg-emerald-50/50' : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full mt-2 shrink-0 ${
                      !notif.is_read ? 'bg-emerald-700' : 'bg-slate-300'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-mono font-semibold text-emerald-900">
                        {notif.proposal_id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(notif.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(notif.created_at)}</span>
                      {!notif.is_read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-800">Unread</span>
                        </>
                      )}
                    </div>
                    <p
                      className={`text-sm leading-relaxed ${
                        !notif.is_read ? 'font-medium text-slate-900' : 'text-slate-700'
                      }`}
                    >
                      {notif.message}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
