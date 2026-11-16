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
      throw new Error('QueueItem position must be a zero-based integer.');
    }
    this.id = props.id;
    this.groupId = props.groupId;
    this.mediaId = props.mediaId;
    this.title = props.title;
    this.requesterId = props.requesterId;
    this.position = props.position;
  }
}
