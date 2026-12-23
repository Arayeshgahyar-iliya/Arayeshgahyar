import React from 'react';

/**
 * Small shared UI primitives (see .ay-* classes in src/index.css).
 * Keep new screens on these so buttons, empty and loading states stay
 * consistent across the public site and all panels. Plain React + Tailwind
 * only, so the project keeps working in Google AI Studio.
 */

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="ay-empty" role="status">
      <span
        className="material-symbols-outlined text-[36px] text-on-surface-variant"
        aria-hidden="true"
      >
        {icon}
      </span>
      <p className="font-title text-title-md text-pearl">{title}</p>
      {description && <p className="ay-muted max-w-md">{description}</p>}
      {action}
    </div>
  );
}

export function LoadingState({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={label}>
      <div className="ay-skeleton h-24" />
      <div className="ay-skeleton h-40" />
      <p className="ay-muted text-center">{label}</p>
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="ay-section-title">{title}</h2>
        {description && <p className="ay-muted mt-1">{description}</p>}
      </div>
      {action}
    </div>
  );
}
