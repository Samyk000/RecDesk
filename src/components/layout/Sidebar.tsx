import { NavLink } from "react-router-dom";
import {
  Building,
  Briefcase,
  CalendarBlank,
  IdentificationCard,
  SquaresFour,
  Gear,
  BookmarksSimple,
} from "@phosphor-icons/react";
import { cn } from "../../lib/utils";
import { SidebarInterviews } from "./SidebarInterviews";
import { SidebarSubmissions } from "./SidebarSubmissions";

const navItems = [
  { to: "/", label: "Dashboard", icon: SquaresFour, end: true },
  { to: "/jobs", label: "Jobs", icon: Briefcase },
  { to: "/candidates", label: "Candidates", icon: IdentificationCard },
  { to: "/clients", label: "Clients", icon: Building },
  { to: "/calendar", label: "Calendar", icon: CalendarBlank },
  { to: "/pipeline", label: "Pipeline", icon: BookmarksSimple },
];

export function Sidebar() {
  return (
    <aside className="my-2 ml-2 flex h-[calc(100%-1rem)] w-[218px] shrink-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-bg-sidebar shadow-raise">
      {/* Workspace Identity */}
      <div className="flex shrink-0 items-center gap-2.5 border-b border-border/60 px-3.5 py-3">
        <img
          src="/app-icon.png"
          alt="RecDesk"
          className="h-7 w-7 rounded-full object-cover shadow-2xs ring-1 ring-border/70"
        />
        <div className="min-w-0 leading-tight">
          <p className="truncate font-display text-[13.5px] font-semibold tracking-tight text-fg">
            RecDesk
          </p>
          <p className="truncate text-[10.5px] text-fg-subtle">Recruiting Desk</p>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="shrink-0 space-y-0.5 px-2.5 pt-1.5">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 cursor-pointer",
                isActive
                  ? "bg-surface-hover text-fg font-semibold"
                  : "text-fg-muted hover:bg-surface-hover/65 hover:text-fg active:bg-surface-active",
              )
            }
          >
            <item.icon className="h-[17px] w-[17px] shrink-0 text-fg-muted group-hover:text-fg transition-colors" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Activity Group */}
      <div className="mt-3 px-4 pb-1">
        <p className="text-[11px] font-medium text-fg-subtle">Activity</p>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1.5 px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SidebarSubmissions />
        <SidebarInterviews />
      </div>

      {/* Bottom Settings */}
      <div className="mt-auto shrink-0 border-t border-border/60 p-2.5">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            cn(
              "group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150 cursor-pointer",
              isActive
                ? "bg-surface-hover text-fg font-semibold"
                : "text-fg-muted hover:bg-surface-hover/65 hover:text-fg active:bg-surface-active",
            )
          }
        >
          <Gear className="h-[17px] w-[17px] shrink-0 text-fg-muted group-hover:text-fg transition-colors" />
          <span>Settings</span>
        </NavLink>
      </div>
    </aside>
  );
}
