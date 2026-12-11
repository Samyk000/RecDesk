import type { ReactNode } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { Input } from "../ui/input";
import { cn } from "../../lib/utils";

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
  icon?: ReactNode;
}

export function SearchInput({ value, onChange, placeholder, className, icon }: Props) {
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle">
        {icon ?? <MagnifyingGlass className="h-4 w-4" />}
      </span>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-9"
      />
    </div>
  );
}