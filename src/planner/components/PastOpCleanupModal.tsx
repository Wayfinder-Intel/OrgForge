import { useState } from 'react';
import { CalendarClock, Trash2, X } from 'lucide-react';
import type { PlannerEvent } from '../types/planner';
import { PAST_OP_CLEANUP_HOURS } from '../utils/opTiming';

interface PastOpCleanupModalProps {
  events: PlannerEvent[];
  onDelete: (eventId: string, notifyAll: boolean) => void;
  onKeep: (eventId: string) => void;
  onDismissAll: () => void;
}

function formatPastAge(iso: string): string {
  const startMs = new Date(iso).getTime();
  if (!Number.isFinite(startMs)) return '';
  const diffHrs = Math.max(1, Math.floor((Date.now() - startMs) / (60 * 60 * 1000)));
  if (diffHrs < 48) return `${diffHrs}h past start`;
  const days = Math.floor(diffHrs / 24);
  return `${days}d past start`;
}

function formatScheduledLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PastOpCleanupModal({
  events,
  onDelete,
  onKeep,
  onDismissAll,
}: PastOpCleanupModalProps) {
  // Past-due ops default to NOT pinging signed-up users & Discord
  const [notifyAll, setNotifyAll] = useState(false);

  if (events.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Clean up past operations"
      onClick={onDismissAll}
    >
      <div
        className="ref-panel max-h-[88vh] w-full max-w-lg overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ref-strip">
          <span className="flex items-center gap-2">
            <CalendarClock className="h-3.5 w-3.5 text-[#F2A679]" />
            // PAST OP CLEANUP · {events.length} COMPLETED
          </span>
          <button
            type="button"
            onClick={onDismissAll}
            aria-label="Close"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-[#C4CBD6]">
            {events.length === 1
              ? `An op you hosted is more than ${PAST_OP_CLEANUP_HOURS} hours past its scheduled start time. Would you like to delete it from the planner?`
              : `You have ${events.length} ops that are more than ${PAST_OP_CLEANUP_HOURS} hours past their scheduled start time. Would you like to clean them up?`}
          </p>

          <div className="space-y-2.5">
            {events.map((evt) => (
              <div
                key={evt.id}
                className="rounded-[2px] border border-[#3B4352]/70 bg-[#14161B] p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-semibold tracking-wider text-[#ECEEF2] uppercase">
                        {evt.title}
                      </span>
                      <span className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#1D2027] px-1.5 py-0.5 text-[9px] text-[#B8C0CC] uppercase">
                        {evt.opType}
                      </span>
                    </div>
                    <div className="font-mono-tech mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#8B929E]">
                      <span>{formatScheduledLocal(evt.startTimeUtc)}</span>
                      <span className="text-[#525D70]">·</span>
                      <span className="text-[#F2A679]">{formatPastAge(evt.startTimeUtc)}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onKeep(evt.id)}
                    className="ref-btn-steel font-mono-tech px-3 py-1.5 text-[10px] uppercase"
                  >
                    Keep Op
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(evt.id, notifyAll)}
                    className="ref-btn-crimson font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete Op
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Ping toggle — OFF by default for past-due ops */}
          <div className="flex items-center justify-between gap-3 rounded-[2px] border border-[#2B323E] bg-[#121419] px-3 py-2.5">
            <div>
              <div className="font-mono-tech text-[10px] font-semibold text-[#D3D8E0] uppercase">
                Ping all signed-up users &amp; Discord
              </div>
              <div className="font-mono-tech text-[9px] text-[#8B929E]">
                Defaulted OFF because the op is past its scheduled time
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifyAll}
              onClick={() => setNotifyAll((v) => !v)}
              className={`font-mono-tech shrink-0 rounded-[2px] border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                notifyAll
                  ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                  : 'border-[#3B4352] bg-[#1D2027] text-[#8B929E]'
              }`}
            >
              {notifyAll ? 'ON' : 'OFF'}
            </button>
          </div>

          {events.length > 1 && (
            <div className="flex justify-end border-t border-[#262C36] pt-3">
              <button
                type="button"
                onClick={onDismissAll}
                className="ref-btn-steel font-mono-tech px-3.5 py-1.5 text-[10px] uppercase"
              >
                Decide Later
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
