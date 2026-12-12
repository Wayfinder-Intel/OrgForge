import { CheckCircle2, Clock, Hammer, UserCheck } from 'lucide-react';
import type { OrderStatus } from '../types/ops';

export const ORDER_STAGES: OrderStatus[] = ['Queued', 'Claimed', 'Crafted', 'Delivered'];

const STAGE_STYLES: Record<
  OrderStatus,
  { badge: string; dot: string; activeBar: string; icon: typeof Clock }
> = {
  Queued: {
    badge: 'border-[#525D70] bg-[#242933] text-[#C5CCD6]',
    dot: 'bg-[#8B929E]',
    activeBar: 'border-[#525D70] bg-[#3B4352] text-[#E6E8EC]',
    icon: Clock,
  },
  Claimed: {
    badge: 'border-[#C86428] bg-[#C86428]/18 text-[#F2A679]',
    dot: 'bg-[#C86428]',
    activeBar: 'border-[#C86428] bg-[#C86428]/25 text-[#FFD7BE]',
    icon: UserCheck,
  },
  Crafted: {
    badge: 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]',
    dot: 'bg-[#9DA938]',
    activeBar: 'border-[#9DA938] bg-[#9DA938] text-[#121316] font-bold',
    icon: Hammer,
  },
  Delivered: {
    badge: 'border-[#9DA938] bg-[#9DA938] text-[#121316]',
    dot: 'bg-[#121316]',
    activeBar: 'border-[#9DA938] bg-[#9DA938] text-[#121316] font-bold',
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
    <div className="font-mono-tech flex flex-wrap items-center gap-1 text-[10px] tracking-wider uppercase">
      {ORDER_STAGES.map((stage, idx) => {
        const isCurrent = idx === currentIdx;
        const isCompleted = idx < currentIdx;
        return (
          <div key={stage} className="flex items-center gap-1">
            <span
              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 transition ${
                isCurrent
                  ? STAGE_STYLES[stage].activeBar
                  : isCompleted
                    ? 'border-[#9DA938]/50 bg-[#9DA938]/20 text-[#C9D464]'
                    : 'border-[#3B4352]/60 bg-[#14161B] text-[#5F6673]'
              }`}
            >
              {stage}
            </span>
            {idx < ORDER_STAGES.length - 1 && (
              <span
                className={`h-[2px] w-2.5 ${
                  isCompleted ? 'bg-[#9DA938]' : 'bg-[#2C3340]'
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
