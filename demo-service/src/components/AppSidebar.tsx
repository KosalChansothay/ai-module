"use client";

import { Moon, PanelLeftClose, PanelLeftOpen, Sparkles, Sun } from "lucide-react";
import type { ServiceDef, Theme } from "@/lib/services";

interface AppSidebarProps {
  services: ServiceDef[];
  activeId: string;
  onSelect: (id: string) => void;
  theme: Theme;
  onToggleTheme: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function AppSidebar({
  services,
  activeId,
  onSelect,
  theme,
  onToggleTheme,
  collapsed,
  onToggleCollapse,
}: AppSidebarProps) {
  return (
    <aside className={`app-sidebar ${collapsed ? "is-collapsed" : ""}`}>
      <div className="app-sidebar-head">
        <div className="brand-mark" aria-hidden="true">
          <Sparkles size={17} strokeWidth={2.2} />
        </div>
        <div className="app-sidebar-identity min-w-0">
          <div className="app-sidebar-title">Homelab AI</div>
          <div className="app-sidebar-sub">Service playground</div>
        </div>
        <button
          type="button"
          className="icon-btn app-sidebar-toggle"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <div className="app-nav-label">Services</div>
      <nav className="app-nav" aria-label="Services">
        {services.map((service) => {
          const Icon = service.icon;
          const active = service.id === activeId;
          return (
            <button
              key={service.id}
              type="button"
              className={`app-nav-item ${active ? "is-active" : ""}`}
              onClick={() => onSelect(service.id)}
              aria-current={active ? "page" : undefined}
              aria-label={service.name}
              title={service.name}
            >
              <span className="app-nav-icon" aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="app-nav-text">
                <span className="app-nav-name">{service.name}</span>
                {service.status === "coming-soon" ? (
                  <span className="app-nav-badge">SOON</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="app-sidebar-foot">
        <span className="app-sidebar-sub">Local AI services</span>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Light theme" : "Dark theme"}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </aside>
  );
}
