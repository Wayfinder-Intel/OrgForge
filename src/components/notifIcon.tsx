import {
  AlertTriangle,
  Bell,
  Bookmark,
  BookmarkCheck,
  Building2,
  CalendarRange,
  CheckCircle2,
  Hammer,
  Hand,
  ThumbsUp,
  UserPlus,
} from 'lucide-react';
import type { NotificationKind } from '../types/ops';

export function renderNotifIcon(kind: NotificationKind, className = '') {
  const base = className ? `h-3.5 w-3.5 ${className}` : 'h-3.5 w-3.5';
  switch (kind) {
    case 'order_claimed':
      return <Hand className={`${base} text-[#C86428]`} />;
    case 'order_crafted':
      return <Hammer className={`${base} text-[#9DA938]`} />;
    case 'order_delivered':
      return <CheckCircle2 className={`${base} text-[#9DA938]`} />;
    case 'delivery_confirmed':
      return <ThumbsUp className={`${base} text-[#DCE67A]`} />;
    case 'wishlist_unlocked':
      return <BookmarkCheck className={`${base} text-[#DCE67A]`} />;
    case 'order_wishlisted':
      return <Bookmark className={`${base} text-[#F2A679]`} />;
    case 'member_joined':
      return <UserPlus className={`${base} text-[#89A7C7]`} />;
    case 'admin_user_signup':
      return <UserPlus className={`${base} text-[#89A7C7]`} />;
    case 'admin_org_created':
      return <Building2 className={`${base} text-[#F2A679]`} />;
    case 'planner_displaced':
      return <AlertTriangle className={`${base} text-[#C86428]`} />;
    case 'op_update':
      return <CalendarRange className={`${base} text-[#9DA938]`} />;
    default: {
      const _exhaustive: never = kind;
      void _exhaustive;
      return <Bell className={`${base} text-[#8B929E]`} />;
    }
  }
}
