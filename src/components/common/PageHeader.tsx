import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

interface Props {
  title: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, className }: Props) {
  return (
    <div className={cn("mb-5 flex items-start justify-between gap-4 animate-fade-in", className)}>
      <div className="min-w-0">
        <h1 className="truncate text-[22px] font-semibold tracking-tight text-fg">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-fg-subtle">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}