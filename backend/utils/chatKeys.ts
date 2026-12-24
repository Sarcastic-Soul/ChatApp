import type { Types } from "mongoose";
import ChatKey from "../models/chatKey.model.ts";
import Conversation from "../models/conversation.model.ts";
import User from "../models/user.model.ts";

// Rules for end-to-end encrypted chats. The server can't read the keys or
// the messages, but it decides when a chat must use them and which chat
// key is current, so a removed member never gets a copy of a new key.

type ChatForKeys = {
    _id: Types.ObjectId;
    participants: Types.ObjectId[];
    keyEpoch?: number | null;
};

type MemberKey = { _id: Types.ObjectId; fullName: string; publicKey?: string | null; keyVersion?: number | null };
type EnvelopeRef = { userId: Types.ObjectId | string; keyVersion: number };

export type Envelope = {
    userId: string;
    keyVersion: number;
    ephemeralKey: string;
    iv: string;
    wrappedKey: string;
};
export type NewChatKey = { epoch: number; envelopes: Envelope[] };
export type SealedMedia = { epoch: number; iv: string; data: string };
export type E2eeFields = { epoch: number; iv: string; media?: SealedMedia };

export const memberKeys = (participants: Types.ObjectId[]): Promise<MemberKey[]> =>
    User.find({ _id: { $in: participants } })
        .select("fullName publicKey keyVersion")
        .lean();

const hasKey = (member: Pick<MemberKey, "publicKey" | "keyVersion">) =>
    Boolean(member.publicKey) && member.keyVersion != null;

// Messages are always end-to-end encrypted, so a chat only works once every
// member has a key. New accounts make one before they see any chat, which
// leaves accounts from before that rule and sign-ups that stopped halfway.
export const everyoneHasKeys = (members: MemberKey[]) => members.length > 0 && members.every(hasKey);

// Matches users other people can start chats and groups with
export const WITH_KEY = { publicKey: { $ne: null }, keyVersion: { $ne: null } };

// A chat key is good only while it holds one copy for each current member,
// made for that member's current key. Anyone added, removed or with a reset
// key means the next sender has to make a new one.
export const coversMembers = (envelopes: EnvelopeRef[], members: MemberKey[]) => {
    if (envelopes.length !== members.length) return false;
    const versions = new Map(members.map((m) => [m._id.toString(), m.keyVersion]));
    const seen = new Set<string>();
    for (const envelope of envelopes) {
        const id = envelope.userId.toString();
        if (seen.has(id) || versions.get(id) !== envelope.keyVersion) return false;
        seen.add(id);
    }
    return true;
};

export const currentChatKey = (conversation: ChatForKeys) =>
    conversation.keyEpoch == null
        ? null
        : ChatKey.findOne({ conversationId: conversation._id, epoch: conversation.keyEpoch }).lean();

const isDuplicateKeyError = (error: unknown) => (error as { code?: number }).code === 11000;

// Why a message was refused; null from checkChatKey means it can be saved
export type KeyRefusal = { status: number; error: string; code: "keys_changed" | "no_key" };

const keysChanged: KeyRefusal = {
    status: 409,
    error: "This chat's encryption keys changed. Try again.",
    code: "keys_changed",
};

// Not a 409: trying again doesn't help until that person sets up their key
export const noKey = (members: MemberKey[]): KeyRefusal => {
    const names = members.filter((m) => !hasKey(m)).map((m) => m.fullName);
    return {
        status: 403,
        error: `${names.join(", ")} ${names.length === 1 ? "hasn't" : "haven't"} set up encryption yet.`,
        code: "no_key",
    };
};

// Checks a message against the chat's keys before it's saved. Plain text is
// always refused, except for call logs. A browser that found the current key
// out of date sends a new one with the message; it's saved first, and only if
// it's the next epoch and covers every member. Any mismatch is a 409, and the
// browser fetches the keys again and retries.
export const checkChatKey = async ({
    conversation,
    senderId,
    e2ee,
    newKey,
    plainAllowed = false,
}: {
    conversation: ChatForKeys;
    senderId: Types.ObjectId;
    e2ee?: E2eeFields;
    newKey?: NewChatKey;
    // Call logs stay readable by the server, like call signaling itself
    plainAllowed?: boolean;
}): Promise<KeyRefusal | null> => {
    const members = await memberKeys(conversation.participants);

    if (!e2ee && !newKey && plainAllowed) return null;
    if (!everyoneHasKeys(members)) return noKey(members);

    if (newKey) {
        if (newKey.epoch !== (conversation.keyEpoch ?? 0) + 1) return keysChanged;
        if (!coversMembers(newKey.envelopes, members)) return keysChanged;
        try {
            await ChatKey.create({ conversationId: conversation._id, createdBy: senderId, ...newKey });
        } catch (error) {
            if (isDuplicateKeyError(error)) return keysChanged;
            throw error;
        }
        await Conversation.updateOne({ _id: conversation._id }, { $max: { keyEpoch: newKey.epoch } });
        conversation.keyEpoch = Math.max(conversation.keyEpoch ?? 0, newKey.epoch);
    }

    if (!e2ee) return plainAllowed ? null : keysChanged;

    if (e2ee.epoch !== conversation.keyEpoch) return keysChanged;
    const current = await currentChatKey(conversation);
    if (!current || !coversMembers(current.envelopes, members)) return keysChanged;
    return null;
};
