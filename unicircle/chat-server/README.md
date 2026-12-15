# UniCircle chat server

Accounts, friends, real-time messages and flatmate listings for the UniCircle app.

```bash
npm install
REDIS_URL=redis://localhost:6379 npm start     # PORT defaults to 8790
```

- **Fast:** everything is held in memory while the server runs, and messages go over a WebSocket,
  so delivery never waits on a database. Each change is also written to Redis and loaded back on
  start. Without `REDIS_URL` it runs in memory only, which is handy for local development.
- **Accounts:** `POST /api/register` returns a random token. The server stores only its SHA-256
  hash. There's no password, so the token on the device is the account.
- **Who can message whom:** friends (both said yes); anyone, to a student with a flatmate listing
  up; and anyone, to reply to someone who messaged them first.
- **Limits:** 30 messages per 10 seconds, 2,000 characters per message, 60 friend actions an hour,
  20 new accounts an hour from one address.
- **Deleting an account** (`DELETE /api/me`) removes its friendships and every conversation it
  was in.

The full API is described at the top of `server.mjs`. The app connects when
`EXPO_PUBLIC_UNICIRCLE_CHAT_URL` is set at build time.

## Hosting on Render

A Node web service with root directory `unicircle/chat-server`, build `npm install`, start
`node server.mjs`, health check `/health`, and `REDIS_URL` set to a Render Key Value instance's
internal URL in the same region. On the free plan the service sleeps after 15 minutes with
nobody connected, and the first connection after that takes up to a minute while it wakes. A
paid instance stays awake.
