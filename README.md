<h1 align="center">ChatApp</h1>

<p align="center">
  A full-stack real-time chat app with group chats, voice notes, and peer-to-peer voice and video calls.<br>
  Messages, photos, videos and voice notes are end-to-end encrypted in the browser, so the server stores data it can't read.
</p>

<p align="center">
  <a href="https://chatapp-e2e.vercel.app/"><img alt="Live demo" src="https://img.shields.io/badge/Live_demo-chatapp--e2e-111?style=flat-square&logo=vercel"></a>
  <a href="https://github.com/Sarcastic-Soul/ChatApp/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Sarcastic-Soul/ChatApp/ci.yml?style=flat-square&label=tests"></a>
  <a href="https://github.com/Sarcastic-Soul/ChatApp/actions/workflows/keep-alive.yml"><img alt="Keep backend awake" src="https://img.shields.io/github/actions/workflow/status/Sarcastic-Soul/ChatApp/keep-alive.yml?style=flat-square&label=backend%20ping"></a>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-222?style=flat-square&logo=react">
  <img alt="Node 24" src="https://img.shields.io/badge/Node-24-222?style=flat-square&logo=nodedotjs">
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Mongoose_9-222?style=flat-square&logo=mongodb">
  <img alt="Socket.io" src="https://img.shields.io/badge/Socket.io-4-222?style=flat-square&logo=socketdotio">
</p>

<p align="center">
  <a href="https://chatapp-e2e.vercel.app/docs/demo.mp4">Demo video</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#testing">Testing</a> ·
  <a href="https://chatapp-e2e.vercel.app/docs/">API reference</a> ·
  <a href="docs/deployment.md">Deployment</a>
</p>

<p align="center">
  <a href="https://chatapp-e2e.vercel.app/docs/demo.mp4">
    <img alt="Watch the 2.5 minute demo video" src="./screenshots/demo-poster.jpg">
  </a><br>
  <sub>Demo video (2.5 minutes): every feature, then the stack and architecture. Click to play.</sub>
</p>

<p align="center">
  <img alt="ChatApp group chat" src="./screenshots/chat_ss.png">
</p>

<table>
  <tr>
    <td width="40%"><img alt="A chat with a photo, a video and an audio clip" src="./screenshots/media.png"></td>
    <td width="40%"><img alt="A group chat in dark mode" src="./screenshots/dark.png"></td>
    <td width="20%"><img alt="A group chat on a phone" src="./screenshots/mobile.png"></td>
  </tr>
  <tr>
    <td align="center">Photos, video and audio</td>
    <td align="center">Dark mode</td>
    <td align="center">On a phone</td>
  </tr>
</table>

## Try it

