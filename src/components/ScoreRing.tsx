import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface ScoreRingProps {
  score: number;
  size?: number;
  strokeWidth?: number;
}

export function ScoreRing({ score, size = 76, strokeWidth = 6 }: ScoreRingProps) {
  const prefersReducedMotion = useReducedMotion();
  const [displayScore, setDisplayScore] = useState(prefersReducedMotion ? score : 0);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const targetOffset = circumference - (clampedScore / 100) * circumference;

  useEffect(() => {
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
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(eased * clampedScore));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    setDisplayScore(0);
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [clampedScore, prefersReducedMotion]);

  let strokeColorClass = 'text-emerald-600 dark:text-emerald-400';
  let valueColorClass = 'text-emerald-700 dark:text-emerald-400';
  if (clampedScore < 45) {
    strokeColorClass = 'text-red-600 dark:text-red-400';
    valueColorClass = 'text-red-700 dark:text-red-400';
  } else if (clampedScore < 70) {
    strokeColorClass = 'text-orange-600 dark:text-orange-400';
    valueColorClass = 'text-orange-700 dark:text-orange-400';
  } else if (clampedScore < 90) {
    strokeColorClass = 'text-amber-600 dark:text-amber-400';
    valueColorClass = 'text-amber-700 dark:text-amber-400';
  }

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Quality score ${clampedScore} out of 100`}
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
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-display font-mono-tabular text-xl font-bold leading-none ${valueColorClass}`}>
          {displayScore}
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
          / 100
        </span>
      </div>
    </div>
  );
}
