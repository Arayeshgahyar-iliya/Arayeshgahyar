interface VerifiedBadgeProps {
  compact?: boolean;
  className?: string;
}

export function VerifiedBadge({ compact = false, className = '' }: VerifiedBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#071116]/90 backdrop-blur-md border border-[#E5C158]/60 text-[#E5C158] shadow-[0_2px_10px_rgba(212,175,55,0.18)] whitespace-nowrap shrink-0 ${className}`}
    >
      <span className="material-symbols-outlined text-label-md text-[#D4AF37]" aria-hidden="true">
        verified
      </span>
      <span className="font-label text-label-sm font-semibold">
        {compact ? 'تأییدشده' : 'آرایشگاه تأییدشده'}
      </span>
    </span>
  );
}
