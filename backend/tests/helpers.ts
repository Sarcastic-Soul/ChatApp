import { Types } from "mongoose";
import request from "supertest";
import { app } from "../app.ts";
import Message from "../models/message.model.ts";
import { encryptText } from "../utils/encryption.ts";
import { searchTokensFor } from "../utils/searchIndex.ts";
import { nextSeq, recordMessage } from "../utils/sequence.ts";

let count = 0;

// The server never checks the cryptography, only the shape and which
// keys are current, so made-up base64 values stand in for real keys
export const b64 = (seed: string, length = 88) =>
    Buffer.from(seed.repeat(length)).toString("base64").slice(0, length);
export const backup = { salt: b64("salt", 24), iv: b64("iv", 16), data: b64("data", 200), iterations: 600_000 };

export const setUpKey = (person, { reset = false, seed = person.user.username } = {}) =>
    person.agent.put("/api/keys/me").send({ publicKey: b64(seed), backup, reset });

// Signs up a new user and returns a supertest agent that carries their
// auth cookie, plus the user returned by the API. They get an encryption key
// like everyone who finishes signing up; `withKey: false` stops before that.
export const createUser = async ({ withKey = true, ...overrides }: Record<string, unknown> = {}) => {
    count += 1;
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/signup").send({
        fullName: `Test User ${count}`,
        username: `user_${count}_${Date.now()}`,
        password: "password123",
        confirmPassword: "password123",
        ...overrides,
    });
    if (res.status !== 201) {
        throw new Error(`Signup failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    const person = { agent, user: res.body };
    if (withKey) {
        const key = await setUpKey(person);
        if (key.status !== 200) throw new Error(`Key setup failed: ${key.status} ${JSON.stringify(key.body)}`);
    }
    return person;
};

export const api = () => request(app);

// A valid id that matches no document
export const missingId = "0123456789abcdef01234567";

export const chatKeys = (person, id) => person.agent.get(`/api/keys/chats/${id}`);

// What a browser sends after making a new chat key: one copy per member
export const newKeyFor = (info, epoch = (info.epoch ?? 0) + 1) => ({
    epoch,
    envelopes: info.members.map((m) => ({
        userId: m._id,
        keyVersion: m.keyVersion,
        ephemeralKey: b64(`eph${m._id}`),
        iv: b64("iv", 16),
        wrappedKey: b64(`wrapped${m._id}`, 64),
    })),
});

// Stands in for encrypted text: the server can't tell it's only base64
export const cipher = (text: string) => Buffer.from(text).toString("base64");

// The encrypted form of a text for a chat, with a new chat key when it needs one
export const sealFor = async (person, id, text: string) => {
    const { body: info } = await chatKeys(person, id);
    const epoch = info.current ? info.epoch : (info.epoch ?? 0) + 1;
    return {
        message: cipher(text || " "),
        e2ee: { epoch, iv: b64("iv", 16) },
        ...(info.ready && !info.current && { newKey: newKeyFor(info) }),
    };
};

// Sends a message the way a browser does. The text comes back as cipher(text).
export const sendSealed = async (person, id, { message = "", ...rest }: { message?: string; [field: string]: unknown }) => {
    // Before the request is made: supertest opens a server as soon as it is
    const sealed = await sealFor(person, id, message);
    return person.agent.post(`/api/messages/send/${id}`).send({ ...rest, ...sealed });
};

// Edits a message the way a browser does
export const editSealed = async (person, chatId, messageId, text: string) => {
    const sealed = await sealFor(person, chatId, text);
    return person.agent.put(`/api/messages/edit/${messageId}`).send(sealed);
};

// Saves a message as it was stored before every chat was end-to-end encrypted
export const saveOldPlainMessage = async (person, chatId, text: string) => {
    const message = await Message.create({
        senderId: new Types.ObjectId(person.user._id),
        receiverId: new Types.ObjectId(chatId),
        message: encryptText(text),
        searchTokens: searchTokensFor(text),
        seq: await nextSeq(chatId),
    });
    await recordMessage(chatId, { _id: message._id, seq: message.seq! });
    return message._id.toString();
};
