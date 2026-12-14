import React from 'react';

interface WaveformBarsProps {
  peaks: number[];
  progress?: number; // 0..1
  height?: number;
  activeColor?: string;
  inactiveColor?: string;
  onSeek?: (ratio: number) => void;
}

export const WaveformBars: React.FC<WaveformBarsProps> = ({
  peaks,
  progress = 0,
  height = 36,
  activeColor = '#2563EB',
  inactiveColor = '#CBD5E1',
  onSeek,
}) => {
  const safePeaks = peaks && peaks.length > 0 ? peaks : Array.from({ length: 40 }, () => 0.14);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio);
  };

  return (
    <div
      role={onSeek ? 'slider' : undefined}
      aria-label={onSeek ? 'Audio waveform timeline' : undefined}
      aria-valuenow={onSeek ? Math.round(progress * 100) : undefined}
      tabIndex={onSeek ? 0 : undefined}
      onClick={handleClick}
      className={`flex items-center gap-[2px] w-full select-none ${onSeek ? 'cursor-pointer' : ''}`}
      style={{ height }}
    >
      {safePeaks.map((peak, i) => {
        const barRatio = (i + 0.5) / safePeaks.length;
        const isPassed = barRatio <= progress;
        const barHeight = Math.max(4, Math.round(Math.min(1, Math.max(0.08, peak)) * (height - 4)));
        return (
          <span
            key={i}
            className="flex-1 rounded-[1px] transition-colors duration-100"
            style={{
              height: `${barHeight}px`,
              backgroundColor: isPassed ? activeColor : inactiveColor,
            }}
          />
        );
      })}
    </div>
  );
};
