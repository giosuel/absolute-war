/** A gate's operation: add, subtract, multiply or divide the unit count. */
export type Op = '+' | '-' | 'x' | '/';

/** Applies a gate to a unit count. */
export function apply(count: number, op: Op, value: number): number {
  const v = Math.round(value);
  switch (op) {
    case '+':
      return Math.max(0, count + v);
    case '-':
      return Math.max(0, count - v);
    case 'x':
      return count * v;
    case '/':
      return Math.floor(count / Math.max(1, v));
  }
}
