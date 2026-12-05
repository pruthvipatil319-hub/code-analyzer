export interface DiffLine {
  type: 'same' | 'add' | 'remove';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = beforeText.split(/\r?\n/);
  const b = afterText.split(/\r?\n/);

  const m = a.length;
  const n = b.length;

  // Guard against quadratic memory for very large files (> 600 lines)
  if (m * n > 360_000) {
    const fallback: DiffLine[] = [];
    a.forEach((line, idx) => fallback.push({ type: 'remove', text: line, oldLine: idx + 1 }));
    b.forEach((line, idx) => fallback.push({ type: 'add', text: line, newLine: idx + 1 }));
    return fallback;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', text: a[i], oldLine: i + 1 });
      i += 1;
    } else {
      result.push({ type: 'add', text: b[j], newLine: j + 1 });
      j += 1;
    }
  }

  while (i < m) {
    result.push({ type: 'remove', text: a[i], oldLine: i + 1 });
    i += 1;
  }
  while (j < n) {
    result.push({ type: 'add', text: b[j], newLine: j + 1 });
    j += 1;
  }

  return result;
}
