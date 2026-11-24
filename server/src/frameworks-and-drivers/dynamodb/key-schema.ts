/**
 * Layer 4 (Frameworks & Drivers): Single-table DynamoDB key schema (PK, SK, GSI1PK, GSI1SK).
 */
export const DDB_GSI1_NAME = 'GSI1';

export const DynamoKeys = {
  userByEmail: (email: string) => ({
    PK: `USER#${email.toLowerCase()}`,
    SK: 'PROFILE',
  }),
  userIdGsi: (userId: string) => ({
    GSI1PK: `USER_ID#${userId}`,
    GSI1SK: 'PROFILE',
  }),
  otpByEmail: (email: string) => ({
    PK: `OTP#${email.toLowerCase()}`,
    SK: 'CODE',
  }),
  mediaById: (mediaId: string) => ({
    PK: `MEDIA#${mediaId}`,
    SK: 'ITEM',
  }),
  roomByGroupId: (groupId: string) => ({
    PK: `ROOM#${groupId}`,
    SK: 'STATE',
  }),
  inviteCodeGsi: (inviteCode: string) => ({
    GSI1PK: `INVITE#${inviteCode.toUpperCase()}`,
    GSI1SK: 'ROOM',
  }),
  messageByGroup: (groupId: string, createdAt: string, messageId: string) => ({
    PK: `ROOM#${groupId}`,
    SK: `MSG#${createdAt}#${messageId}`,
  }),
  clientMessageGsi: (clientMessageId: string) => ({
    GSI1PK: `CLIENT_MSG#${clientMessageId}`,
    GSI1SK: 'MSG',
  }),
  connectionById: (connectionId: string) => ({
    PK: `CONN#${connectionId}`,
    SK: 'META',
  }),
  groupConnectionGsi: (groupId: string | null, connectionId: string) => ({
    GSI1PK: groupId ? `GROUP_CONN#${groupId}` : 'GROUP_CONN#UNASSIGNED',
    GSI1SK: `CONN#${connectionId}`,
  }),
};
