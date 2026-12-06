# Use Knock as the notification provider, on its free tier

Cadence sends Notifications through Knock, a hosted provider. The in-app feed is the main Channel, and Knock has the most mature React feed of the providers we compared. Its free tier (10,000 messages a month, unlimited environments) covers development and a small launch. Cadence stays on that free tier: v1 must fit within 10,000 messages a month. Every call to Knock goes through one server module, `app/lib/notifications.server.ts`, so the provider can be replaced.

## Considered Options

- **Novu Cloud.** It has a built-in preferences view, "critical" workflows, and the cheapest paid plan ($30 a month). We rejected it because its free tier allows only 5 workflows and v1 has 6 Notifications, so we would pay from launch. It also keeps activity logs for only 24 hours. Novu is the named fallback.
- **MagicBell.** It is the only provider with built-in browser web push. We rejected it because its free tier is 1,000 deliveries a month and 1 project, which leaves no free development project. Web push reaches few users, so it should not decide the provider.
- **Courier.** We rejected it because the feed needs a server-issued JWT from day one, it has no SSR guidance for its web-component UI, and the paid plan bills every send.

## Consequences

- Knock has no built-in web push. If web push ships, Cadence also needs Firebase (FCM): a second vendor, the Firebase JS SDK and `firebase-messaging-sw.js`.
- Knock keeps sending after 10,000 messages a month and expects you to upgrade. It has no hard cap. When usage passes about 80% of the free tier, the team decides again between Knock Starter ($250 a month) and moving to Novu Pro ($30 a month).
- Without Knock's enhanced security, Knock's public key and a user id are enough to read that user's feed, and Cadence user ids are sequential integers. Enhanced security is therefore on in every Knock environment, development included, and Cadence signs a short-lived user token on the server for the feed.
- Knock has no ready-made preferences component, so `settings.tsx` builds its own UI on `usePreferences`.
- When this ADR was written, nobody had run Knock's feed under React Router 8 SSR. The feed prototype checks this. If it fails, Cadence switches to Novu.
