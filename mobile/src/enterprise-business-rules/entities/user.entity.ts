/**
 * Layer 1 (Enterprise Business Rules): User domain entity and account invariants.
 */

export type YoutubeLandscapeChatOption =
  | 'OPTION_A_HIDE_VIDEO'
  | 'OPTION_B_AUTO_ROTATE_PORTRAIT';

export interface UserProps {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  isVerified: boolean;
  youtubeChatPreference?: YoutubeLandscapeChatOption;
  createdAt?: string;
}

export class User {
  public readonly id: string;
  public readonly username: string;
  public readonly email: string;
  public readonly avatarUrl: string | null;
  public readonly isVerified: boolean;
  public readonly youtubeChatPreference: YoutubeLandscapeChatOption;
  public readonly createdAt: string;

  constructor(props: UserProps) {
    if (!props.id.trim()) {
      throw new Error('User id is required.');
    }
    if (!props.email.includes('@')) {
      throw new Error('User email must be valid.');
    }
    this.id = props.id;
    this.username = props.username.trim() || props.email.split('@')[0];
    this.email = props.email.trim().toLowerCase();
    this.avatarUrl = props.avatarUrl ?? null;
    this.isVerified = props.isVerified;
    this.youtubeChatPreference = props.youtubeChatPreference ?? 'OPTION_B_AUTO_ROTATE_PORTRAIT';
    this.createdAt = props.createdAt ?? new Date().toISOString();
  }
}
