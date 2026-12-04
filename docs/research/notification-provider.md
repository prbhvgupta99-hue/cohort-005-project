# Which notification provider fits Cadence?

Research for issue #2. Researched 2026-12-04 against official pricing pages, official docs, and the published npm packages (versions checked with `npm view` / `npm pack` on that date).

Cadence context: React Router 8.3.0 (SSR), React 19.2, Node server, and DevUI user switching that sets a numeric `userId` in the `cadence_session` cookie (`app/lib/session.ts`). Scope: in-app notifications only (bell + feed). Self-hosting is not needed.

## Recommendation: Knock

Knock is the best fit on all four criteria, in priority order:

1. **The free tier is the most generous for an in-app-only use case.** It gives 10,000 messages a month, unlimited stored users, the in-app feed included, and no credit card. Usage over the limit is not hard-capped.
2. **The React package supports React 19 and is SSR-safe by design.** `@knocklabs/react` ships `"use client"` in its bundle, and its `KnockProvider` has an `enabled` prop that defers connecting until identity is ready.
3. **One server call triggers a notification.** `client.workflows.trigger(key, { recipients, data })` in `@knocklabs/node`. Recipients can be identified inline at trigger time, so Cadence users never need to be synced ahead of time.
4. **The user-token step is optional in development.** By default the client authenticates with the public key plus a user id. That maps directly to DevUI switching: the root loader reads `userId` from the session and passes it to `KnockProvider`. For production, enable "enhanced security mode" and sign an RS256 JWT server-side with `signUserToken` from `@knocklabs/node`.

Novu is a close second. Use it if its free-tier limits (5 workflows, 24h activity retention) are acceptable and you prefer an HMAC hash over a JWT. Courier and MagicBell both *require* a server-minted JWT from day one, and MagicBell's free tier is 10x smaller.

## Comparison

| | **Knock** | **Novu** | **Courier** | **MagicBell** |
|---|---|---|---|---|
| Free plan | Developer: 10,000 messages/mo, unlimited users, in-app feed included, no card, not hard-capped [1] | Free: 10,000 workflow runs/mo, unlimited subscribers, Inbox included, **max 5 workflows**, 24h activity retention, 3 team members, no card [2] | Developer: 10,000 sends/mo; pricing page doesn't say whether Inbox is included [3] | Builder: **1,000 deliveries/mo**; each channel reached counts as a delivery [4] |
| React package (latest) | `@knocklabs/react` 0.15.1 | `@novu/react` 3.21.1 | `@trycourier/courier-react` 9.3.6 | `@magicbell/react` 1.14.0 |
| React 19 | Yes (peer `^17 \|\| ^18 \|\| ^19`) | Yes (peer `^18 \|\| ^19`) [6] | Yes (peer `>=18`) | Not declared in package; legacy `@magicbell/magicbell-react` peer `>=18.3.1` |
| Bell/feed components | `NotificationIconButton`, `NotificationFeedPopover`, `NotificationFeed`, plus headless hooks [5] | `<Inbox />` (bell + popover), has a `routerPush` prop for React Router `navigate` [6][7] | `<CourierInbox />`, `<CourierToast />`, `useCourier()` hook [11] | Provider from `@magicbell/react/context-provider` [12] |
| SSR notes | Bundle starts with `"use client"`; `enabled` prop defers connection [9] | Docs' Next.js example uses `'use client'`; no other SSR guidance [6] | Built on web components (`@trycourier/courier-ui-core`); no SSR guidance found | None found |
| Node trigger | `@knocklabs/node`: `client.workflows.trigger('key', { recipients: ['id'], data })`; inline recipient objects allowed [8][9] | `@novu/api`: `novu.trigger({ workflowId, to: { subscriberId }, payload })`; unknown subscriber auto-created [7][10] | `@trycourier/courier` (send API) | REST/SDK; recipients by `external_id` or email |
| Client auth as a user | Public key + `user.id`. Optional "enhanced security": RS256 JWT (`sub` = user id) signed with `signUserToken` [8] | `applicationIdentifier` + `subscriberId`. Optional HMAC: `subscriberHash = HMAC-SHA256(secretKey, subscriberId)`, toggled per environment [10] | **Required**: server mints JWT via `POST /auth/issue-token` with scopes `user_id:<id> inbox:read:messages inbox:write:events`; client calls `signIn({ userId, jwt })`; no auto refresh [11] | **Required**: `token` (User JWT) prop on provider, generated server-side [12] |
| Token needed in dev? | No (enhanced security is off by default; docs suggest keeping it off in dev) [8] | No (opt-in toggle) [10] | Yes | Yes |

## How Knock maps onto Cadence

- **Trigger (server).** From an action or service, call `new Knock({ apiKey: process.env.KNOCK_API_KEY })` and `knock.workflows.trigger("<workflow-key>", { recipients: [{ id: String(userId), name, email }], data })`. An inline recipient object identifies or updates the user in the same call [9].
- **Feed (client).** In the root layout, render `<KnockProvider apiKey={PUBLIC_KEY} user={{ id: String(userId) }}>` with `<KnockFeedProvider feedId={FEED_CHANNEL_ID}>`, `NotificationIconButton` and `NotificationFeedPopover`. Import `@knocklabs/react/dist/index.css` once [5].
- **DevUI switching.** The root loader already knows `getCurrentUserId(request)`. Pass it to the provider. When DevUI switches users, the loader revalidates, the `user.id` prop changes, and the feed follows. Give the provider a `key={userId}` if a clean remount is wanted. When no user is selected, render no provider (or `enabled={false}`).
- **Production hardening.** Turn on enhanced security in the production environment. Then, in the root loader, call `signUserToken(String(userId), { expiresInSeconds })` with `KNOCK_SIGNING_KEY` and pass the token as `userToken` [8]. Because the token is minted per request from the session, it also follows user switching.
- **Caveats.** Knock IDs are strings, so convert Cadence's numeric `userId` with `String(userId)`. The docs don't describe React Router specifically. The `"use client"` directive is the bundle's own SSR marker, but the provider opens a socket only in the browser. Verify hydration in a prototype.

## Sources

1. Knock pricing: https://knock.app/pricing
2. Novu pricing: https://novu.co/pricing
3. Courier pricing: https://www.courier.com/pricing
4. MagicBell pricing: https://www.magicbell.com/pricing
5. Knock React feed guide: https://docs.knock.app/in-app-ui/react/feed and overview https://docs.knock.app/in-app-ui/react/overview
6. Novu Inbox setup (React versions, Next.js `'use client'`, props): https://docs.novu.co/platform/inbox/setup-inbox
7. Novu React quickstart: https://docs.novu.co/platform/quickstart/react
8. Knock in-app security and authentication (enhanced security, RS256, `signUserToken`): https://docs.knock.app/in-app-ui/security-and-authentication
9. Knock trigger API (inline identification): https://docs.knock.app/send-notifications/triggering-workflows/api; `@knocklabs/node` 1.41.1 README (`client.workflows.trigger`) and `@knocklabs/react` 0.15.1 dist (`"use client"`, `enabled` prop in README), from `npm pack`
10. Novu TypeScript SDK: https://docs.novu.co/platform/sdks/server/typescript; Novu HMAC: https://docs.novu.co/platform/inbox/prepare-for-production
11. Courier Inbox authentication: https://www.courier.com/docs/platform/inbox/authentication; overview https://www.courier.com/docs/platform/inbox/inbox-overview
12. MagicBell React, identifying users: https://magicbell.com/docs/react/identifying-users
13. npm peer dependencies: `npm view <pkg> peerDependencies` for each package above, 2026-12-04
