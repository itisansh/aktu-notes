export interface ActiveTransferSnapshot {
  id: string;
  label: string;
  fraction: number;
  batchCurrent?: number;
  batchTotal?: number;
  cancellable: boolean;
}

type TransferListener = (snapshot: ActiveTransferSnapshot | null) => void;

function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export class TransferProgressBus {
  private current: ActiveTransferSnapshot | null = null;
  private onCancel: (() => void) | undefined;
  private listeners = new Set<TransferListener>();

  start(
    snapshot: Omit<ActiveTransferSnapshot, 'fraction'> & { fraction?: number },
    onCancel?: () => void
  ): void {
    this.current = {
      ...snapshot,
      fraction: clampFraction(snapshot.fraction ?? 0)
    };
    this.onCancel = onCancel;
    this.emit();
  }

  update(
    fraction: number,
    partial?: Partial<Pick<ActiveTransferSnapshot, 'label' | 'batchCurrent' | 'batchTotal'>>
  ): void {
    if (!this.current) return;
    const nextFraction = clampFraction(fraction);
    const nextLabel = partial?.label !== undefined ? partial.label : this.current.label;
    const nextBatchCurrent =
      partial?.batchCurrent !== undefined ? partial.batchCurrent : this.current.batchCurrent;
    const nextBatchTotal =
      partial?.batchTotal !== undefined ? partial.batchTotal : this.current.batchTotal;

    const prevPct = Math.round(this.current.fraction * 100);
    const nextPct = Math.round(nextFraction * 100);
    const partialChanged =
      nextLabel !== this.current.label ||
      nextBatchCurrent !== this.current.batchCurrent ||
      nextBatchTotal !== this.current.batchTotal;

    if (prevPct === nextPct && !partialChanged) return;

    this.current = {
      ...this.current,
      fraction: nextFraction,
      label: nextLabel,
      batchCurrent: nextBatchCurrent,
      batchTotal: nextBatchTotal
    };
    this.emit();
  }

  finish(id?: string): void {
    if (!this.current) return;
    if (id !== undefined && this.current.id !== id) return;
    this.current = null;
    this.onCancel = undefined;
    this.emit();
  }

  cancel(): void {
    this.onCancel?.();
  }

  getSnapshot(): ActiveTransferSnapshot | null {
    return this.current;
  }

  subscribe(listener: TransferListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.current);
    }
  }
}

export const transferProgress = new TransferProgressBus();
