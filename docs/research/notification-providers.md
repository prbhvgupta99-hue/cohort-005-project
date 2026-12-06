# Which hosted notification provider fits Cadence?

Research for issue #8 (child of the map, #7 "Notifications in Cadence"). This ticket gathers facts. The choice is made in a later ticket (#11).

Researched on 2026-12-06 against official pricing pages and official docs, and against the published npm packages. I checked versions with `npm view` and read the code with `npm pack` on the same date. Numbers in brackets point to the Sources list at the end.

Cadence context: React Router 8 with SSR, a Node server and SQLite through Drizzle. The in-app feed is the main Channel, and email and browser web push are also in scope. Cadence has no mobile app. The provider must be hosted, with a free tier that covers development and a small launch. DevUI user switching puts a numeric `userId` in the session.

## The short answer

**Knock first, Novu Cloud a close second, then Courier, with MagicBell last.**

- **Knock** has the best free tier for Cadence's needs: 10,000 messages a month, no hard cap, unlimited environments and unlimited feeds. Its React feed is also the most mature. The SDK marks itself for SSR with `"use client"`, it offers both styled components and headless hooks, and the signed user token is optional in development. The gaps are no first-party web push (it goes through FCM), no prebuilt preferences *component* (only a `usePreferences` hook or a hosted preference page), and a big first paid step at $250 a month.
- **Novu Cloud** is the most complete out of the box. `<Inbox />` has a built-in Preferences view, it lets Cadence mark workflows "critical" so they can't be turned off, and its React package ships a dedicated SSR build. Its first paid step is the cheapest at $30 a month. The blocker is the free tier's **5-workflow cap**. Cadence has four roles and many event types, so it will probably hit that cap before launch. Activity logs are also kept for only 24 hours.
- **Courier** has a prebuilt `<CourierPreferences>` component and a Test environment with a safe test email provider. But the feed needs a server-issued JWT from day one, the React SDK is a wrapper around web components with no SSR guidance, and the Business plan bills every send at $0.005, including the first 10,000.
- **MagicBell** is the only one with first-party browser web push: you bring your own VAPID keys, and it ships a `WebPushButton` and a `UserPreferences` component. But the free tier is 1,000 deliveries a month, 10 times smaller than the others, and the next step is $249 a month. It also supports the fewest email providers, and its docs say nothing about SSR or a test mode.

## Comparison table

