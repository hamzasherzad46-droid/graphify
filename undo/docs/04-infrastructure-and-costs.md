# 4. Expensive infrastructure and unit costs

Every figure has a **confidence** label:

- **Published** — found on the vendor's site or a dated source during research (December 2026);
  linked at the end. Still re-check before signing anything.
- **Quote** — the vendor does not publish prices; the range is from competitors' published prices.
- **Estimate** — our engineering estimate from typical list prices; validate with the vendor's
  calculator.

Currency: vendors bill in USD or GBP as shown. Where we convert, we assume **$1 = £0.78**; update this
at budgeting time.

## 4.1 The six expensive things, in order of risk to the budget

| # | Cost driver | Why it is expensive | How we keep it under control |
| --- | --- | --- | --- |
| 1 | **Human moderation and trust & safety operations** | Live video needs people on shift whenever it is open; reports need timely review; moderators need wellbeing support | Open Stranger Chat only during staffed hours at first; automate triage; route by severity; measure reports per 1,000 sessions |
| 2 | **Live video moderation (automated)** | Every frame sampled from every stream is a paid API call | On-device classifier first (free, instant blur); server-side sampling concentrated at the start of each pairing and on new or flagged accounts; self-hosted GPU classifier once volume justifies it |
| 3 | **AI Best Friend inference** | Cost scales with messages × tokens, and free-tier usage can be large | Daily caps per tier; prompt caching; short system prompt; summarised memory instead of long history |
| 4 | **Age assurance and identity checks** | Paid per check, every new user, plus document fallbacks | Facial age estimation first, documents only for the borderline band; never re-check without a reason |
| 5 | **App store commission** | 15–30% of subscription revenue | Web checkout for web users; follow the CMA steering decision for UK links |
| 6 | **Media storage and delivery** | Photos, voice and video messages grow forever | Re-encode to efficient formats, size limits, retention policy for message media, CDN with zero-egress object storage where possible |

## 4.2 Unit costs

| Item | Unit cost | Confidence | Notes |
| --- | --- | --- | --- |
| Facial age estimation | ~$0.10 per check (Didit published); Yoti, Persona do not publish | Quote | Expect $0.10–$0.50 depending on vendor and volume |
| ID document + selfie verification | $0.80 / $1.39 / $1.89 per verification on Veriff self-serve tiers, with $49 / $99 / $209 monthly minimums | Published | Used only when the age estimate is inside the buffer (e.g. estimated under 25) |
| SMS one-time code (Twilio Verify) | $0.05 per successful verification **plus** the UK SMS channel fee | Published (base fee) / Estimate (UK channel ≈ $0.05) | ≈ $0.10 per phone verification all-in |
| Transactional email (Amazon SES) | ~$0.10 per 1,000 emails | Estimate | Postmark is simpler and costs more per email |
| Image moderation (Hive visual moderation) | $3.00 per 1,000 images; annual contract for full access | Published | Amazon Rekognition is ~$1.00 per 1,000 images per a secondary source (*verify*) |
| Live video (LiveKit Cloud) | Ship plan: 150,000 WebRTC participant-minutes included, then $0.0005/min; Scale plan: 1.5M included, then $0.0004/min. Monthly fees reported as $50 (Ship) and $500 (Scale) by third parties | Published (overage) / Estimate (plan fee) | A 1:1 call costs 2 participant-minutes per minute; a startup programme offers a year of Scale |
| AI — Claude Opus 5.5 | $4 / MTok input, $20 / MTok output, cache reads $0.20 / MTok | Published (Anthropic) | Current default model |
| AI — Claude Sonnet 5.5 | $2 / MTok input, $10 / MTok output, cache reads $0.10 / MTok | Published | |
| AI — Claude Haiku 5.5 | $0.10 / MTok input, $0.50 / MTok output (prompts up to 100K tokens) | Published | |
| Card payments (Stripe UK) | 1.5% + 20p standard UK cards; 1.9% + 20p premium UK cards; +2% if currency conversion | Published | Connect adds platform fees (per active account and payout) — get Stripe's current Connect quote |
| App store commission | Apple 15% (Small Business Program, under $1M/year) or 30%; Google Play 15% on subscriptions | Estimate (long-standing published rates; re-check) | |
| Cinema showtimes API | UK Cinema API Pro plan £49/month (cinemas, films, booking links); MovieGlu by quote with a free sandbox | Published / Quote | |
| Ticketmaster Discovery API | Free API key; affiliate commission via Impact, rate set per market | Published | No commission on presales and first 24 h of on-sales |

