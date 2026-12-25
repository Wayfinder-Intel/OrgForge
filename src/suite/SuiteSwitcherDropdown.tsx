import { CalendarRange, Gem, Hammer, LayoutGrid, Route, Warehouse } from 'lucide-react';
import { ORGFORGE_TOOLS, TOOL_ACCENT_STYLES, type ToolIconName } from './tools';

export function ToolIcon({
  icon,
  className,
}: {
  icon: ToolIconName;
  className?: string;
}) {
  switch (icon) {
    case 'hammer':
      return <Hammer className={className} />;
    case 'calendar-range':
      return <CalendarRange className={className} />;
    case 'warehouse':
      return <Warehouse className={className} />;
    case 'route':
      return <Route className={className} />;
    case 'gem':
      return <Gem className={className} />;
  }
}

interface SuiteSwitcherDropdownProps {
  activeToolId: 'hub' | 'production' | 'planner' | 'hangar' | 'cargo' | 'vault';
  onNavigate: (path: string) => void;
  onClose: () => void;
}

export function SuiteSwitcherDropdown({
  activeToolId,
  onNavigate,
  onClose,
}: SuiteSwitcherDropdownProps) {
  return (
    <div className="ref-panel absolute top-full left-0 z-50 mt-2 w-68 overflow-hidden shadow-2xl">
      <div className="ref-strip">
        <span>// ORGFORGE SUITE</span>
      </div>
      <div className="divide-y divide-[#262C36] bg-[#14161B]">
        {/* OrgForge Hub Home */}
        {activeToolId === 'hub' ? (
          <div className="flex items-center justify-between bg-[#1D2027]/80 px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <LayoutGrid className="h-4 w-4 text-[#9DA938]" />
              <div>
                <div className="font-display text-xs font-semibold tracking-wider text-[#ECEEF2] uppercase">
                  OrgForge Hub
                </div>
                <div className="font-mono-tech text-[9px] text-[#9DA938]">
                  ACTIVE · LAUNCHER HOME
                </div>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('/');
            }}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left transition hover:bg-[#1D2027]"
          >
            <div className="flex items-center gap-2.5">
              <LayoutGrid className="h-4 w-4 text-[#B8C0CC]" />
              <div>
                <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                  OrgForge Hub
                </div>
                <div className="font-mono-tech text-[9px] text-[#8B929E]">
                  Suite launcher &amp; org overview
                </div>
              </div>
            </div>
          </button>
        )}

        {/* Registered Tools */}
        {ORGFORGE_TOOLS.map((tool) => {
          const isActive = activeToolId === tool.id;
          const styles = TOOL_ACCENT_STYLES[tool.accent];

          if (isActive) {
            return (
              <div
                key={tool.id}
                className="flex items-center justify-between bg-[#1D2027]/80 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <ToolIcon icon={tool.icon} className={`h-4 w-4 ${styles.iconTextClass}`} />
                  <div>
                    <div className="font-display text-xs font-semibold tracking-wider text-[#ECEEF2] uppercase">
                      {tool.name}
                    </div>
                    <div className="font-mono-tech text-[9px] text-[#9DA938]">
                      ACTIVE MODULE
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                onClose();
                onNavigate(tool.path);
              }}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left transition hover:bg-[#1D2027]"
            >
              <div className="flex items-center gap-2.5">
                <ToolIcon icon={tool.icon} className={`h-4 w-4 ${styles.iconTextClass}`} />
                <div>
                  <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                    {tool.name}
                  </div>
                  <div className="font-mono-tech text-[9px] text-[#8B929E]">
                    {tool.shortDescription}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
