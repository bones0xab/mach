import type { Bias, Confidence } from '../../types/marketStructure';
import { TrendingUp, TrendingDown, Minus, ShieldAlert } from 'lucide-react';

interface Props {
  bias: Bias;
  confidence: Confidence;
  currentPrice: number;
  instrumentLabel: string;
  color: string;
  analyzedAt: string;
}

const BIAS_CONFIG: Record<Bias, { label: string; cls: string; Icon: typeof TrendingUp }> = {
  bullish: { label: 'Bullish', cls: 'bias--bullish', Icon: TrendingUp },
  bearish: { label: 'Bearish', cls: 'bias--bearish', Icon: TrendingDown },
  ranging: { label: 'Ranging', cls: 'bias--ranging', Icon: Minus },
};

const CONF_CONFIG: Record<Confidence, { label: string; cls: string }> = {
  high:   { label: 'High Confidence',   cls: 'conf--high' },
  medium: { label: 'Medium Confidence', cls: 'conf--medium' },
  low:    { label: 'Low Confidence',    cls: 'conf--low' },
};

export function BiasCard({ bias, confidence, currentPrice, instrumentLabel, color, analyzedAt }: Props) {
  const { label, cls, Icon } = BIAS_CONFIG[bias];
  const conf = CONF_CONFIG[confidence];

  const ago = Math.round((Date.now() - new Date(analyzedAt).getTime()) / 1000);
  const agoStr = ago < 60 ? `${ago}s ago` : `${Math.round(ago / 60)}m ago`;

  return (
    <div className="bias-card">
      <div className="bias-card__top">
        <div className="bias-card__inst" style={{ color }}>
          {instrumentLabel}
        </div>
        <div className="bias-card__time">{agoStr}</div>
      </div>

      <div className="bias-card__main">
        <div className="bias-card__price">{currentPrice.toFixed(2)}</div>
        <div className={`bias-badge ${cls}`}>
          <Icon size={16} />
          {label}
        </div>
      </div>

      <div className="bias-card__footer">
        <span className={`conf-badge ${conf.cls}`}>
          <ShieldAlert size={11} />
          {conf.label}
        </span>
        <span className="bias-card__disclaimer">Not financial advice</span>
      </div>
    </div>
  );
}
