import { ArrowRight, CheckCircle2, Clock, Hammer, UserCheck } from 'lucide-react';
import type { OrderStatus } from '../types/ops';

export const ORDER_STAGES: OrderStatus[] = ['Queued', 'Claimed', 'Crafted', 'Delivered'];

const STAGE_STYLES: Record<
  OrderStatus,
  { badge: string; dot: string; icon: typeof Clock }
> = {
  Queued: {
    badge: 'border-slate-600/70 bg-slate-800/80 text-slate-200',
    dot: 'bg-slate-400',
    icon: Clock,
  },
  Claimed: {
    badge: 'border-sky-500/50 bg-sky-500/15 text-sky-200',
    dot: 'bg-sky-400',
    icon: UserCheck,
  },
  Crafted: {
    badge: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
    dot: 'bg-amber-400',
    icon: Hammer,
  },
  Delivered: {
    badge: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
    dot: 'bg-emerald-400',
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.badge}`}
    >
      {showIcon && <Icon className="h-3.5 w-3.5" />}
      {status}
    </span>
  );
}

export function StatusPipeline({ status }: { status: OrderStatus }) {
  const currentIdx = ORDER_STAGES.indexOf(status);

  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      {ORDER_STAGES.map((stage, idx) => {
        const isCurrent = idx === currentIdx;
        const isCompleted = idx < currentIdx;
        return (
          <div key={stage} className="flex items-center gap-1">
            <span
              className={`rounded px-1.5 py-0.5 font-medium transition ${
                isCurrent
                  ? STAGE_STYLES[stage].badge + ' border'
                  : isCompleted
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-slate-900 text-slate-500'
              }`}
            >
              {stage}
            </span>
            {idx < ORDER_STAGES.length - 1 && (
              <ArrowRight
                className={`h-3 w-3 ${
                  isCompleted ? 'text-emerald-500/70' : 'text-slate-700'
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
