import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { formatEvaluationScore, getCategoryStatus } from '../utils/evaluationScore';

interface ScoreRingProps {
  score: number | null;
  size?: number;
  strokeWidth?: number;
}

export function ScoreRing({ score, size = 86, strokeWidth = 6 }: ScoreRingProps) {
  const prefersReducedMotion = useReducedMotion();
  const isAssessed = typeof score === 'number' && Number.isFinite(score);
  const clampedScore = isAssessed ? Math.max(0, Math.min(100, score)) : 0;

  const [displayScore, setDisplayScore] = useState(
    prefersReducedMotion || !isAssessed ? clampedScore : 0,
  );

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = isAssessed
    ? circumference - (clampedScore / 100) * circumference
    : circumference;

  useEffect(() => {
    if (!isAssessed) {
      setDisplayScore(0);
      return;
    }

    if (prefersReducedMotion) {
      setDisplayScore(clampedScore);
      return;
    }

    let rafId = 0;
    const duration = 480;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(eased * clampedScore * 100) / 100);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayScore(clampedScore);
      }
    };

    setDisplayScore(0);
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [clampedScore, isAssessed, prefersReducedMotion]);

  const status = getCategoryStatus(isAssessed ? clampedScore : null);

  let strokeColorClass = 'text-slate-300 dark:text-slate-700';
  let valueColorClass = 'text-slate-600 dark:text-slate-400';

  if (status === 'strong') {
    strokeColorClass = 'text-emerald-600 dark:text-emerald-400';
    valueColorClass = 'text-emerald-700 dark:text-emerald-400';
  } else if (status === 'moderate') {
    strokeColorClass = 'text-amber-600 dark:text-amber-400';
    valueColorClass = 'text-amber-800 dark:text-amber-300';
  } else if (status === 'low') {
    strokeColorClass = 'text-red-600 dark:text-red-400';
    valueColorClass = 'text-red-700 dark:text-red-400';
  }

  const formattedLabel = isAssessed
    ? `AI Evaluation Score ${formatEvaluationScore(clampedScore)} out of 100`
    : 'AI Evaluation Score awaiting analysis';

  return (
    <div
      role="img"
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={formattedLabel}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        {isAssessed && (
          <motion.circle
            key={clampedScore}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{
              strokeDashoffset: prefersReducedMotion ? targetOffset : circumference,
            }}
            animate={{ strokeDashoffset: targetOffset }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.55, ease: [0.16, 1, 0.3, 1] }
            }
            className={strokeColorClass}
          />
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-display font-mono-tabular font-bold leading-none ${
            isAssessed ? 'text-[15px]' : 'text-sm'
          } ${valueColorClass}`}
        >
          {isAssessed ? displayScore.toFixed(2) : '--'}
        </span>
        <span className="mt-1 text-[10px] font-medium text-slate-600 dark:text-slate-400">
          {isAssessed ? '/ 100' : 'Awaiting'}
        </span>
      </div>
    </div>
  );
}
