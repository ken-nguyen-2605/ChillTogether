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
}

export class QueueItem {
  public readonly id: string;
  public readonly groupId: string;
  public readonly mediaId: string;
  public readonly title: string;
  public readonly requesterId: string;
  public readonly position: number;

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
  }

  /** Normalizes a queue to contiguous zero-based positions sorted ascending. */
  public static normalizeOrder(items: readonly QueueItem[]): QueueItem[] {
    return [...items]
      .sort((a, b) => a.position - b.position)
      .map(
        (item, index) =>
          new QueueItem({
            id: item.id,
            groupId: item.groupId,
            mediaId: item.mediaId,
            title: item.title,
            requesterId: item.requesterId,
            position: index,
          }),
      );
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
    return next.map(
      (item, index) =>
        new QueueItem({
          id: item.id,
          groupId: item.groupId,
          mediaId: item.mediaId,
          title: item.title,
          requesterId: item.requesterId,
          position: index,
        }),
    );
  }
}
