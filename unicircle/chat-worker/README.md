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

## Tests

```sh
npm test            # every suite
npm test account    # one suite: safety, admin, owner, verify, verify-off or account
```

Each suite starts its own local server (`wrangler dev`, ports 8791 to 8796) with a fresh, empty
database, runs against it, and stops it. Email codes come back in the response (`DEV_CODES`), so
nothing is emailed. The suites cover sign-up and university email codes, same-university rules,
friends and messages, blocking, reports and automatic suspension, the admin and owner logins, the
App Review demo login, signing in on a new phone, Download my data, crash reports and deleting an
account.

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
- `REVIEW_EMAIL` and `REVIEW_CODE` (optional): a login for Apple's App Review team. Typing that
  email in the app and then that 6-digit code (no email is sent) puts the reviewer in a sandbox
  with two demo students who answer automatically, apart from every real student. Change the code
  after a review if you like.

Safety (what Apple asks of apps where people chat): names, courses and flatmate listings can't
contain swearing, sexual words or slurs, and slurs are starred out of messages (`src/moderation.js`,
word sorting shared with the app in `../src/lib/moderation-words.json`). Anyone can be blocked.
Reports are saved and emailed to `OWNER_EMAILS`; three different people reporting someone within a
week suspends them until the admin looks. The admin can suspend or lift a suspension from any
profile in the app.
