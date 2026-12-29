import { Progress } from '@/components/ui/progress';

export interface ProgressMeterProps {
  readonly value: number;
  readonly max: number;
  readonly label: string;
}

export function ProgressMeter({ value, max, label }: ProgressMeterProps) {
  const safeMax = Math.max(1, max);
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-label text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono tabular-nums">{`${percent}%`}</span>
      </div>
      <Progress value={percent} aria-label={label} />
    </div>
  );
}
