import type { RawCalendarEvent } from '../types/calendar';
import { Flame, AlertTriangle, Minus } from 'lucide-react';

interface Props {
  impact: RawCalendarEvent['impact'];
}

const CONFIG = {
  High:    { label: 'High',    className: 'impact--high',    Icon: Flame },
  Medium:  { label: 'Medium',  className: 'impact--medium',  Icon: AlertTriangle },
  Low:     { label: 'Low',     className: 'impact--low',     Icon: Minus },
  Holiday: { label: 'Holiday', className: 'impact--holiday', Icon: Minus },
};

export function ImpactBadge({ impact }: Props) {
  const { label, className, Icon } = CONFIG[impact] ?? CONFIG.Low;
  return (
    <span className={`impact-badge ${className}`}>
      <Icon size={11} />
      {label}
    </span>
  );
}
