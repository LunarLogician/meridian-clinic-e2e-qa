import React from 'react';

interface EmptyStateProps {
  icon: React.ComponentType<{className?: string}>;
  title: string;
  text: string;
  action?: {label: string; onClick: () => void};
  testId?: string;
}

/** The same friendly "nothing here yet" box on every page (e.g. TC-11, TC-19). */
export function EmptyState({icon: Icon, title, text, action, testId}: EmptyStateProps) {
  return (
    <div className="card px-6 py-14 text-center" data-testid={testId}>
      <div className="blob-2 mx-auto flex h-16 w-16 items-center justify-center bg-[#E6D5C0] text-teal-800">
        <Icon className="h-7 w-7" aria-hidden="true" />
      </div>
      <p className="mt-5 font-serif text-2xl text-slate-900">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{text}</p>
      <p className="hand-note mt-3 text-teal-500">nothing here just yet</p>
      {action && (
        <div>
        <button type="button" onClick={action.onClick} className="btn-primary mt-5 cursor-pointer">
          {action.label}
        </button>
        </div>
      )}
    </div>
  );
}
