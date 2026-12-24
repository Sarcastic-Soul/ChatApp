# How ChatApp works

[Back to the README](../README.md)

| Topic | In one line |
| --- | --- |
| [Requests](#requests) | Vercel serves the app and forwards `/api/*` to Render |
| [Login](#login) | JWT in an `HttpOnly` cookie, plus a 5-minute token for the socket |
| [Real-time updates](#real-time-updates) | One socket room per user and per group |
| [Delivery](#delivery) | Outbox, client-made IDs and per-chat sequence numbers |
| [Several servers](#several-servers) | Redis joins the Socket.IO servers together |
| [End-to-end encryption](#end-to-end-encryption) | Keys made in the browser; the server only sees ciphertext |
| [Content-Security-Policy](#content-security-policy) | A list of the scripts and servers the page may use |
| [Encryption at rest](#encryption-at-rest) | AES-256-CBC for text the server can read |
| [Search](#search) | In the browser for messages, on the server for call logs and old plain messages |
| [Input checks](#input-checks) | zod schemas on every route and socket event |
| [Calls](#calls) | WebRTC between browsers, with STUN and TURN |
| [Notifications](#notifications) | Web Push with VAPID keys and a service worker |
| [Magic reply](#magic-reply) | Last 10 messages go to Groq for a draft |
| [Uploads](#uploads) | Browser uploads straight to Cloudinary |

## Requests

- The React app is a static build on Vercel.
- Vercel forwards every `/api/*` request to the Express server on Render.
- So the browser only ever talks to one domain, and the login cookie works without third-party cookie rules.

## Login

- Logging in sets a JWT in an `HttpOnly` cookie.
- Every protected route checks it in `protectRoute`.
- The socket server lives on Render's own domain and can't read that cookie.
- So the app first asks `GET /api/auth/socket-token` for a token that lasts 5 minutes and is only valid for opening a socket.

## Real-time updates

- Each socket joins a room named after its user ID, plus one room per group the user is in.
- When a message is sent, edited, deleted or reacted to, the API saves it and then sends the change to the right rooms.
- A user with several tabs open gets updates in all of them, including their own messages, edits and deletes. The tab that sent a message knows its `clientId`, so it doesn't show twice.
- Reading a chat in one tab clears its unread count in the others.

## Delivery

| Problem | How it's handled |
| --- | --- |
| A sent message should show at once | The browser gives it a UUID (`clientId`) and saves it to an outbox in IndexedDB before sending. It shows in the chat with a clock icon. |
| The network or server is down | The message stays in the outbox. It is sent again when the socket reconnects, the browser comes back online, or a retry timer fires (2 s, 5 s, 15 s, up to a minute). |
| A retry could create a duplicate | A unique index on sender and `clientId` means a retry of a send that already went through gets the saved copy back. |
| Two people send at the same time | Each chat keeps a counter (`lastSeq`). The server gives every message the next number with one atomic `$inc`, so all devices sort a chat the same way. |
| A device missed messages while offline | After a reconnect the open chat asks for `?after=<newest number it has>` and gets only what it missed. |
| Read state must be exact | Read receipts carry the number read up to. The sender's messages show as read only up to that number. |
| Chats older than sequence numbers | They are numbered in send order the first time they're opened. |
| The chat list needs previews and unread counts | Each chat stores its newest message, and the list counts messages numbered after the one each person last read. Encrypted previews are decrypted in the browser. |
| The app should open with no network | The service worker keeps the app's files, and the chat list and messages come from the IndexedDB cache. |

**Disappearing messages**

- A chat can be set to delete new messages after 1 hour, 1 day or 7 days (`PUT /api/messages/timer/:id`). In a group only admins can change it.
- Each message sent while the timer is on gets an `expiresAt` time. A MongoDB TTL index deletes it then, and browsers drop it from the screen and the cache.
- Messages sent before the timer was set stay, and so does the notice saying it changed.

## Several servers

**The problem:** Socket.IO keeps its rooms in each server's memory. With two servers, a message saved on one would never reach a user whose socket is on the other.

**With `REDIS_URL` set:**

- **Broadcasts** go through Redis pub/sub (`@socket.io/redis-adapter`), and each server delivers them to its own sockets.
- **Online status** lives in Redis. Each server keeps a hash of its users and their open-socket counts, and refreshes a 30-second "alive" key every 10 seconds. If a server crashes, its users drop off the online list instead of staying online forever.
- **The message rate limit** counts in Redis (`rate-limit-redis`), so it holds across servers.

**Without `REDIS_URL`:** all of this stays in memory. That is what the single free Render instance uses.

**Local three-server setup** (`docker-compose.scale.yml`, three backends behind nginx):

| Request type | How nginx routes it | Why |
| --- | --- | --- |
| Socket.IO long-polling | Sticks to one server by client IP | Every polling request must reach the server that holds the session |
| WebSocket opened straight away | Any server | It needs only one connection |
| API requests | Round robin | They hold no state on the server |

See [Load test](testing.md#load-test) for numbers.

## End-to-end encryption

It's always on. The browser never sends a message as plain text, and the server refuses one that is.

**User keys**

| What | Where it lives | Notes |
| --- | --- | --- |
| Public key (P-256 ECDH) | Server (`PUT /api/keys/me`) | Made in the browser with the Web Crypto API |
| Private key | IndexedDB, as a non-extractable `CryptoKey` | Page scripts can use it but can't read it out |
| Private key backup | Server | Encrypted with AES-GCM under a key made from the passphrase (PBKDF2-SHA256, 600,000 rounds), so a new browser can restore it |
| Passphrase | With the user, as a text file, QR image or note | The server never gets it, so nobody can recover it |

**The passphrase**

- The browser makes it at sign-up: 20 random characters in groups of four, which is 100 bits and far too many to guess. Letters that look like digits (I, L, O) are left out.
- The user copies it, or downloads it as a text file or a QR image. All of that happens in the browser.
- The key is only made once they say they've saved it.
- On a new device, capitals, spaces and dashes don't matter. Accounts that chose their own passphrase earlier can still use it.

**Chat keys**

- Each chat has a random AES-GCM-256 key.
- It's sealed once per member: a one-time ECDH key pair and the member's public key give a shared secret, HKDF-SHA256 turns that into an AES key, and that wraps the chat key.
- The server refuses plain text (`409` with `code: "keys_changed"`), apart from call logs.

**Someone with no key**

- New accounts make a key before they see any chat. That leaves accounts from before this rule, and sign-ups that stopped halfway.
- They don't show up in the lists of people to chat with, and can't be messaged or added to a group (`403` with `code: "no_key"`).
- If they're already in a chat, it can still be read, but a notice takes the place of the message box until they finish setting up.

**Key changes**

- A chat key is only used while its copies match the current members and their key versions exactly.
- When someone joins, leaves or resets their key, the next sender makes a new key (the next "epoch") and sends it along with the message.
- The server checks that the new key covers every member.
- A unique index on chat and epoch means only one of two people racing to make it wins. The other gets a `409`, seals the message again with the winner's key and sends once more.
- New members can't read messages from before they joined.

**Attachments**

- The browser makes a new AES-GCM-256 key for each file, encrypts the file and uploads the ciphertext.
- The file's key, type, size and a tiny blurred preview go inside the encrypted message, sealed with the chat key.
- The server refuses an attachment without that sealed part.
- Forwarding to another chat reuses the same upload and only shares the key again.
- Photos load blurred first, and a video is only downloaded when someone presses play.

**Checking keys**

- Each pair of people has a safety number: a SHA-512 hash of both user IDs and public keys, shown as groups of five digits. If both see the same number, nobody swapped a key.
- The browser remembers the key it first saw for each contact. If the server later hands out a different one, the chat shows a warning until the number is checked again.

**In the browser**

- Messages are decrypted wherever they come in: history, the socket, catch-up and the outbox.
- The readable copies stay in the IndexedDB cache until logout, which also deletes the private key.

**What it doesn't cover**

| Gap | Detail |
| --- | --- |
| Media metadata | The server sees that a message has a photo, video or voice note, and Cloudinary sees the encrypted file's size |
| Metadata | Reactions, who talks to whom and when, and edit and read states are visible to the server |
| Unchecked keys | Safety numbers only protect people who compare them |
| Old passphrases | Ones people chose themselves, before the app made them, can be guessed offline by someone with the database. PBKDF2 only slows that down |
| Push notifications | Say "New message" instead of the text |
| Magic reply | Sends recent messages to Groq as plain text, after asking |
| Search | Only finds encrypted messages already in this browser's cache |

## Content-Security-Policy

A script that got into the page couldn't copy the private key out, but it could use it, and read the messages saved in the browser. This header tells the browser what the page may load and where it may connect. It's set in `frontend/vercel.json`.

| Kind | Allowed |
| --- | --- |
| Scripts | The app's own files, nothing inline |
| Connections | The app, the Render backend (`https` and `wss`) and Cloudinary |
| Images | The app, Cloudinary, the emoji picker's CDN folder, and `blob:` and `data:` for decrypted photos and previews |
| Video and audio | The app, Cloudinary and `blob:` |
| Styles | The app's own and inline ones, which Mantine needs |

- **It only reports for now** (`Content-Security-Policy-Report-Only`): the browser logs what it would block to its console. To turn it on, rename both headers in `vercel.json` to `Content-Security-Policy`.
- `/docs` has its own, which also allows one exact version of Scalar from jsDelivr, and Google Fonts. Change it there when that version changes.
- **Adding an outside service** means adding it here too.
- **It doesn't help** if the app's own code is bad, for example from a hacked package.

## Encryption at rest

- **What:** text the server can read (call logs, group notices, and messages from before end-to-end encryption was always on).
- **How:** AES-256-CBC (Node `crypto`) with a random IV before it is saved.
- **When it's decrypted:** only when a member of the chat asks for it.
- The server won't start without `ENCRYPTION_KEY`.

## Search

End-to-end encrypted messages are searched in the browser, among the messages in its own cache.

The server searches the rest: call logs, and messages from before encryption was always on. Text encrypted at rest can't go in a MongoDB text index, so each of those also gets a **blind index**.

- **What's stored:** keyed hashes (HMAC-SHA256, with a key derived from `ENCRYPTION_KEY`) of each word and its word starts, from 3 to 12 letters. Two-letter words are stored whole.
- **Example:** "meeting" is stored as the hashes of "mee", "meet", ... "meeting", so typing "meet" finds it.
- **A search** hashes the query words the same way, finds messages with every hash in chats the user belongs to, then decrypts the hits and checks them again.
- **The trade-off:** someone with only the database sees hashes, not words, but can tell when two messages share a word.
- **Edits and deletes:** both clear the hashes. An edited message is end-to-end encrypted from then on.
- **Older messages:** `pnpm run backfill:search` adds hashes to messages saved before search existed.
- The browser merges both sets of results.

## Input checks

- Every route that takes input runs its params, query and body through a [zod](https://zod.dev) schema (`backend/validation/schemas.ts`).
- Bad input gets a `400` with a readable message.
- Unknown fields are dropped before they reach the controller.
- The controllers take their request types from the same schemas (`ValidatedRequest<typeof sendMessageSchema>`), so a field the schema doesn't define is a type error.
- Socket event payloads are checked too, and malformed ones are ignored.

## Calls

- The two browsers swap WebRTC offers, answers and ICE candidates through the socket server, then send audio and video straight to each other.
- **Several tabs:** a call rings in every tab the other person has open. Each tab has its own ID, and once one tab answers, the server sends everything else for that call only between the two tabs in it. The other tabs get `callHandled` and stop ringing.
- If two tabs answer at the same moment, the caller's browser takes the first answer and ends the call for the second.
- The tab ID is made by the browser rather than taken from the socket, because a socket gets a new ID each time it reconnects.
- **STUN:** Google's STUN servers help each browser find its public address.
- **TURN:** when both people sit behind strict NATs (mobile data, office Wi-Fi), a direct path often can't be found. The backend hands out short-lived TURN relay credentials from Cloudflare or Metered (`GET /api/calls/ice-servers`).
- The provider key stays on the server. The browser only sees credentials that expire within a day.

## Notifications

- When a message arrives for someone with no tab open, the backend sends a Web Push notification (`web-push`, VAPID keys) to every browser they turned notifications on in.
- The payload is encrypted for that browser, so the push service (Google, Mozilla or Apple) can't read the message preview.
- The service worker (`frontend/public/sw.js`) shows it, and clicking it opens that chat.
- Subscriptions the push service has dropped are deleted.
- Logging out turns notifications off for that browser.

## Magic reply

- The backend sends the last 10 messages (500 characters each, at most) to Groq's OpenAI-compatible chat API using `openai/gpt-oss-120b`.
- One draft uses a few hundred tokens, far below the free tier's 8K tokens a minute.
- If Groq rate limits the request, the user is asked to try again in a minute.

## Uploads

- The backend signs a Cloudinary upload.
- The browser uploads the file straight to Cloudinary.
- Files never pass through the API server.
- Photos larger than 1600 pixels are scaled down in the browser first.
- Files sent in a chat are encrypted before upload (see [End-to-end encryption](#end-to-end-encryption)), up to 10 MB.
- Avatars, group icons and older unencrypted photos are requested at the size shown, in the best format the browser takes.
