"use client";

import { IconHome, IconDemos, IconAnalytics, IconSettings } from "@/components/icons";

const NAV_ITEMS = [
  { label: "Home",      icon: <IconHome />,      active: true  },
  { label: "Demos",     icon: <IconDemos />,     active: false },
  { label: "Analytics", icon: <IconAnalytics />, active: false },
  { label: "Settings",  icon: <IconSettings />,  active: false },
] as const;

export default function Sidebar() {
  return (
    <aside className="w-56 flex-shrink-0 bg-white border-r border-gray-100 flex flex-col h-screen sticky top-0">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-brand flex items-center justify-center shadow-md">
            <span className="text-white text-sm font-bold">G</span>
          </div>
          <span className="font-bold text-ink text-[15px] tracking-tight">Guidely</span>
        </div>
      </div>

      {/* Nav items */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ label, icon, active }) => (
          <button
            key={label}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-150 text-left font-medium ${
              active
                ? "bg-brand text-white shadow-sm shadow-brand/30"
                : "text-gray-500 hover:bg-brand/8 hover:text-brand"
            }`}
          >
            {icon}
            {label}
          </button>
        ))}
      </nav>
    </aside>
  );
}
