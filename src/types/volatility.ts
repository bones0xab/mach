// GVI types shared between server and client
export interface GVIRow {
  date: string;
  close: number;
  volShort: number;
  volLong: number;
  blendedVol: number;
  gvi: number | null;
  regime: string;
}

export interface GVISnapshot {
  date: string;
  close: number;
  volShort: number;
  volLong: number;
  blendedVol: number;
  gvi: number;
  regime: string;
  regimeDistribution: Record<string, number>;
  series: GVIRow[];
}
