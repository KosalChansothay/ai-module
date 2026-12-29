"use client";

import { useCallback, useEffect, useState } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { DEFAULT_SERVICE_ID, SERVICES, type Theme } from "@/lib/services";

const THEME_STORAGE_KEY = "demo-theme";
const SIDEBAR_STORAGE_KEY = "demo-sidebar-collapsed";

export function AppShell() {
  const [theme, setTheme] = useState<Theme>("light");
  const [activeId, setActiveId] = useState<string>(DEFAULT_SERVICE_ID);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const current =
      document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    setTheme(current);
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
    } catch {
      /* storage unavailable */
    }
  }, []);

  const toggleCollapse = useCallback(() => {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => {
      const next: Theme = previous === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  const active = SERVICES.find((service) => service.id === activeId) ?? SERVICES[0];
  const ActiveComponent = active.component;

  return (
    <div className="playground-root app-shell">
      <AppSidebar
        services={SERVICES}
        activeId={active.id}
        onSelect={setActiveId}
        theme={theme}
        onToggleTheme={toggleTheme}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapse}
      />
      <main className="app-main">
        <div key={active.id} className="mx-auto w-full max-w-[1400px]">
          <ActiveComponent theme={theme} />
        </div>
      </main>
    </div>
  );
}
