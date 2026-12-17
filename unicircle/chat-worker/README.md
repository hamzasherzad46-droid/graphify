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

## Settings (secrets)

Set these in the Cloudflare dashboard (the worker's Settings, Variables and Secrets) or with
`npx wrangler secret put NAME`. None of them go in the code.

- `BREVO_KEY` or `RESEND_KEY`: switches on 6-digit email codes. Students then prove their
  university with their university email, and only meet students at the same university.
- `EMAIL_FROM` (optional): the sender, such as `UniCircle <codes@your-domain>`. With Brevo it
  defaults to the account's confirmed sender.
- `OWNER_EMAILS` (optional): the app owner's own email addresses, separated by commas. An account
  that confirms one of these with a code is the admin. The admin can find and add students at every
  university, sees every flatmate listing, and gets a "Welcome admin" email. Students at other
  universities still don't find the admin in search, but can reply to them. Take an address out to
  end its admin access.
