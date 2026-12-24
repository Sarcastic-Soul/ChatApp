// What the backend sends, over REST and the socket. Ids arrive as strings
// and dates as ISO strings.

import type { Socket } from "socket.io-client";

// The profile fields the server shares about a user. Login, sign-up and
// /api/auth/me return exactly these for the logged-in user.
export interface PublicUser {
    _id: string;
    fullName: string;
    username: string;
    profilePic: string;
    isPublic: boolean;
}

export type AuthUser = PublicUser;

// A full user record, from /api/users and /api/users/:username
export interface User extends PublicUser {
    createdAt: string;
    updatedAt: string;
}

// A group member as the group details page loads it
export type GroupMember = Pick<PublicUser, "_id" | "fullName" | "username" | "profilePic">;

// One entry of GET /api/users/conversations. A one-on-one chat carries the
// other person's profile and a group its name and members, so most fields
// only exist for one kind. A chat opened from "New chat" has no messages
// yet and uses the other person's id as its _id until the first message.
export interface Conversation {
    _id: string;
    isGroupChat: boolean;
    profilePic?: string;
    updatedAt?: string;
    // One-on-one chats
    participantId?: string;
    fullName?: string;
    username?: string;
    isPublic?: boolean;
    // Groups
    groupName?: string;
    groupIcon?: string;
    participants?: PublicUser[];
    admins?: string[];
    // The newest message, shown under the name in the chat list
    lastMessage?: Message | null;
    unreadCount?: number;
    // Seconds new messages live for; 0 or missing when they are kept
    disappearAfter?: number;
}

// GET /api/groups/:groupId
export interface GroupDetails {
    _id: string;
    isGroupChat: true;
    groupName: string;
    groupIcon: string;
    // Set on this page after the photo changes
    profilePic?: string;
    participants: GroupMember[];
    admins: Pick<PublicUser, "_id" | "fullName">[];
}

export type MediaType = "text" | "image" | "video" | "audio" | "file";

export interface Reaction {
    userId: string;
    reaction: string;
}

// Which chat key end-to-end ciphertext was made with. The browser removes
// it once it has decrypted the text (see utils/e2ee/chats.ts).
export interface E2eeFields {
    epoch: number;
    iv: string;
    // The attachment's MediaSecret, encrypted with the chat key of `epoch`
    media?: { epoch: number; iv: string; data: string };
}

// What opens an end-to-end encrypted attachment. The file on the media
// host is ciphertext; this travels inside the encrypted message.
export interface MediaSecret {
    key: string;
    iv: string;
    // The real type of the file, e.g. image/jpeg
    mime: string;
    width?: number;
    height?: number;
    // A tiny blurred image, or a video's first frame, as a data: URL
    preview?: string;
}

// Set in the browser on text it decrypted, or failed to
interface Decrypted {
    e2ee?: E2eeFields;
    // The text was end-to-end encrypted and has been decrypted here
    endToEnd?: boolean;
    // This browser has no key for it
    undecryptable?: boolean;
    // The attachment was encrypted, and this is what opens it
    media?: MediaSecret;
    // The attachment was encrypted and this browser has no key for it
    mediaLocked?: boolean;
}

// The message a reply quotes
export interface QuotedMessage extends Decrypted {
    _id: string;
    message: string;
    mediaType: MediaType;
    mediaUrl: string | null;
    senderId: string;
}

export interface Message extends Decrypted {
    _id: string;
    // The sender's profile on messages sent or changed live, only the id on
    // messages loaded from history
    senderId: string | PublicUser;
    // The conversation id
    receiverId: string;
    message: string;
    mediaUrl: string | null;
    mediaType: MediaType;
    status: "sent" | "read";
    isEdited: boolean;
    isDeleted: boolean;
    isCall: boolean;
    isForwarded: boolean;
    isSystem: boolean;
    replyTo: QuotedMessage | null;
    reactions: Reaction[];
    createdAt: string;
    updatedAt: string;
    // Made by the sending browser; matches the optimistic copy to the saved one
    clientId?: string;
    // Position in the chat, set by the server
    seq?: number;
    // When a disappearing message is removed for everyone
    expiresAt?: string;
    // Set in the browser while the message waits in the outbox
    pending?: boolean;
    // Set in the browser, so a message that just arrived shakes once
    shouldShake?: boolean;
}

// GET /api/messages/search
export interface SearchResult {
    _id: string;
    conversationId: string;
    message: string;
    createdAt: string;
    sender: GroupMember | null;
    // Set on matches found in this browser's cache, where the sender may be a bare id
    senderId?: string;
}

// Every error response looks like this
export interface ApiError {
    error?: string;
}

export type CallType = "audio" | "video";

// Everything up to upToSeq was read (missing on chats with no numbers yet)
export interface ReadReceipt {
    conversationId: string;
    userId: string;
    upToSeq?: number;
}

export interface TypingEvent {
    conversationId: string;
    userId: string;
}

interface TypingPayload {
    conversationId: string;
    receiverId?: string;
    isGroupChat: boolean;
}

// Which tab of which user a call event came from
export interface CallTab {
    userId: string;
    tabId: string;
}

export interface ServerToClientEvents {
    getOnlineUsers: (userIds: string[]) => void;
    newMessage: (message: Message) => void;
    messageReaction: (message: Message) => void;
    messageEdited: (message: Message) => void;
    messageDeleted: (message: Message) => void;
    messagesRead: (data: ReadReceipt) => void;
    chatTimer: (data: { conversationId: string; disappearAfter: number }) => void;
    typing: (data: TypingEvent) => void;
    stopTyping: (data: TypingEvent) => void;
    incomingCall: (
        data: {
            from: string;
            callerName: string;
            callerPic: string;
            signal: RTCSessionDescriptionInit;
            callType: CallType;
        },
        from: CallTab,
    ) => void;
    callAccepted: (signal: RTCSessionDescriptionInit, from: CallTab) => void;
    // Another tab of this user answered or declined the caller's call
    callHandled: (caller: CallTab) => void;
    callEnded: (from: CallTab) => void;
    iceCandidate: (candidate: RTCIceCandidateInit, from: CallTab) => void;
    peerVideoToggled: (isVideoOff: boolean, from: CallTab) => void;
}

// The server checks each payload against backend/validation/socketEvents.ts
// and drops it if `to` is missing. Call events go to one tab of that user
// when toTab is set, and to all their tabs when it isn't.
export interface ClientToServerEvents {
    callUser: (data: {
        userToCall: string;
        signalData: RTCSessionDescriptionInit;
        from?: string;
        callerName?: string;
        callerPic?: string;
        callType: CallType;
    }) => void;
    answerCall: (data: { to: string; toTab?: string; signal: RTCSessionDescriptionInit }) => void;
    endCall: (data: { to: string; toTab?: string }) => void;
    iceCandidate: (data: { to: string; toTab?: string; candidate: RTCIceCandidateInit }) => void;
    toggleVideo: (data: { to: string; toTab?: string; isVideoOff: boolean }) => void;
    typing: (data: TypingPayload) => void;
    stopTyping: (data: TypingPayload) => void;
    joinGroup: (groupId: string) => void;
    leaveGroup: (groupId: string) => void;
}

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
