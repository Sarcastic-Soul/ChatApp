import { z } from "zod";
import { objectId } from "./fields.ts";

// Payload schemas for events the client sends over the socket. WebRTC
// offers, answers and ICE candidates are passed through as-is, since only
// the two browsers in the call read them.

const target = objectId("Target");
const signal = z.looseObject({});

// Made by the browser, one per open tab
export const tabIdSchema = z.string().regex(/^[\w-]{1,64}$/);
// Left out until the call is answered: before that, events go to every tab
const toTab = tabIdSchema.optional();

const typing = z.object({
    conversationId: objectId("Conversation id"),
    receiverId: objectId("Receiver id").nullish(),
    isGroupChat: z.boolean().default(false),
});

export const socketEvents = {
    callUser: z.object({
        userToCall: target,
        signalData: signal,
        callerName: z.string().max(100).default(""),
        callerPic: z.string().max(2048).default(""),
        callType: z.enum(["audio", "video"]).default("video"),
    }),
    answerCall: z.object({ to: target, toTab, signal }),
    endCall: z.object({ to: target, toTab }),
    iceCandidate: z.object({ to: target, toTab, candidate: signal }),
    toggleVideo: z.object({ to: target, toTab, isVideoOff: z.boolean() }),
    typing,
    stopTyping: typing,
    joinGroup: objectId("Group id"),
    leaveGroup: objectId("Group id"),
};

export type SocketEventName = keyof typeof socketEvents;
