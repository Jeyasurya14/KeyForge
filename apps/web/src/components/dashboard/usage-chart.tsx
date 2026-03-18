"use client";

import { Card } from "@keyforge/ui/components/card";

type UsagePoint = {
  day: string;
  allowed: number;
  rateLimited: number;
  invalid: number;
};

type UsageChartProps = {
  title: string;
  points: UsagePoint[];
  totals: {
    allowed: number;
    rateLimited: number;
    invalid: number;
  };
};

export function UsageChart({ title, points, totals }: UsageChartProps) {
  const maxValue = points.reduce((max, point) => {
    return Math.max(max, point.allowed + point.rateLimited + point.invalid);
  }, 1);

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">Sliding view of API verification outcomes</p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <p>Allowed: {totals.allowed}</p>
          <p>Rate limited: {totals.rateLimited}</p>
          <p>Invalid: {totals.invalid}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-7 xl:grid-cols-14">
        {points.map((point) => {
          const total = point.allowed + point.rateLimited + point.invalid;
          const allowedHeight = Math.max(4, Math.round((point.allowed / maxValue) * 100));
          const rateLimitedHeight = Math.max(0, Math.round((point.rateLimited / maxValue) * 100));
          const invalidHeight = Math.max(0, Math.round((point.invalid / maxValue) * 100));
          return (
            <div key={point.day} className="space-y-1">
              <div className="flex h-24 items-end gap-1 rounded-md bg-muted/40 px-1 py-1">
                <div className="w-2 rounded-sm bg-emerald-500/80" style={{ height: `${allowedHeight}%` }} />
                <div className="w-2 rounded-sm bg-amber-500/80" style={{ height: `${rateLimitedHeight}%` }} />
                <div className="w-2 rounded-sm bg-rose-500/80" style={{ height: `${invalidHeight}%` }} />
              </div>
              <p className="truncate text-center text-[10px] text-muted-foreground">{point.day.slice(5)}</p>
              <p className="text-center text-[10px] font-medium">{total}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
