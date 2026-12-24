import { expect, test } from "vitest";
import { createUser, sendSealed } from "./helpers.ts";

// Its own file, so the limiter's memory store starts empty
test("a user can send 50 messages a minute, then gets 429", async () => {
    const [sender, receiver, other] = await Promise.all([createUser(), createUser(), createUser()]);

    const first = await sendSealed(sender, receiver.user._id, { message: "0" });
    const chatId = first.body.newConversation._id;

    for (let i = 1; i < 50; i++) {
        const res = await sendSealed(sender, chatId, { message: String(i) });
        expect(res.status).toBe(201);
    }

    const blocked = await sendSealed(sender, chatId, { message: "one too many" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("Too many messages sent. Please try again after a minute.");
    expect(blocked.headers).toHaveProperty("ratelimit-limit");

    // The limit is per user, not shared
    const fine = await sendSealed(other, chatId, { message: "hi" });
    expect(fine.status).not.toBe(429);
});
