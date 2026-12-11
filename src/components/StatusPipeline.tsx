import { CheckCircle2, Clock, Hammer, UserCheck } from 'lucide-react';
import type { OrderStatus } from '../types/ops';

export const ORDER_STAGES: OrderStatus[] = ['Queued', 'Claimed', 'Crafted', 'Delivered'];

const STAGE_STYLES: Record<
  OrderStatus,
  { badge: string; dot: string; activeText: string; icon: typeof Clock }
> = {
  Queued: {
    badge: 'border-sky-200/20 bg-sky-950/35 text-sky-100/75',
    dot: 'bg-sky-200/60',
    activeText: 'text-sky-100',
    icon: Clock,
  },
  Claimed: {
    badge: 'border-sky-300/40 bg-sky-400/12 text-sky-200',
    dot: 'bg-sky-300 shadow-[0_0_6px_#7dd3fc]',
    activeText: 'text-sky-200',
    icon: UserCheck,
  },
  Crafted: {
    badge: 'border-[#FF8A3D]/45 bg-[#FF8A3D]/12 text-[#FFC196]',
    dot: 'bg-[#FF8A3D] shadow-[0_0_6px_#ff8a3d]',
    activeText: 'text-[#FFB07C]',
    icon: Hammer,
  },
  Delivered: {
    badge: 'border-teal-300/40 bg-teal-400/12 text-teal-200',
    dot: 'bg-teal-300 shadow-[0_0_6px_#5eead4]',
    activeText: 'text-teal-200',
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
      className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-normal tracking-[0.14em] uppercase ${cfg.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {showIcon && <Icon className="h-3 w-3 opacity-75" />}
      {status}
    </span>
  );
}

export function StatusPipeline({ status }: { status: OrderStatus }) {
  const currentIdx = ORDER_STAGES.indexOf(status);

  return (
    <div className="font-mono-tech flex flex-wrap items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase">
      {ORDER_STAGES.map((stage, idx) => {
        const isCurrent = idx === currentIdx;
        const isCompleted = idx < currentIdx;
        return (
          <div key={stage} className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 transition ${
                isCurrent
                  ? STAGE_STYLES[stage].activeText
                  : isCompleted
                    ? 'text-teal-300/80'
                    : 'text-sky-200/30'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isCurrent
                    ? STAGE_STYLES[stage].dot
                    : isCompleted
                      ? 'bg-teal-300/80'
                      : 'bg-sky-200/20'
                }`}
              />
              {stage}
            </span>
            {idx < ORDER_STAGES.length - 1 && (
              <span
                className={`h-px w-4 ${
                  isCompleted ? 'bg-teal-300/50' : 'bg-sky-200/15'
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