Open the [live app](https://chatapp-e2e.vercel.app/) and press **Try the demo account**, or log in by hand:

| Username | Password | Encryption passphrase |
| --- | --- | --- |
| `alice` | `password123` | `alice demo passphrase` (filled in for you) |

Good to know:

- **The demo account is shared**, so its passphrase is public.
- **Alice's chats show every feature**: photos, a video, an audio clip, replies, reactions, edited, deleted and forwarded messages, call logs and two groups.
- **Demo chats are end-to-end encrypted too.** The seed script makes a key for everyone. Only the sample photos, video and audio are public stock files.
- **To see how sign-up works**, make two accounts of your own. Each gets its own passphrase to save.

## Features

### Messaging

- One-on-one and group chats, with typing indicators, read receipts and online status
- Replies, edits, delete for everyone, reactions and forwarding
- Images, video and voice notes, uploaded straight from the browser to Cloudinary; large photos are scaled down first
- **Chat list** shows each chat's newest message and how many are unread
- **Disappearing messages:** set a chat to delete new messages after 1 hour, 1 day or 7 days
- **Search** every chat's messages from the sidebar; picking a result jumps to that message
- **Offline sending:** messages written offline wait in an outbox and go out once the server is reachable, never twice, in the same order on every device
- **Fast opening:** chats open from an IndexedDB cache, then refresh from the server (75% faster on 3G, see [Cache benchmark](docs/testing.md#cache-benchmark))
- **Opens offline:** a service worker keeps the app's files, so saved chats open with no network
- **Several servers:** can run on many servers at once, joined through Redis (see [Load test](docs/testing.md#load-test))

### Calls and notifications

- Voice and video calls between browsers over WebRTC, with mute and camera toggles
- Missed and finished calls are logged in the chat
- Push notifications for new messages while the app is closed (on iPhone, after adding it to the home screen)

### Groups

- Create groups, rename them, change the icon, add and remove members
- Several admins per group; the last admin can't be removed

### AI magic reply

- Drafts your next message from the last few messages of the chat
- Pick a tone (Auto, Professional, Casual or Funny), then edit the draft before sending
- It asks first, since the recent messages leave the browser as plain text

### Privacy and safety

- **End-to-end encryption, always on**, for one-on-one chats and groups (ECDH P-256 and AES-GCM in the Web Crypto API). Neither the browser nor the server lets a message through without it.
- **Encrypted attachments:** photos, videos and voice notes are encrypted before upload, each with its own key, so the media host can't open them
- **Safety numbers:** compare a number with the other person to check nobody swapped their key, and get a warning in the chat if a key changes later
- **Passphrase backup** of your key, so a new browser can read your history. The app makes the passphrase and lets you keep it as a text file or a QR code; the server never sees it.
- **AES-256 encryption at rest** for the little the server writes or reads itself: call logs, group notices and messages from before encryption was always on
- **Content-Security-Policy:** the browser is told which scripts and servers the app uses, so anything else stands out. It only reports for now; the browser tests run with it enforced.
- **Profanity is masked** (`****`) in the browser, before a message is encrypted and sent
- **Private profiles** don't show up in user lists, and can't be messaged by new people or added to groups

### Interface

- Light, dark or system theme, with five accent colors
- Works on phones, with larger tap targets on touch screens
- Respects the "reduce motion" system setting

## Architecture

<p align="center">
  <img alt="ChatApp architecture: the parts inside the browser and the server, the services they use, and the four steps a message takes" src="./docs/architecture.svg">
</p>

## How it works

| Topic | In one line |
| --- | --- |
| [Requests](docs/how-it-works.md#requests) | Vercel serves the app and forwards `/api/*` to Render |
| [Login](docs/how-it-works.md#login) | JWT in an `HttpOnly` cookie, plus a 5-minute token for the socket |
| [Real-time updates](docs/how-it-works.md#real-time-updates) | One socket room per user and per group |
| [Delivery](docs/how-it-works.md#delivery) | Outbox, client-made IDs and per-chat sequence numbers |
| [Several servers](docs/how-it-works.md#several-servers) | Redis joins the Socket.IO servers together |
| [End-to-end encryption](docs/how-it-works.md#end-to-end-encryption) | Keys made in the browser; the server only sees ciphertext |
| [Encryption at rest](docs/how-it-works.md#encryption-at-rest) | AES-256-CBC for text the server can read |
| [Search](docs/how-it-works.md#search) | In the browser for messages, on the server for call logs and old plain messages |
| [Input checks](docs/how-it-works.md#input-checks) | zod schemas on every route and socket event |
| [Calls](docs/how-it-works.md#calls) | WebRTC between browsers, with STUN and TURN |
| [Notifications](docs/how-it-works.md#notifications) | Web Push with VAPID keys and a service worker |
| [Magic reply](docs/how-it-works.md#magic-reply) | Last 10 messages go to Groq for a draft |
| [Uploads](docs/how-it-works.md#uploads) | Browser uploads straight to Cloudinary |

The full write-up, with the delivery, scaling and encryption details, is in [docs/how-it-works.md](docs/how-it-works.md).

## Tech stack

| Area | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Mantine 9, React Router 8, Zustand 5, Motion, Phosphor Icons, Socket.io client, `idb` |
| Backend | Node.js 24, TypeScript (run by Node directly), Express 5, Socket.io 4, Mongoose 9, zod 4, JWT, bcrypt, helmet, `express-rate-limit`, `leo-profanity` |
| Services | MongoDB, Cloudinary, Groq, Google STUN, Cloudflare TURN |
| Hosting | Vercel (frontend and `/api` proxy), Render (API and sockets), GitHub Actions (keep-alive ping) |
| Tooling | Docker Compose, nginx, Redis, k6, pnpm, Vitest, supertest, mongodb-memory-server, ESLint 10 (flat config, typescript-eslint), GitHub Actions CI, D2 |

## Testing

| Suite | Size | Runs on |
| --- | --- | --- |
| Backend | 201 tests, about 86% line coverage | Vitest, `supertest`, `mongodb-memory-server`, real `socket.io-client` sockets |
| Frontend | 100 tests | Vitest, Testing Library on jsdom, `fake-indexeddb`, real Web Crypto |
| End to end | 9 tests in real browsers | Playwright, the real backend on an in-memory MongoDB, and the production build of the app |

GitHub Actions runs all three suites, ESLint and the production build on every push. What each suite checks is in [docs/testing.md](docs/testing.md).

### Benchmarks

**Opening a chat, with and without the IndexedDB cache** (median of 10 runs, 50 messages):

| Network | No cache | With cache | Faster by |
| --- | --- | --- | --- |
| No throttling | 198 ms | 166 ms | 16% |
| Fast 4G | 240 ms | 174 ms | 28% |
| Slow 4G | 289 ms | 111 ms | 62% |
| 3G | 407 ms | 104 ms | 75% |

**Message delivery latency under load** (k6, 60-second runs, all on one laptop):

| Setup | Load | Delivered | Missing | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 server | 100 pairs, 50 msg/s | 2,900 | 0 | 61 ms | 178 ms | 320 ms |
| 3 servers + Redis | 100 pairs, 50 msg/s | 2,898 | 2 | 56 ms | 213 ms | 376 ms |
| 1 server | 250 pairs, 125 msg/s | 7,249 | 1 | 17 ms | 398 ms | 747 ms |
| 3 servers + Redis | 250 pairs, 125 msg/s | 7,231 | 2 | 8 ms | 766 ms | 1,572 ms |

How these were measured, and how to read them, is in [docs/testing.md](docs/testing.md#cache-benchmark).

## Run it locally

You need Docker with Compose. One command starts MongoDB, the backend and the frontend:

```bash
git clone https://github.com/Sarcastic-Soul/ChatApp.git
cd ChatApp
docker compose up --build -d
docker compose exec backend node seed.ts   # demo users, password123
```

Then open http://localhost:8080 and log in as `alice`.

Running without Docker, the three-server setup, every script and the environment variables are in [docs/development.md](docs/development.md).

## More documentation

| Page | What's in it |
| --- | --- |
| [API reference](https://chatapp-e2e.vercel.app/docs/) | All 39 routes, built from the zod schemas the server checks input with |
| [How it works](docs/how-it-works.md) | Delivery, scaling, encryption and search in detail |
| [Development](docs/development.md) | Running locally, scripts, environment variables and the folder tree |
| [Testing](docs/testing.md) | What the tests cover, and how the benchmarks were measured |
| [Security](SECURITY.md) | What is and isn't protected, and how to report a problem |

## License

MIT. See [LICENSE](./LICENSE).
