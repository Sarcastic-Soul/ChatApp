import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures.js";

const stamp = Date.now().toString(36);

// Returns the passphrase the new account was given
const signUp = async (page, fullName, username) => {
    await page.goto("/signup");
    await page.getByRole("textbox", { name: "Full name" }).fill(fullName);
    await page.getByRole("textbox", { name: "Username" }).fill(username);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("password123");
    await page.getByRole("textbox", { name: "Confirm password" }).fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();

    // A new account is given the passphrase that backs up its key
    await expect(page.getByRole("heading", { name: "Save your passphrase" })).toBeVisible();
    const passphrase = await page.getByLabel("Your passphrase", { exact: true }).innerText();
    await page.getByRole("checkbox", { name: "I've saved it somewhere safe" }).check();
    await page.getByRole("button", { name: "Continue to your chats" }).click();
    await expect(page.getByRole("navigation", { name: "Chats" })).toBeVisible();
    return passphrase;
};

// A 1x1 PNG
const PHOTO = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
);

// The bytes of the "file" field in an upload form
const uploadedFile = (request) => {
    const body = request.postDataBuffer();
    const start = body.indexOf("\r\n\r\n", body.indexOf('name="file"')) + 4;
    const boundary = body.subarray(0, body.indexOf("\r\n"));
    return body.subarray(start, body.indexOf(Buffer.concat([Buffer.from("\r\n"), boundary]), start));
};

// Stands in for the media host: keeps what's uploaded and serves it back
const fakeMediaHost = async (context, uploads) => {
    const headers = { "access-control-allow-origin": "*" };
    await context.route("https://api.cloudinary.com/**", async (route) => {
        uploads.push(uploadedFile(route.request()));
        const url = `https://res.cloudinary.com/e2e-cloud/raw/upload/v1/${uploads.length - 1}.bin`;
        await route.fulfill({ json: { secure_url: url }, headers });
    });
    await context.route("https://res.cloudinary.com/**", async (route) => {
        const id = Number(route.request().url().match(/(\d+)\.bin$/)?.[1]);
        await route.fulfill({ body: uploads[id], contentType: "application/octet-stream", headers });
    });
};

const isSend = (request) => request.method() === "POST" && request.url().includes("/api/messages/send/");

