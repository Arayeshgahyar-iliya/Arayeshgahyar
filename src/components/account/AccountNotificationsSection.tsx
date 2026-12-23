import { toFaDigits } from '../../data/mockData';
import { formatJalaliDateTime, type NotificationItem } from '../../lib/api';

export interface AccountNotificationsSectionProps {
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markingAllRead: boolean;
  markNotificationRead: (id: string) => Promise<void>;
  handleMarkAllRead: () => Promise<void>;
}

export function AccountNotificationsSection({
  notifications,
  unreadNotificationCount,
  markingAllRead,
  markNotificationRead,
  handleMarkAllRead,
}: AccountNotificationsSectionProps) {
  return (
          <section className="flex flex-col gap-3">
            {unreadNotificationCount > 0 && (
              <div className="flex items-center justify-between gap-2 flex-wrap bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3">
                <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                  {toFaDigits(unreadNotificationCount)} اعلان خوانده‌نشده دارید.
                </span>
                <button
                  type="button"
                  disabled={markingAllRead}
                  onClick={() => void handleMarkAllRead()}
                  className="btn-press min-h-[40px] px-4 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm disabled:opacity-50"
                >
                  {markingAllRead ? 'در حال ثبت...' : 'علامت‌گذاری همه به‌عنوان خوانده‌شده'}
                </button>
              </div>
            )}
            {notifications.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                اعلانی وجود ندارد.
              </div>
            ) : (
              notifications.map((n) => (
                <article
                  key={n.id}
                  className={`bg-surface-container border rounded-2xl p-4 flex items-center justify-between gap-3 ${
                    n.status === 'read' ? 'border-outline-variant' : 'border-primary/50'
                  }`}
                >
                  <div>
                    <h3 className="font-title text-title-md text-pearl">{n.title}</h3>
                    <p className="font-body text-body-md text-on-surface-variant">{n.body}</p>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {formatJalaliDateTime(n.created_at)}
                    </span>
                  </div>
                  {n.status !== 'read' && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="btn-press min-h-[36px] px-3.5 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
                    >
                      خواندم
                    </button>
                  )}
                </article>
              ))
            )}
          </section>
  );
}
