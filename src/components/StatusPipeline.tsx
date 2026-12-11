import { CheckCircle2, Clock, Hammer, UserCheck } from 'lucide-react';
import type { OrderStatus } from '../types/ops';

export const ORDER_STAGES: OrderStatus[] = ['Queued', 'Claimed', 'Crafted', 'Delivered'];

const STAGE_STYLES: Record<
  OrderStatus,
  { badge: string; dot: string; activeText: string; icon: typeof Clock }
> = {
  Queued: {
    badge: 'border-[#9B8F80]/35 bg-[#1B1713] text-[#C8BBA8]',
    dot: 'bg-[#9B8F80]',
    activeText: 'border-[#9B8F80]/60 bg-[#241E18] text-[#EFE9DD]',
    icon: Clock,
  },
  Claimed: {
    badge: 'border-[#EA580C]/60 bg-[#EA580C]/15 text-[#FDBA74]',
    dot: 'bg-[#F97316]',
    activeText: 'border-[#F97316] bg-[#EA580C]/20 text-[#FFEDD5]',
    icon: UserCheck,
  },
  Crafted: {
    badge: 'border-[#EAB308]/60 bg-[#EAB308]/15 text-[#FDE047]',
    dot: 'bg-[#EAB308]',
    activeText: 'border-[#EAB308] bg-[#EAB308]/20 text-[#FEF08A]',
    icon: Hammer,
  },
  Delivered: {
    badge: 'border-[#84CC16]/60 bg-[#84CC16]/15 text-[#BEF264]',
    dot: 'bg-[#A3E635]',
    activeText: 'border-[#A3E635] bg-[#84CC16]/20 text-[#D9F99D]',
    icon: CheckCircle2,
  },
};

export function StatusBadge({
  status,
  showIcon = true,
}: {
  status: OrderStatus;
  showIcon?: boolean;
}) {
  const cfg = STAGE_STYLES[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase ${cfg.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-[1px] ${cfg.dot}`} />
      {showIcon && <Icon className="h-3 w-3 opacity-85" />}
      {status}
    </span>
  );
}

export function StatusPipeline({ status }: { status: OrderStatus }) {
  const currentIdx = ORDER_STAGES.indexOf(status);

  return (
    <div className="font-mono-tech flex flex-wrap items-center gap-1 text-[10px] font-semibold tracking-wider uppercase">
      {ORDER_STAGES.map((stage, idx) => {
        const isCurrent = idx === currentIdx;
        const isCompleted = idx < currentIdx;
        return (
          <div key={stage} className="flex items-center gap-1">
            <span
              className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 transition ${
                isCurrent
                  ? STAGE_STYLES[stage].activeText
                  : isCompleted
                    ? 'border-[#84CC16]/35 bg-[#84CC16]/10 text-[#A3E635]'
                    : 'border-[#D6BD9E]/12 bg-[#0E0C0A] text-[#574E44]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-[1px] ${
                  isCurrent
                    ? STAGE_STYLES[stage].dot
                    : isCompleted
                      ? 'bg-[#A3E635]'
                      : 'bg-[#362F28]'
                }`}
              />
              {stage}
            </span>
            {idx < ORDER_STAGES.length - 1 && (
              <span
                className={`h-[2px] w-3 ${
                  isCompleted ? 'bg-[#84CC16]/60' : 'bg-[#D6BD9E]/15'
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