test("two people chat in real time", async ({ newContext }) => {
    const aliceContext = await newContext();
    const bobContext = await newContext();
    const uploads = [];
    await fakeMediaHost(aliceContext, uploads);
    await fakeMediaHost(bobContext, uploads);
    const alice = await aliceContext.newPage();
    const bob = await bobContext.newPage();

    await signUp(alice, "Alice Test", `alice_${stamp}`);
    const bobsPassphrase = await signUp(bob, "Bob Test", `bob_${stamp}`);

    // Alice starts a chat with Bob
    await alice.getByRole("button", { name: "New chat or group" }).click();
    await alice.getByRole("menuitem", { name: "New chat" }).click();
    await alice.getByRole("dialog").getByText("Bob Test").click();
    await alice.getByRole("textbox", { name: "Message", exact: true }).fill("Hi Bob, it's Alice");
    const firstSend = alice.waitForRequest(isSend);
    await alice.getByRole("button", { name: "Send" }).click();
    await expect(alice.getByRole("main").getByText("Hi Bob, it's Alice")).toBeVisible();

    // Both have keys, so the server only ever sees ciphertext
    const sent = (await firstSend).postDataJSON();
    expect(sent.e2ee).toBeTruthy();
    expect(sent.newKey.envelopes).toHaveLength(2);
    expect(JSON.stringify(sent)).not.toContain("Hi Bob");
    await expect(alice.getByLabel("End-to-end encrypted")).toBeVisible();

    // Bob's chat list shows the decrypted message and that it is unread
    await bob.reload();
    const bobChats = bob.getByRole("navigation", { name: "Chats" });
    await expect(bobChats.getByText("Hi Bob, it's Alice")).toBeVisible();
    await expect(bobChats.getByLabel("1 unread")).toBeVisible();

    // He opens the chat and sees the message; the unread count clears
    await bobChats.getByText("Alice Test").click();
    await expect(bobChats.getByLabel("1 unread")).toHaveCount(0);
    await expect(bob.getByRole("main").getByText("Hi Bob, it's Alice")).toBeVisible();

    // From here on, messages arrive over the socket with no reload
    await bob.getByRole("textbox", { name: "Message", exact: true }).fill("Hey Alice!");
    await bob.getByRole("button", { name: "Send" }).click();
    await expect(alice.getByRole("main").getByText("Hey Alice!")).toBeVisible();

    await alice.getByRole("textbox", { name: "Message", exact: true }).fill("Profanity check: shit happens");
    await alice.getByRole("button", { name: "Send" }).click();
    await expect(bob.getByRole("main").getByText("Profanity check: **** happens")).toBeVisible();

    // A photo is encrypted before it's uploaded: the media host gets bytes
    // it can't read, and the key travels inside the encrypted message
    await alice.locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PHOTO });
    await alice.getByRole("textbox", { name: "Message", exact: true }).fill("Photo from the trip");
    const photoSend = alice.waitForRequest(isSend);
    await alice.getByRole("button", { name: "Send" }).click();
    const photo = (await photoSend).postDataJSON();
    expect(photo.e2ee.media).toBeTruthy();
    expect(photo.mediaSecret).toBeUndefined();
    expect(uploads).toHaveLength(1);
    expect(uploads[0].includes("PNG")).toBe(false);
    await expect(bob.getByRole("main").getByText("Photo from the trip")).toBeVisible();
    await expect(bob.getByRole("main").getByAltText("Shared image")).toHaveAttribute("src", /^blob:/);

    // A video call: Bob answers, and each side gets the other's picture
    await alice.getByRole("button", { name: "Video call" }).click();
    await expect(alice.getByText("Calling…")).toBeVisible();
    await expect(bob.getByText("Incoming video call")).toBeVisible();
    await bob.getByRole("button", { name: "Answer" }).click();
    for (const page of [alice, bob]) {
        const remoteVideo = page.locator("video").first();
        await expect.poll(() => remoteVideo.evaluate((video) => video.videoWidth)).toBeGreaterThan(0);
    }
    await alice.getByRole("button", { name: "End call" }).click();
    await expect(alice.getByRole("button", { name: "End call" })).toHaveCount(0);
    await expect(bob.getByRole("button", { name: "End call" })).toHaveCount(0);

    // A message written offline waits in the outbox and goes out once the
    // connection is back, exactly once
    await aliceContext.setOffline(true);
    await alice.getByRole("textbox", { name: "Message", exact: true }).fill("Written on the train");
    await alice.getByRole("button", { name: "Send" }).click();
    await expect(alice.getByRole("main").getByText("Written on the train")).toBeVisible();
    await expect(alice.getByLabel("Sending")).toBeVisible();

    await aliceContext.setOffline(false);
    await expect(bob.getByRole("main").getByText("Written on the train")).toHaveCount(1);
    await expect(alice.getByLabel("Sending")).toHaveCount(0);

    // On a new browser Bob unlocks his key with the passphrase and can
    // read the history
    const bobLaptop = await (await newContext()).newPage();
    await bobLaptop.goto("/login");
    await bobLaptop.getByRole("textbox", { name: "Username" }).fill(`bob_${stamp}`);
    await bobLaptop.getByRole("textbox", { name: "Password", exact: true }).fill("password123");
    await bobLaptop.getByRole("button", { name: "Log in" }).click();
    await bobLaptop.getByRole("textbox", { name: "Passphrase", exact: true }).fill("not the passphrase");
    await bobLaptop.getByRole("button", { name: "Unlock" }).click();
    await expect(bobLaptop.getByRole("main").getByText("That passphrase didn't work.")).toBeVisible();
    await bobLaptop.getByRole("textbox", { name: "Passphrase", exact: true }).fill(bobsPassphrase);
    await bobLaptop.getByRole("button", { name: "Unlock" }).click();
    await bobLaptop.getByRole("navigation", { name: "Chats" }).getByText("Alice Test").click();
    await expect(bobLaptop.getByRole("main").getByText("Hi Bob, it's Alice")).toBeVisible();
    await expect(bobLaptop.getByRole("main").getByText("Profanity check: **** happens")).toBeVisible();

    await aliceContext.close();
    await bobContext.close();
    await bobLaptop.context().close();
});

