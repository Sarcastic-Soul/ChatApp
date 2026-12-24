import type { Envelope } from "../utils/chatKeys.ts";

// The browser's half of end-to-end encryption, for the demo data: nobody
// ever logs in to make keys for the demo people, so the seed script does it.
// It has to match frontend/src/utils/e2ee/crypto.ts exactly; the demo test
// in frontend/e2e opens a seeded chat in a real browser to check that.

const { subtle } = crypto;

const ECDH = { name: "ECDH", namedCurve: "P-256" };
const WRAP_INFO = new TextEncoder().encode("ChatApp chat key v1");
const PBKDF2_ITERATIONS = 600_000;

const toBase64 = (data: ArrayBuffer | Uint8Array) => Buffer.from(data as Uint8Array).toString("base64");
const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));

// A key pair's public half, and the private half locked with the passphrase
export const makeUserKey = async (passphrase: string) => {
    const pair = await subtle.generateKey(ECDH, true, ["deriveBits"]);
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const base = await subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    const lock = await subtle.deriveKey(
        { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt"],
    );
    const data = await subtle.encrypt({ name: "AES-GCM", iv }, lock, await subtle.exportKey("pkcs8", pair.privateKey));
    return {
        publicKey: toBase64(await subtle.exportKey("raw", pair.publicKey)),
        keyVersion: 1,
        keyBackup: { salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data), iterations: PBKDF2_ITERATIONS },
    };
};

type Member = { id: string; publicKey: string; keyVersion: number };

// One member's copy of the chat key, which only their private key opens
const envelopeFor = async (chatKey: ArrayBuffer, member: Member): Promise<Envelope> => {
    const publicKey = await subtle.importKey("raw", Buffer.from(member.publicKey, "base64"), ECDH, false, []);
    const oneTime = await subtle.generateKey(ECDH, true, ["deriveBits"]);
    const secret = await subtle.deriveBits({ name: "ECDH", public: publicKey }, oneTime.privateKey, 256);
    const lock = await subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: WRAP_INFO },
        await subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]),
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt"],
    );
    const iv = randomBytes(12);
    return {
        userId: member.id,
        keyVersion: member.keyVersion,
        ephemeralKey: toBase64(await subtle.exportKey("raw", oneTime.publicKey)),
        iv: toBase64(iv),
        wrappedKey: toBase64(await subtle.encrypt({ name: "AES-GCM", iv }, lock, chatKey)),
    };
};

// A new chat key: a copy for each member, and a way to encrypt with it. The
// key itself is never saved.
export const makeChatKey = async (members: Member[]) => {
    const key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
    const raw = await subtle.exportKey("raw", key);
    return {
        envelopes: await Promise.all(members.map((member) => envelopeFor(raw, member))),
        seal: async (text: string) => {
            const iv = randomBytes(12);
            const data = await subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
            return { ciphertext: toBase64(data), iv: toBase64(iv) };
        },
    };
};