| Criterion | **Knock** | **Novu Cloud** | **Courier** | **MagicBell** |
|---|---|---|---|---|
| **React in-app feed** | `@knocklabs/react` 0.15.1, peer React `^17 \|\| ^18 \|\| ^19`. Styled: `NotificationIconButton`, `NotificationFeedPopover`, `NotificationFeed`. Headless: `useKnockFeed`, `useNotifications`, `useNotificationStore` [K5][N0] | `@novu/react` 3.21.1, peer React `^18 \|\| ^19`. Styled: `<Inbox />` (bell, popover, preferences), with a `routerPush` prop for client-side navigation. Headless: `useNotifications`, `useCounts`, `usePreferences`, `useNovu` [V5][N0] | `@trycourier/courier-react` 9.3.7, peer React `>=18`. `<CourierInbox />`, `<CourierInboxPopupMenu />`, `<CourierToast />`, `useCourier()`. Built on Courier web components (`courier-ui-inbox`) [C5][N0] | `@magicbell/react` 1.14.0, no React peer declared. `ContextProvider`, `Inbox`, `FloatingInbox`, `InlineNotification`, `ToastContainer`. Components take render props, and no hooks are documented [M4][N0] |
| **SSR under React Router 8** | Bundle starts with `"use client"`. The provider opens its socket only in the browser [N0]. No React Router guide, though `next` and `@tanstack/react-router` are optional peers. *Not tested at runtime.* | Package `exports` send non-browser imports to `dist/esm/server/index.js`, a server build where `<Inbox />` renders a placeholder and the browser build mounts the real one [N0]. Docs show only Next.js (`'use client'`) and plain React [V5]. *Not tested at runtime.* | No SSR guidance in the docs [C5]. Rendering uses custom elements (web components). **Unverified:** it may need a client-only wrapper. | No SSR guidance [M4]. Some entry files carry `"use client"` [N0]. **Unverified.** |
| **Email Channel: providers** | 13: Amazon SES, Cloudflare Email, MailerSend, Mailgun, Mailjet, Mailtrap, Mandrill, Postmark, Resend, SendGrid, SMTP, SparkPost, plus a "Knock" provider for testing only [K1] | 19, including SendGrid, SES, Resend, Postmark, Brevo, Mailgun, Mailjet, SparkPost, Mandrill, MailerSend, Mailtrap, Plunk and custom SMTP, plus a demo provider for testing [V1] | About 13, including SendGrid, SES, Postmark, Resend, Mailgun, SMTP and Gmail, with automatic failover to a second provider [C3] | 5: Amazon SES, Mailgun, Ping Email, SendGrid, SMTP [M1] |
| **Email Channel: templating** | Drag-and-drop block editor, a raw HTML/CSS editor, MJML, shared layouts, and an auto-generated text version [K1]. The overview page doesn't name the variable syntax. | Visual block editor or code editor, with `{{payload.*}}` variables [V1] | Design Studio template editor, and SendGrid Dynamic Templates can be imported [C3] | HTML templates with `{{var}}` placeholders. The source is a marketing page, not reference docs [M6] |
| **Browser web push** | **No first-party web push.** Knock's own tutorial routes it through FCM with a Firebase service worker, and the token is saved as FCM channel data [K2] | Through providers: FCM (web), Pushpad, OneSignal, Pusher Beams. No native VAPID channel [V2][V2b] | Through providers: FCM (Android, iOS and web), OneSignal web, NowPush [C4]. "Courier Push" is in-app WebSocket toasts, not browser push [C4] | **First-party Web Push channel** with your own VAPID keys (`PUT /integrations/web_push`), plus a `WebPushButton` component that needs a service worker [M2][M4] |
| **User preferences: model** | Categories, workflows, channel types, single channels, per-tenant defaults and conditions [K3] | Global, per workflow and per channel. **Critical workflows** can't be opted out of [V3] | Subscription topics with an OPTED_IN, OPTED_OUT or REQUIRED default, per-channel `custom_routing`, and per-tenant settings [C6] | Per category and per channel, plus topic subscriptions [M5] |
| **User preferences: prebuilt UI** | No React component. Options are a **hosted** preference center (signed URL, `default` set only) or your own UI using `usePreferences` [K3][K4][N0] | **Yes.** The Preferences view inside `<Inbox />` [V3] | **Yes.** `<CourierPreferences>` (themeable), a hosted preference page and a headless `useCourier().preferences` [C7] | **Yes.** `UserPreferences` component [M4] |
| **Node server SDK** | `@knocklabs/node` 1.41.1: `knock.workflows.trigger(key, { recipients, data })` [K6][N0] | `@novu/api` 3.21.0: `novu.trigger({ workflowId, to: { subscriberId }, payload })` [V6][N0] | `@trycourier/courier` 10.4.3, send API [N0] | `magicbell-js` 2.0.1, a browser and Node client [M3][N0] |
| **Identity and sync** | Users are keyed by a string id. Inline recipient objects on trigger identify or update the user, so no sync step is needed beforehand [K6] | Subscribers are keyed by `subscriberId`. An unknown subscriber is created automatically on trigger [V6] | Profiles keyed by `user_id` *(the send/profile API wasn't re-checked in this pass, flagged)* | Users keyed by `external_id` or email *(from the API reference, not re-checked in depth, flagged)* [M3] |
| **Feed authentication** | Public key plus `user.id` by default. Optional "enhanced security": an RS256 JWT signed on the server with `signUserToken` [K4] | `applicationIdentifier` plus `subscriberId`. Optional HMAC `subscriberHash` (HMAC-SHA256 of `subscriberId` with the secret key). Once enabled, the Inbox won't load without it. Recommended for production [V4] | **JWT required.** The server calls `POST /auth/issue-token` with scopes `user_id:<id> inbox:read:messages inbox:write:events` (plus `read:preferences write:preferences`). The SDK doesn't refresh tokens, and with no `expires_in` the token never expires [C1] | **User JWT required**, generated on your server from the project API key and secret [M3][M4] |
| **Free tier** | Free: **10,000 messages a month, not hard-capped**, unlimited feeds, unlimited environments, unlimited team members, preferences included [K0] | Free: **10,000 workflow runs a month**, **5 workflows**, 2 environments (Dev and Prod), 3 team members, **24-hour activity retention**, all channels [V0] | Developer: **10,000 sends a month**. One template sent across several channels counts as one send. To go past 10,000 you add a card and move to Business [C0] | Builder: **1,000 deliveries a month**, 1 project, unlimited users and team members [MP] |
| **First paid step** | Starter: **$250 a month** for 50,000 messages, then $0.005 each [K0] | Pro: **from $30 a month** for 30,000+ runs, then $1.20 per 1,000. 20 workflows, 7-day retention [V0] | Business: **$0.005 per send, every send billed**, with no included allowance [C0] | Startup: **$249 a month** for 50,000 deliveries, then $0.0025 each [MP] |
| **Local dev and test** | Development and Production environments (more if you want, all plans), with separate users and keys per environment. Changes are committed and promoted upwards. A new environment sends nothing until credentials are set. Knock test email provider. CLI and Management API [K0][K1][K7]. No dedicated "test mode" flag documented. | Dev and Prod environments with separate keys and subscribers. Publish from Dev to Prod in the dashboard or API, including `dryRun`. Demo email provider. `npx novu dev` tunnel for Framework (code-first) workflows [V1][V7][V8]. No test mode documented. | Production and Test environments in every workspace, with separate templates, keys and logs. The Test environment includes a testing email provider that sends only to the signup address. A Mock key (no real delivery) is **Enterprise only**. Test sends count toward billing [C2][C0] | Separate projects for staging and production are recommended, but Builder allows **1 project** [M7][MP]. Broadcasts from the dashboard and a CLI for testing. No test mode documented. |

## Ranked shortlist and trade-offs

1. **Knock.** The best balance for an in-app-first product on a free tier.
   - For: The 10,000-message free tier has no hard cap, and there's no workflow limit on the pricing page. Environments are unlimited on every plan. The React feed is mature and offers both styled and headless options, with an SSR marker. The token is optional in development, which fits DevUI user switching, and enhanced security can be turned on for production. Recipients are identified inline, so no user sync job is needed. The preference model is rich (category, workflow, channel).
   - Against: Web push needs a Firebase project and service worker (FCM). There's no prebuilt preferences component, so `settings.tsx` gets a custom UI on `usePreferences` or links to the hosted page. The jump from free to paid is steep ($0 to $250 a month). Knock counts *messages*, which I read as one per channel delivery (*interpretation, not stated on the pricing page*). So one Notification sent to in-app, email and push could use 3 of the 10,000.
2. **Novu Cloud.** Most features included, and the cheapest upgrade.
   - For: The preferences UI is built into `<Inbox />`, and critical workflows can't be opted out of, which matches "what can't be turned off" on the map. The React package has a real server build for SSR. HMAC auth is simple, and the paid step is gentle ($30 a month).
   - Against: The **free tier allows only 5 workflows**. Cadence will probably need more than 5 Notification types across Student, Instructor, Platform Admin and Team Admin, which forces Pro ($30 a month) at or before launch. Activity is kept for 24 hours, which makes debugging hard. Web push goes through FCM, Pushpad or OneSignal.
3. **Courier.** Strong preferences and a clean test environment, but the most friction for the feed.
   - For: The prebuilt `<CourierPreferences>` with REQUIRED topics, the most email providers after Novu, provider failover, and a Test environment with a safe email provider. One send covers every channel of a template, which is the most generous counting for multi-channel Notifications.
   - Against: A server-minted JWT is needed from day one, and the SDK doesn't refresh it. Courier offers no SSR guidance for a web-component UI. The upgrade bills every send at $0.005. The Mock key is Enterprise only, so tests have to mock at Cadence's own boundary.
4. **MagicBell.** The best web push story, but the free tier is too small.
   - For: First-party VAPID web push, no Firebase needed, and prebuilt `WebPushButton` and `UserPreferences` components.
   - Against: The free tier is **1,000 deliveries a month** and allows 1 project, so there's no separate dev and production project for free. The next step is $249 a month. It has 5 email providers, a user JWT is required, and the docs are thin on SSR, hooks and testing.

## Applies to all four

- Whatever the provider, Cadence should call it through one thin server module (for example `app/lib/notifications.server.ts`) so vitest can mock that boundary. None of the free tiers offers a documented "no real delivery" mode except Courier's Enterprise-only Mock key.
- IDs are strings in all four, so convert Cadence's numeric `userId` with `String(userId)`.

## Not verified (flagged)

- **SSR under React Router 8 has not been tested at runtime for any of the four.** I ran a render-to-string smoke test in plain Node, but the sandbox blocked it. The SSR rows come from reading the published package code and the docs. Prototype the feed's hydration before deciding.
- Knock: what counts as a "message" on the pricing page (per channel delivery or per workflow run). The variable syntax for email templates isn't named on the email overview page. There's no dedicated test mode.
- Novu: what the asterisk on "100*" workflows (Team plan) means. Whether the Development environment delivers real email and push.
- Courier: whether Inbox and Preferences are on the free Developer plan. The pricing page doesn't list per-plan features. The environment key prefixes (`pk_` and others) are inconsistent across Courier's docs.
- MagicBell: SSR behavior, the exact User JWT claims (the official "User Auth" section wasn't found, and the only example is a blog post), browser support for web push (Safari isn't confirmed), and whether overage applies on the free Builder plan.
- Knock's web push guidance comes from a Knock tutorial page, not the integration reference. The integration reference labels FCM as "Android" [K2].

## Sources

Pricing (fetched 2026-12-06)
- [K0] Knock pricing: https://knock.app/pricing
- [V0] Novu pricing: https://novu.co/pricing
- [C0] Courier pricing: https://www.courier.com/pricing
- [MP] MagicBell pricing: https://www.magicbell.com/pricing

Knock
- [K1] Email overview (providers, editor, MJML, layouts): https://docs.knock.app/integrations/email/overview
- [K2] Push overview: https://docs.knock.app/integrations/push/overview and the web push via FCM tutorial: https://docs.knock.app/tutorials/sending-web-push-notifications-with-fcm
- [K3] Preferences overview: https://docs.knock.app/preferences/overview
- [K4] In-app security and authentication (enhanced security, `signUserToken`): https://docs.knock.app/in-app-ui/security-and-authentication. React preferences guide: https://docs.knock.app/in-app-ui/react/preferences
- [K5] React feed: https://docs.knock.app/in-app-ui/react/feed
- [K6] Trigger API (inline identification): https://docs.knock.app/send-notifications/triggering-workflows/api
- [K7] Environments: https://docs.knock.app/concepts/environments

Novu
- [V1] Email integrations: https://docs.novu.co/platform/integrations/email
- [V2] Push integrations: https://docs.novu.co/platform/integrations/push
- [V2b] FCM (web push link override): https://docs.novu.co/platform/integrations/push/fcm and Pushpad: https://docs.novu.co/platform/integrations/push/pushpad
- [V3] Preferences (critical workflows, Inbox preferences view): https://docs.novu.co/platform/concepts/preferences
- [V4] Prepare for production (HMAC): https://docs.novu.co/platform/inbox/prepare-for-production
- [V5] Inbox setup: https://docs.novu.co/platform/inbox/setup-inbox
- [V6] TypeScript server SDK: https://docs.novu.co/platform/sdks/server/typescript
- [V7] Environments: https://docs.novu.co/platform/concepts/environments
- [V8] `npx novu dev`: https://docs.novu.co/framework/studio

Courier
- [C1] Inbox authentication (JWT, scopes, expiry): https://www.courier.com/docs/platform/inbox/authentication
- [C2] Workspaces and environments: https://courier.com/docs/platform/workspaces/environments-api-keys
- [C3] Email providers: https://courier.com/docs/external-integrations/email/intro-to-email
- [C4] Push overview: https://www.courier.com/docs/external-integrations/push/intro-to-push
- [C5] Inbox overview (React SDK): https://www.courier.com/docs/platform/inbox/inbox-overview
- [C6] Preferences: https://www.courier.com/docs/platform/preferences/intro
- [C7] Embedding preferences (`<CourierPreferences>`): https://www.courier.com/docs/platform/preferences/embedding-preferences

MagicBell
- [M1] Docs home (channels, email providers, SDKs): https://www.magicbell.com/docs
- [M2] Web Push channel (VAPID): https://www.magicbell.com/docs/channels/web_push
- [M3] API authentication (Project and User JWT): https://www.magicbell.com/docs/api/authentication. API v2 reference: https://www.magicbell.com/docs/api/reference. JS client: https://www.magicbell.com/docs/libraries/magicbell-js
- [M4] React components: https://www.magicbell.com/docs/libraries/magicbell-react
- [M5] Primitives (preferences model): https://www.magicbell.com/docs/primitive and in-app channel: https://www.magicbell.com/docs/channels/in_app
- [M6] Workflows (email templates, marketing page): https://www.magicbell.com/workflows
- [M7] Quick start (projects per environment): https://www.magicbell.com/docs/quick-start

npm
- [N0] `npm view <pkg> version peerDependencies` and `npm pack` inspection on 2026-12-06 of `@knocklabs/react`, `@knocklabs/node`, `@novu/react`, `@novu/api`, `@trycourier/courier-react`, `@trycourier/courier`, `@magicbell/react` and `magicbell-js`. Checked for the `"use client"` markers, the `exports` conditions (Novu's server build) and the exported component and hook names.