## 4.3 Worked examples

### AI Best Friend cost per message

Assumptions per message: 1,500-token system prompt and persona (cached), 300 tokens of memory
(cached), 2,000 tokens of recent history (cached except the newest turn), ~250 tokens written to
cache, 50 new input tokens, 300 output tokens including thinking at low effort.

| Model | Cache reads | Cache write (≈1.25× input) | New input | Output | **≈ per message** | **≈ per 1,000 messages** |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 | 3,800 × $0.20/M = $0.00076 | 250 × $5/M = $0.00125 | 50 × $4/M = $0.0002 | 300 × $20/M = $0.006 | **$0.0082** | **$8.20** |
| Claude Sonnet 5.5 | 3,800 × $0.10/M = $0.00038 | 250 × $2.50/M = $0.00063 | 50 × $2/M = $0.0001 | 300 × $10/M = $0.003 | **$0.0041** | **$4.10** |
| Claude Haiku 5.5 | negligible | 250 × $0.125/M ≈ $0.00003 | ≈ $0.00001 | 300 × $0.50/M = $0.00015 | **≈ $0.0002** | **≈ $0.20** |

Per user per month:

| Usage | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 |
| --- | --- | --- | --- |
| Free tier, average 5 messages/day (150/month) | $1.23 | $0.62 | $0.03 |
| Premium, average 30 messages/day (900/month) | $7.39 | $3.69 | $0.20 |

**Decision needed (product owner):** which model serves which tier. Our engineering default is
Claude Opus 5.5 (the current most capable general model). Using a cheaper model for the free tier is
a cost/quality trade-off that should be decided on an evaluation of real conversations (tone,
humour, safety behaviour in the crisis protocol), not assumed. We will build the model choice as
configuration per tier so it can change without a release.

### Stranger Chat cost per session

Assumptions: average pairing lasts 3 minutes (many end with "Next" in seconds); both participants
are relayed by the SFU; server-side moderation samples 2 frames per participant in the first
20 seconds and 1 per minute after that (≈ 5 frames per participant per session).

| Component | Calculation | ≈ per session |
| --- | --- | --- |
| Video relay (LiveKit overage) | 2 participants × 3 min × $0.0005 | $0.003 |
| Frame moderation (Hive) | 10 frames × $0.003 | $0.030 |
| Frame moderation (Rekognition, *verify*) | 10 frames × $0.001 | $0.010 |

**Moderation, not video, is the cost.** At 100,000 sessions a month: video ≈ $300, moderation
≈ $1,000–$3,000. A self-hosted open-source classifier on a single GPU instance can classify far more
frames per hour than this, for a fixed monthly cost; plan the switch when automated moderation
spend passes roughly $3,000/month.

### Human moderation for Stranger Chat (the largest line)

Minimum safe staffing: 2 moderators on shift whenever Stranger Chat is open (redundancy and
wellbeing). Opening 7 hours a day, 7 days a week = 98 moderator-hours per week ≈ 2.5 full-time
equivalents before leave and training.

| Model | Rate | ≈ per month |
| --- | --- | --- |
| Outsourced trust & safety provider | £18–£30 per moderator-hour (*Estimate*) | £7,600–£12,700 |
| In-house, UK | 3 FTE at £26k–£32k salary + ~25% on-costs | £8,100–£10,000 |

