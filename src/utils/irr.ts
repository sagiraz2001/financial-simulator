/**
 * Computes annualized IRR (%) from a monthly cash flow series (index 0 = month 0).
 * Uses overflow/underflow-safe NPV scaling for negative rates and dynamic bracketing
 * down to -99%/mo and up to +500%/mo.
 * Returns -100 on total capital wipeout (negative outflows with zero positive inflows).
 * Guaranteed finite output (never NaN or Infinity).
 */
export function calculateAnnualizedIRR(monthlyCashFlows: number[]): number {
  if (monthlyCashFlows.length < 2) return 0;

  let hasPositive = false;
  let hasNegative = false;
  for (const cf of monthlyCashFlows) {
    if (cf > 0.01) hasPositive = true;
    if (cf < -0.01) hasNegative = true;
  }
  if (!hasNegative) return 0;
  if (!hasPositive) return -100;

  const T = monthlyCashFlows.length - 1;

  // For r >= 0: sum(cf[t] / (1+r)^t).
  // For r < 0: multiply by (1+r)^T => sum(cf[t] * (1+r)^(T-t)), same roots & sign, no 0-denom blowup.
  const npv = (r: number): number => {
    const base = 1 + r;
    if (base <= 1e-9) {
      return monthlyCashFlows[T] >= 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    }
    let sum = 0;
    if (r >= 0) {
      let denom = 1;
      for (let t = 0; t <= T; t++) {
        if (t > 0) denom *= base;
        if (!Number.isFinite(denom) || denom > 1e300) break;
        sum += monthlyCashFlows[t] / denom;
      }
    } else {
      let factor = 1;
      for (let t = T; t >= 0; t--) {
        if (t < T) factor *= base;
        sum += monthlyCashFlows[t] * factor;
      }
    }
    return sum;
  };

  const lowSteps = [-0.075, -0.25, -0.6, -0.95, -0.99];
  const highSteps = [0.15, 0.5, 1.5, 5.0, 15.0, 50.0, 200.0, 1000.0];

  let low = lowSteps[0];
  let high = highSteps[0];
  let npvLow = npv(low);
  let npvHigh = npv(high);

  if (npvLow * npvHigh > 0) {
    let found = false;
    for (let li = 0; li < lowSteps.length && !found; li++) {
      const l = lowSteps[li];
      const nl = npv(l);
      for (let hi = 0; hi < highSteps.length; hi++) {
        const h = highSteps[hi];
        const nh = npv(h);
        if (Number.isFinite(nl) && Number.isFinite(nh) && nl * nh <= 0) {
          low = l;
          high = h;
          npvLow = nl;
          npvHigh = nh;
          found = true;
          break;
        }
      }
    }
    if (!found) {
      // Total or near-total wipeout beyond -99%/mo bracket
      if (npv(lowSteps[lowSteps.length - 1]) < 0 && npv(highSteps[highSteps.length - 1]) < 0) {
        return -100;
      }
      return 0;
    }
  }

  for (let i = 0; i < 90; i++) {
    const mid = (low + high) / 2;
    const npvMid = npv(mid);
    if (!Number.isFinite(npvMid) || Math.abs(npvMid) < 1e-4) {
      const ann = (Math.pow(1 + mid, 12) - 1) * 100;
      return Number.isFinite(ann) ? Math.max(-100, ann) : 0;
    }
    if (npvLow * npvMid <= 0) {
      high = mid;
      npvHigh = npvMid;
    } else {
      low = mid;
      npvLow = npvMid;
    }
  }

  const finalMonthly = (low + high) / 2;
  const ann = (Math.pow(1 + finalMonthly, 12) - 1) * 100;
  return Number.isFinite(ann) ? Math.max(-100, ann) : 0;
}