test("two tabs of one person stay in step", async ({ newContext }) => {
    const alice = await (await newContext()).newPage();
    const bobContext = await newContext();
    const bob = await bobContext.newPage();
    await signUp(alice, "Alice Tabs", `alicetabs_${stamp}`);
    await signUp(bob, "Bob Tabs", `bobtabs_${stamp}`);
    // The second tab shares the login and the unlocked key
    const bobTwo = await bobContext.newPage();
    await bobTwo.goto("/");
    await expect(bobTwo.getByRole("navigation", { name: "Chats" })).toBeVisible();

    const write = async (page, text) => {
        await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
        await page.getByRole("button", { name: "Send" }).click();
    };
    const chats = (page) => page.getByRole("navigation", { name: "Chats" });

    // A new message is unread in both tabs until one of them opens the chat
    await alice.getByRole("button", { name: "New chat or group" }).click();
    await alice.getByRole("menuitem", { name: "New chat" }).click();
    await alice.getByRole("dialog").getByText("Bob Tabs").click();
    await write(alice, "Are you there?");
    for (const page of [bob, bobTwo]) await expect(chats(page).getByLabel("1 unread")).toBeVisible();
    await chats(bob).getByText("Alice Tabs").click();
    await expect(chats(bobTwo).getByLabel("1 unread")).toHaveCount(0);

    // What he writes in one tab shows in the other, once, and isn't unread
    await write(bob, "Written in tab one");
    await expect(chats(bobTwo).getByText("Written in tab one")).toBeVisible();
    await expect(chats(bobTwo).getByLabel(/unread/)).toHaveCount(0);
    await chats(bobTwo).getByText("Alice Tabs").click();
    await expect(bobTwo.getByRole("main").getByText("Written in tab one")).toBeVisible();
    await write(bob, "And one more");
    for (const page of [bob, bobTwo, alice]) {
        await expect(page.getByRole("main").getByText("And one more")).toHaveCount(1);
    }

    // A call rings in both tabs; answering in one stops the other
    const answer = (page) => page.getByRole("button", { name: "Answer" });
    const hangUp = (page) => page.getByRole("button", { name: "End call" });
    await alice.getByRole("button", { name: "Video call", exact: true }).click();
    for (const page of [bob, bobTwo]) await expect(answer(page)).toBeVisible();
    await answer(bobTwo).click();
    await expect(answer(bob)).toHaveCount(0);
    for (const page of [alice, bobTwo]) {
        const remoteVideo = page.locator("video").first();
        await expect.poll(() => remoteVideo.evaluate((video) => video.videoWidth)).toBeGreaterThan(0);
    }
    await expect(hangUp(bob)).toHaveCount(0);

    // Closing the tab that isn't in the call doesn't end it
    await bob.close({ runBeforeUnload: true });
    await expect.poll(() => bob.isClosed()).toBe(true);
    await expect(hangUp(alice)).toBeVisible();
    await hangUp(bobTwo).click();
    await expect(hangUp(alice)).toHaveCount(0);

    // Declining in one tab stops the other, and the caller
    const bobThree = await bobContext.newPage();
    await bobThree.goto("/");
    await expect(chats(bobThree)).toBeVisible();
    await alice.getByRole("button", { name: "Voice call", exact: true }).click();
    for (const page of [bobTwo, bobThree]) await expect(answer(page)).toBeVisible();
    await bobThree.getByRole("button", { name: "Decline" }).click();
    await expect(answer(bobTwo)).toHaveCount(0);
    await expect(hangUp(alice)).toHaveCount(0);

    // Hanging up before an answer stops every tab
    await alice.getByRole("button", { name: "Voice call", exact: true }).click();
    for (const page of [bobTwo, bobThree]) await expect(answer(page)).toBeVisible();
    await hangUp(alice).click();
    for (const page of [bobTwo, bobThree]) await expect(answer(page)).toHaveCount(0);

    // Answering in both tabs at once leaves one of them in the call
    await alice.getByRole("button", { name: "Video call", exact: true }).click();
    for (const page of [bobTwo, bobThree]) await expect(answer(page)).toBeVisible();
    await Promise.all([bobTwo, bobThree].map((page) => page.evaluate(() => {
        [...document.querySelectorAll("button")].find((button) => button.textContent === "Answer").click();
    })));
    await expect.poll(async () => (await hangUp(bobTwo).count()) + (await hangUp(bobThree).count())).toBe(1);
    await expect.poll(() => alice.locator("video").first().evaluate((video) => video.videoWidth)).toBeGreaterThan(0);
    await hangUp(alice).click();
    for (const page of [bobTwo, bobThree]) await expect(hangUp(page)).toHaveCount(0);

    await alice.context().close();
    await bobContext.close();
});

