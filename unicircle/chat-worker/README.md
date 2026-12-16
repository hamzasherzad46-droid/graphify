# UniCircle chat server (Cloudflare Workers)

Accounts, friends, real-time messages and flatmate listings for UniCircle, on Cloudflare's free
plan. It speaks the same HTTP and WebSocket protocol as `../chat-server` (the earlier Node version
on Render), so the app works with either: set `EXPO_PUBLIC_UNICIRCLE_CHAT_URL` to the one you use.

- One Durable Object (`Hub`) holds every open connection, so messages go straight from one phone to
  the other.
- Data lives in the object's SQLite database: accounts in `users`, the last 1,000 messages of each
  conversation in `messages`, rate limits in `limits`.
- Between messages the object sleeps. Keep-alive pings are answered without waking it, and data is
  read only when needed.
- Connections that stop answering for 75 seconds (a locked phone) are closed, and friends see that
  person go offline within about two minutes.

## Run locally

```sh
npm install
npx wrangler dev --port 8790
```

Then build the app with `EXPO_PUBLIC_UNICIRCLE_CHAT_URL=http://localhost:8790`.

## Deploy

```sh
CLOUDFLARE_API_TOKEN=... npx wrangler deploy
```

The token needs the "Edit Cloudflare Workers" permissions. The first deploy creates the Durable
Object (the `v1` migration in `wrangler.toml`). The server is then at
`https://unicircle-chat.<your-subdomain>.workers.dev`.
