interface VerifiedBadgeProps {
  compact?: boolean;
  className?: string;
}

export function VerifiedBadge({ compact = false, className = '' }: VerifiedBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface/85 backdrop-blur-md border border-primary/50 text-primary whitespace-nowrap shrink-0 ${className}`}
    >
      <span className="material-symbols-outlined text-label-md" aria-hidden="true">
        check_circle
      </span>
      <span className="font-label text-label-sm">
        {compact ? 'تأییدشده' : 'آرایشگاه تأییدشده'}
      </span>
    </span>
  );
}
