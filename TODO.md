# TODO

Planned upgrades, easiest first. Everything here runs on the current hosting
(Vercel, Render free tier, MongoDB Atlas, GitHub Actions) unless it says
otherwise.

## Next up

- [x] **Tests and CI**
  - [x] Backend API tests with Vitest, supertest and mongodb-memory-server:
        auth, messages, groups, users, validation, rate limiting, encryption
  - [x] Socket tests: token auth, rooms, typing relay, bad payloads
  - [x] Frontend tests for the Zustand store, the IndexedDB cache and the
        time formatters
  - [x] GitHub Actions workflow running lint, tests and build on every push
  - [x] Deploy the backend from CI through the Render deploy hook, only
        after the backend and end-to-end tests pass
  - [x] Component tests for the login and sign-up pages (Testing Library)
  - [x] End-to-end Playwright run: two browsers sign up and chat live
- [x] **Docker setup for local work**
  - [x] Dockerfile for the backend
  - [x] docker-compose with backend, frontend and MongoDB, so the app runs
        with one command
- [x] **Measure the IndexedDB cache speed-up**
  - [x] Time "open chat until messages show" with and without the cache
        (Playwright or Lighthouse), on a throttled network
  - [x] Put the before and after numbers in the README

## Later

- [ ] **TURN server for calls** (needs a free account: Cloudflare or Metered)
  - [x] Fetch short-lived TURN credentials from the backend
  - [x] Add them to the `RTCPeerConnection` ICE servers next to Google STUN
  - [ ] Create the TURN key and set its variables on Render
  - Fixes calls that connect with no audio or video on mobile data and
    office networks
- [ ] **Web Push notifications**
  - [x] Generate VAPID keys, store push subscriptions per user
  - [x] Service worker that shows a notification for new messages while the
        tab is closed
  - [ ] Set the VAPID variables on Render
  - On iPhone this only works when the app is added to the home screen
- [ ] **Message search**
  - [x] Blind index: keyed hashes of each word and word start, saved next to
        the encrypted text and kept in sync on edit and delete
  - [x] `GET /api/messages/search`, sidebar results and jump to the message
  - [ ] Run `pnpm run backfill:search` against production so older messages
        can be found
- [x] **TypeScript**
  - [x] Move the backend (Node 22 type stripping, no build step; zod
        schemas supply the request types; `tsc` runs in CI)
  - [x] Move the frontend (strict `tsc` in CI, typed socket events and API
        responses)
- [x] **Reliable message delivery**
  - [x] Client-made message IDs, so a retried send never creates a duplicate
  - [x] Per-chat sequence numbers from the server, so every device shows the
        same order
  - [x] Outbox in IndexedDB that retries unsent messages after reconnecting
  - [x] On reconnect, send "last sequence number I have" and get only what's
        missing
  - [x] Drive sent and read states from acks tied to message IDs (sending
        until the server's reply, read up to the receipt's sequence number)
- [x] **Scale Socket.IO across several servers** (needs Redis: Render Key
      Value free tier or Upstash)
  - [x] `@socket.io/redis-adapter`, with online status and the message rate
        limit in Redis (typing events go through the adapter like the rest)
  - [x] 3 instances behind Nginx with sticky sessions, run locally in
        docker-compose (the Render free tier allows one instance)
  - [x] Load test with k6, recording p50 and p95 delivery latency and error
        rate in the repo
- [x] **End-to-end encryption** for every new message, in one-on-one chats
      and groups
  - [x] One key pair per user with the Web Crypto API; only the public key
        and a passphrase-protected backup go to the server
  - [x] Random chat key per epoch, sealed for each member with ECDH and
        HKDF, replaced when someone joins, leaves or resets their key
  - [x] Always on: plain text is refused, and someone with no key can't be
        messaged or added to a group
  - [x] Passphrase made by the app, saved as a text file or QR image
  - [x] Private key in IndexedDB as a non-extractable `CryptoKey`
  - [x] Profanity filter in the browser, consent before magic reply, search
        on the device, "New message" push notifications
- [ ] **Content-Security-Policy** on the frontend
  - [x] Report-only header in `vercel.json`, enforced in the browser tests
  - [ ] Enforce it in production once the live site logs nothing
- [ ] **Safety numbers:** show a code per chat that both people can compare,
      so a swapped public key gets noticed
- [ ] **Encrypt media** before it goes to Cloudinary

## Not planned

- Group video calls on a mediasoup SFU. They need a VPS with a public IP and
  open UDP ports, which the current hosting can't provide.

## Done

- [x] React 19, Vite 8, Mantine 9, React Router 7, Zustand 5 upgrade and UI
      redesign
- [x] Node 22 (built-in `--env-file`), Express 5, Mongoose 9
- [x] Socket auth with short-lived tokens; group events reach every member
- [x] Gemini replaced with Groq (`openai/gpt-oss-120b`)
- [x] Server refuses to start without `ENCRYPTION_KEY`
- [x] zod validation for every route and socket event
- [x] Keep-alive GitHub Actions cron for the Render backend
- [x] README rewrite, D2 architecture diagram, MIT license
- [x] Render builds with pnpm and auto-deploys on push