Plus a trust & safety lead, specialist wellbeing support for moderators, and tooling.

### Age assurance per verified user

Facial estimation for everyone ($0.10–$0.50) + document check for ~20% in the buffer band
($0.80–$1.89) ⇒ **≈ $0.26–$0.88 per verified user** ≈ £0.20–£0.69. At 10,000 new verified users a
month: £2,000–£6,900.

## 4.4 Platform infrastructure (AWS London, eu-west-2)

Estimate for production at closed-beta and early-launch scale (up to ~10,000 monthly active users),
plus a staging environment at about 40% of production.

| Component | Production | Confidence |
| --- | --- | --- |
| API + realtime + workers on ECS Fargate (3–4 small tasks) | $60–$120 | Estimate |
| PostgreSQL on RDS, Multi-AZ, small Graviton instance, 100 GB gp3, 7-day backups | $150–$220 | Estimate |
| Redis-compatible cache (ElastiCache Valkey, small) | $30–$60 | Estimate |
| Load balancer, NAT gateway, data transfer | $70–$120 | Estimate |
| S3 + CloudFront for media | $10–$60 | Estimate |
| WAF, KMS, Secrets Manager, CloudWatch logs and metrics | $40–$90 | Estimate |
| **Production total** | **$360–$670 (≈ £280–£520)** | |
| **With staging** | **≈ £400–£730 per month** | |

Other tools (list prices, *Estimate*): Sentry team plan, PostHog EU cloud (free tier covers the beta),
Expo EAS build plan, RevenueCat (free until a monthly revenue threshold, then a percentage),
GitHub, Google Workspace, password manager, Apple Developer Program ($99/year), Google Play Console
($25 once). Budget **£300–£600 per month** for these at beta scale.

## 4.5 Monthly running cost scenarios

Excluding salaries, legal and marketing. Ranges reflect vendor choice. New verified users per month
are assumed at 50% of MAU in the beta and city launch and 40% in Phase 3. AI assumes 40% of MAU use
AI Best Friend, 5% of them Premium, and spans Claude Haiku 5.5 (low end) to Claude Opus 5.5 (high end)
for every tier.

| Scenario | MAU | Infra + tools | Age checks (new users) | Messaging & media moderation | Stranger Chat (auto + human) | AI Best Friend | **Total / month** |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Closed beta (London) | 1,000 | £700–£1,300 | £100–£350 | <£50 | off | off | **≈ £0.9k–£1.7k** |
| City launch, Phase 2 | 10,000 | £1,000–£1,800 | £1,000–£3,500 | £100–£300 | £8,500–£14,000 | off | **≈ £10.6k–£19.6k** |
| Phase 3 with AI | 25,000 | £1,500–£2,500 | £2,000–£7,000 | £250–£700 | £9,000–£15,000 | £300–£12,000 | **≈ £13k–£37k** |

The Stranger Chat line dominates. If the product owner wants a cheaper launch, the most effective
lever is delaying Stranger Chat or shortening its open hours, not cutting infrastructure.

## Sources

- Anthropic model pricing (Claude API reference, cached 2026-11-03) — model table in the Claude API documentation
- LiveKit pricing: https://livekit.com/pricing and https://docs.livekit.io/home/cloud/pricing/
- Hive pricing: https://thehive.ai/pricing ; annual contract note: https://docs.thehive.ai/docs/visual-content-moderation
- Veriff self-serve tiers (via comparison): https://www.signzy.com/blogs/veriff-alternatives
- Didit published age-estimation price (competitor of Yoti): https://didit.me/blog/didit-vs-yoti/
- Twilio Verify pricing: https://www.twilio.com/en-us/user-authentication-identity/pricing/verify
- Stripe UK pricing: https://stripe.com/gb/pricing
- UK Cinema API pricing: https://uk-cinema-api.co.uk/pricing ; MovieGlu: https://developer.movieglu.com/
- Ticketmaster affiliate and Discovery API: https://developer.ticketmaster.com/support/faq/