test("a group chat is encrypted for every member", async ({ newContext }) => {
    const people = [];
    for (const name of ["Dana", "Eli", "Farah"]) {
        const page = await (await newContext()).newPage();
        await signUp(page, `${name} Group`, `${name.toLowerCase()}_${stamp}`);
        people.push(page);
    }
    const [dana, eli, farah] = people;
    const groupName = `Trip ${stamp}`;

    // Dana makes a group with the other two
    await dana.getByRole("button", { name: "New chat or group" }).click();
    await dana.getByRole("menuitem", { name: "New group" }).click();
    const dialog = dana.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Group name" }).fill(groupName);
    await dialog.getByText("Eli Group").click();
    await dialog.getByText("Farah Group").click();
    await dialog.getByRole("button", { name: "Create group" }).click();

    await dana.getByRole("navigation", { name: "Chats" }).getByText(groupName, { exact: true }).click();
    await dana.getByRole("textbox", { name: "Message", exact: true }).fill("Tickets are booked");
    const firstSend = dana.waitForRequest(isSend);
    await dana.getByRole("button", { name: "Send" }).click();

    // The chat key is wrapped once for each of the three members
    const sent = (await firstSend).postDataJSON();
    expect(sent.e2ee).toBeTruthy();
    expect(sent.newKey.envelopes).toHaveLength(3);
    expect(JSON.stringify(sent)).not.toContain("Tickets");

    // Both of the others can read it
    for (const page of [eli, farah]) {
        await page.reload();
        await page.getByRole("navigation", { name: "Chats" }).getByText(groupName, { exact: true }).click();
        await expect(page.getByRole("main").getByText("Tickets are booked")).toBeVisible();
    }

    // A reply reaches everyone over the socket, with the sender's name
    await eli.getByRole("textbox", { name: "Message", exact: true }).fill("See you at the station");
    await eli.getByRole("button", { name: "Send" }).click();
    for (const page of [dana, farah]) {
        await expect(page.getByRole("main").getByText("See you at the station")).toBeVisible();
    }

    for (const page of people) await page.context().close();
});

test("a new passphrase can be downloaded, and has to be saved to go on", async ({ page }) => {
    const username = `gina_${stamp}`;
    await page.goto("/signup");
    await page.getByRole("textbox", { name: "Full name" }).fill("Gina Test");
    await page.getByRole("textbox", { name: "Username" }).fill(username);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("password123");
    await page.getByRole("textbox", { name: "Confirm password" }).fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();
    const passphrase = await page.getByLabel("Your passphrase", { exact: true }).innerText();

    const save = async (button) => {
        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: button }).click();
        return download;
    };
    const text = await save("Download as a text file");
    expect(text.suggestedFilename()).toBe(`chatapp-passphrase-${username}.txt`);
    expect(await readFile(await text.path(), "utf8")).toContain(passphrase);

    const image = await save("Download as a QR code image");
    expect(image.suggestedFilename()).toBe(`chatapp-passphrase-${username}.png`);
    const png = await readFile(await image.path());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    // For checking the QR code with a scanner
    await test.info().attach("passphrase", { body: passphrase, contentType: "text/plain" });
    await test.info().attach("qr", { body: png, contentType: "image/png" });

    await page.getByRole("button", { name: "Continue to your chats" }).click();
    await expect(page.getByText("Save your passphrase first, then tick this box.")).toBeVisible();
    await page.getByRole("checkbox", { name: "I've saved it somewhere safe" }).check();
    await page.getByRole("button", { name: "Continue to your chats" }).click();
    await expect(page.getByRole("navigation", { name: "Chats" })).toBeVisible();
});

