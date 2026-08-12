import type { SentimentLabel } from '../types/calendar';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface Props {
  sentiment: SentimentLabel;
  size?: 'sm' | 'md' | 'lg';
}

const CONFIG: Record<SentimentLabel, { label: string; className: string; Icon: typeof TrendingUp }> = {
  positive: { label: 'Positive', className: 'badge--positive', Icon: TrendingUp },
  neutral:  { label: 'Neutral',  className: 'badge--neutral',  Icon: Minus },
  negative: { label: 'Negative', className: 'badge--negative', Icon: TrendingDown },
};

export function SentimentBadge({ sentiment, size = 'sm' }: Props) {
  const { label, className, Icon } = CONFIG[sentiment];
  return (
    <span className={`sentiment-badge ${className} sentiment-badge--${size}`}>
      <Icon size={size === 'lg' ? 16 : 12} />
      {label}
    </span>
  );
}
