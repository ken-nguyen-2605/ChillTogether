/**
 * Layer 1 (Enterprise Business Rules): Zero-based collaborative song queue item.
 */

export interface QueueItemProps {
  id: string;
  groupId: string;
  mediaId: string;
  title: string;
  requesterId: string;
  position: number;
  /** Copied from the media when queued (optional for older queue rows). */
  thumbnailUrl?: string | null;
  durationMs?: number;
}

export class QueueItem {
  public readonly id: string;
  public readonly groupId: string;
  public readonly mediaId: string;
  public readonly title: string;
  public readonly requesterId: string;
  public readonly position: number;
  public readonly thumbnailUrl: string | null;
  public readonly durationMs: number;

  constructor(props: QueueItemProps) {
    if (props.position < 0 || !Number.isInteger(props.position)) {
      throw new Error("QueueItem position must be a zero-based integer.");
    }
    this.id = props.id;
    this.groupId = props.groupId;
    this.mediaId = props.mediaId;
    this.title = props.title;
    this.requesterId = props.requesterId;
    this.position = props.position;
    this.thumbnailUrl = props.thumbnailUrl ?? null;
    this.durationMs = props.durationMs ?? 0;
  }

  /** Copy of this item at another queue position. */
  public withPosition(position: number): QueueItem {
    return new QueueItem({
      id: this.id,
      groupId: this.groupId,
      mediaId: this.mediaId,
      title: this.title,
      requesterId: this.requesterId,
      position,
      thumbnailUrl: this.thumbnailUrl,
      durationMs: this.durationMs,
    });
  }

  /** Normalizes a queue to contiguous zero-based positions sorted ascending. */
  public static normalizeOrder(items: readonly QueueItem[]): QueueItem[] {
    return [...items]
      .sort((a, b) => a.position - b.position)
      .map((item, index) => item.withPosition(index));
  }

  /** Appends a new song cleanly to the end of an existing queue. */
  public static append(
    queue: readonly QueueItem[],
    props: Omit<QueueItemProps, "position">,
  ): QueueItem[] {
    const normalized = QueueItem.normalizeOrder(queue);
    return [
      ...normalized,
      new QueueItem({
        ...props,
        position: normalized.length,
      }),
    ];
  }

  public static reorder(
    queue: readonly QueueItem[],
    fromIndex: number,
    toIndex: number,
  ): QueueItem[] {
    const normalized = QueueItem.normalizeOrder(queue);
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= normalized.length ||
      toIndex >= normalized.length
    ) {
      throw new Error("Queue reorder indices are out of bounds.");
    }
    if (fromIndex === toIndex) {
      return normalized;
    }
    const next = [...normalized];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    return next.map((item, index) => item.withPosition(index));
  }
}