// The demo data is encrypted by the server's seed script, not by a browser,
// so this is what shows the two agree
test("the demo account's chats are encrypted and readable", async ({ page }) => {
    await page.context().route("https://res.cloudinary.com/**", (route) => route.abort());
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Username" }).fill("alice");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("password123");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Unlock" }).click();

    const chats = page.getByRole("navigation", { name: "Chats" });
    await chats.getByText("Bob Johnson").click();
    const chat = page.getByRole("main");
    await expect(chat.getByText("Banana found!")).toBeVisible();
    await expect(chat.getByLabel("End-to-end encrypted")).toBeVisible();
    await expect(page.getByText("This message can't be decrypted")).toHaveCount(0);

    // The seeded chat key is good, so her message needs no new one
    await chat.getByRole("textbox", { name: "Message", exact: true }).fill("Sent with the seeded key");
    const send = page.waitForRequest(isSend);
    await chat.getByRole("button", { name: "Send" }).click();
    const sent = (await send).postDataJSON();
    expect(sent.e2ee.epoch).toBe(1);
    expect(sent.newKey).toBeUndefined();
    await expect(chat.getByText("Sent with the seeded key")).toBeVisible();

    // The emoji picker's pictures come from a CDN the policy has to allow
    await page.context().route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({ body: PHOTO, contentType: "image/png" }));
    await chat.getByRole("button", { name: "Add emoji" }).click();
    const emoji = page.locator(".epr-emoji-img").first();
    await expect.poll(() => emoji.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
});

test("a chat with someone who has no key can't be written in", async ({ newContext }) => {
    const hugo = await newContext();
    const signup = await hugo.request.post("/api/auth/signup", {
        data: { fullName: "Hugo Nokey", username: `hugo_${stamp}`, password: "password123", confirmPassword: "password123" },
    });
    const { _id: hugoId } = await signup.json();

    const ivy = await (await newContext()).newPage();
    await signUp(ivy, "Ivy Test", `ivy_${stamp}`);
    // A call log is the one thing that can start such a chat today
    const call = await ivy.request.post(`/api/messages/send/${hugoId}`, {
        data: { message: "Missed voice call", isCall: true },
    });
    expect(call.status()).toBe(201);
    await ivy.reload();
    await ivy.getByRole("navigation", { name: "Chats" }).getByText("Hugo Nokey").click();

    await expect(ivy.getByText("Hugo Nokey hasn't set up encryption yet.")).toBeVisible();
    const box = ivy.getByRole("textbox", { name: "Message", exact: true });
    await expect(box).toHaveCount(0);

    // Hugo finishes signing up, and the chat opens
    const page = await hugo.newPage();
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Username" }).fill(`hugo_${stamp}`);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("password123");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("checkbox", { name: "I've saved it somewhere safe" }).check();
    await page.getByRole("button", { name: "Continue to your chats" }).click();
    await expect(page.getByRole("navigation", { name: "Chats" })).toBeVisible();

    await ivy.getByRole("button", { name: "Check again" }).click();
    await box.fill("Now it works");
    await ivy.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Now it works").first()).toBeVisible();

    await hugo.close();
    await ivy.context().close();
});

test("a wrong password shows an error", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Username" }).fill("nobody_here");
    await page.getByRole("textbox", { name: "Password", exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Invalid username or password")).toBeVisible();
});
