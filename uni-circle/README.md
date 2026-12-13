# Uni Circle

The smart student app for UK universities. Expo (React Native) + Supabase.

## What you need installed

- **Node.js 22** or newer
- **Docker Desktop**, running. The local Supabase database runs inside it.
- **Expo Go** on your phone (App Store / Play Store), or an iOS Simulator / Android Emulator

You don't install the Supabase CLI yourself. The npm scripts run it with `npx`.

## First-time setup

```bash
cd uni-circle
npm install
npm run db:start        # first run downloads Supabase (a few minutes)
```

`db:start` prints some URLs and keys. Then:

```bash
cp .env.example .env
```

Open `.env` and fill in:

- `EXPO_PUBLIC_SUPABASE_URL`: see "Which URL?" below
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the **Publishable key** from `db:start`

### Which URL?

Your phone can't reach `127.0.0.1` on your computer, because on the phone that address means the phone itself.

| Running the app on… | Use |
|---|---|
| iOS Simulator | `http://127.0.0.1:54321` |
| Android Emulator | `http://10.0.2.2:54321` |
| A real phone on the same Wi-Fi | `http://<your computer's IP>:54321`, e.g. `http://192.168.1.20:54321` |

To find your computer's IP: on a Mac, System Settings → Wi-Fi → Details. On Windows, run `ipconfig`.

## Run the app

```bash
npm start
```

Then scan the QR code with your phone's camera (iOS) or Expo Go (Android). Or press `i` for the iOS Simulator, or `a` for the Android Emulator.

### Signing in locally

Locally, no real emails are sent. Supabase catches them in a test inbox at
**http://127.0.0.1:54324**. Sign in with any email on a seeded university domain, such as `you@ucl.ac.uk`, then open that inbox to read the 6-digit code.

## Tests

```bash
npm test             # app unit tests (Jest)
npm run test:db      # database security tests (needs db:start running)
npm run typecheck    # TypeScript strict check
```

## Database changes

- `supabase/migrations/` holds the database changes, applied in order.
- `supabase/seed.sql` holds the universities list. Add a line there to add a university.
- `npm run db:reset` rebuilds the local database from scratch. It deletes all local data.

### Make yourself an admin (for the reports review screen)

Run this in the SQL editor. Locally that's at http://127.0.0.1:54323.

```sql
update profiles set is_admin = true
where id = (select id from auth.users where email = 'you@ucl.ac.uk');
```

## Going live on hosted Supabase (when you're ready)

1. Create a project at supabase.com. Pick a London (eu-west-2) region for UK students.
2. Link it and push the database:
   ```bash
   npx supabase@3 login
   npx supabase@3 link --project-ref <your-project-ref>
   npx supabase@3 db push
   ```
3. Paste `supabase/seed.sql` into the dashboard's SQL editor and run it.
4. Set up email in the dashboard:
   - Under **Authentication → Emails**, edit both the "Confirm signup" and "Magic link" templates to show `{{ .Token }}`. You can copy `supabase/templates/otp-code.html`.
   - Supabase's built-in email sender only allows a handful of emails an hour. For real students, set up custom SMTP (e.g. Resend, Postmark) under **Authentication → Emails → SMTP**.
5. Put the hosted project's URL and publishable key in `.env`.

## Never commit secrets

`.env` is git-ignored. AI keys (Claude, Deepgram) never go in the app. They live in Supabase Edge Function secrets, which we set up in stage 4.
