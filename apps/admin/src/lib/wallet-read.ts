/** Coordinates wallet snapshot reads so polling cannot overlap a foreground read. */
export function createWalletReadGate() {
  let pending = false;
  let sequence = 0;

  return {
    start(background: boolean): number | null {
      if (background && pending) return null;
      pending = true;
      return ++sequence;
    },
    isCurrent(token: number): boolean {
      return token === sequence;
    },
    finish(token: number): void {
      if (token === sequence) pending = false;
    },
  };
}
