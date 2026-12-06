# Knock setup and launch checklist

Cadence sends Notifications through Knock (ADR 0013). The code lives in `app/lib/notifications.server.ts`, but the six workflows, their feed and email templates, and the preference settings live in Knock. This file is how you set them up.

- **Part 1** sets up the Knock **Development** environment. Do it first: the six workflows have not been created yet.
- **Part 2** sets up **Production**, before launch. It must end up as secure as Development.

Never put a key in this file, in an issue or in a commit. Keys go in `.env` (gitignored) or in the host's secret settings.

## Environment variables

`app/entry.server.tsx` loads `.env` into `process.env` once at server start (`npm run dev` and `npm start`), if the file exists. A variable already set in the shell wins over `.env`. Tests never load `.env`, so they never call Knock.

| Variable                | What it is for                                                                                                                                                    | When it is missing                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `KNOCK_SECRET_API_KEY`  | Server only. Triggers the six workflows (feed and email).                                                                                                         | Nothing goes to Knock. Each Notification is written as a JSON file to `.outbox/notifications/` instead, and no feed item or email is sent.                       |
| `KNOCK_PUBLIC_API_KEY`  | Sent to the browser. The feed and the settings card use it to talk to Knock.                                                                                      | No bell in the sidebar. The settings page says "Notifications aren't configured in this environment." `/api/notifications-token` returns 404.                    |
| `KNOCK_SIGNING_KEY`     | Server only. Signs the RS256 user token that enhanced security needs (1 hour, refreshed through `/api/notifications-token`). Base-64 PEM or plain PEM, PKCS#8 (`-----BEGIN PRIVATE KEY-----`). | Same as the public key: no bell, "not configured" card. A PKCS#1 key (`BEGIN RSA PRIVATE KEY`) fails when the token is signed.                                  |
| `KNOCK_FEED_CHANNEL_ID` | The id of the in-app feed channel in Knock. Not secret.                                                                                                           | Same as the public key: no bell, "not configured" card.                                                                                                         |

- The bell and the card need all three of `KNOCK_PUBLIC_API_KEY`, `KNOCK_SIGNING_KEY` and `KNOCK_FEED_CHANNEL_ID`. Sending needs only `KNOCK_SECRET_API_KEY`. So with the secret key alone, Notifications reach Knock but nobody can see the feed.
- Each Knock environment has its own keys and signing key. Never mix Development and Production keys.
- `POSTMARK_SERVER_TOKEN` is not needed by Cadence any more: emails go out through Knock's email channel, and the Postmark token is set in that channel's settings in Knock (step 3 below).

## Part 1: Development

The keys, the signing key, enhanced security and the in-app feed channel were set up in #16. Check them, then create everything else.

### 1. Keys and enhanced security

1. In Knock, switch to the **Development** environment.
2. **Developers → API keys**: copy the public key and the secret key into `.env` as `KNOCK_PUBLIC_API_KEY` and `KNOCK_SECRET_API_KEY`.
3. On the same page, check that **Enhanced security mode** is on. If there is no signing key yet, generate one and put the private key in `.env` as `KNOCK_SIGNING_KEY`. Knock shows it only once.
4. **Channels**: open the in-app feed channel and copy its id into `.env` as `KNOCK_FEED_CHANNEL_ID`.

### 2. The `app_url` variable

The email templates turn the app-relative `data.url` into an absolute link with `{{ vars.app_url }}{{ data.url }}`.

- **Settings → Variables**: add `app_url` = `http://localhost:5173` for Development. No trailing slash.

### 3. The email channel (Postmark)

1. **Channels**: add an email channel with **Postmark** as the provider, if there is not one yet.
2. In its Development settings, set the Postmark server token and the from address `Cadence <hello@cadence.dev>`.
3. In Postmark, check that `hello@cadence.dev` (or the `cadence.dev` domain) is a verified sender.

### 4. The six workflows

Create each workflow with **exactly** the key below: the code triggers it by that key, and an unknown key fails with a 404 in the logs. Then commit it.

Rules for every workflow:

- The feed **title** is bold. The feed **detail** is plain text: do not make it bold (the prototype did, by mistake).
- The feed **action URL** is `{{ data.url }}`. It is app-relative, and the bell navigates to it inside Cadence.
- The email link is absolute: `{{ vars.app_url }}{{ data.url }}`.
- Leave **Commercial** OFF in Manage workflow for all six. They are transactional.
- Every trigger sends the recipient inline as `{ id, name, email }` and the Actor as `{ id, name }`. Ids are strings (`String(userId)`). `amount` is integer cents, so `7900` is $79.00.

| Key                       | Steps                 | Override recipient preferences | Recipient                                          | Actor                                 |
| ------------------------- | --------------------- | ------------------------------ | -------------------------------------------------- | ------------------------------------- |
| `refund-request-received` | Feed, then email      | **ON**                         | The buyer                                          | The buyer (it confirms their action)  |
| `refund-request-decided`  | Feed, then email      | **ON**                         | The buyer (the Team Admin for a Team Licence)      | The Platform Admin who decided        |
| `new-discussion-question` | Feed, then email      | OFF                            | The course's Instructor                            | Who posted the Discussion Question    |
| `discussion-reply`        | Feed, then email      | OFF                            | The Discussion Question's author                   | Who posted the Discussion Reply       |
| `new-refund-request`      | Feed only             | OFF                            | Each Platform Admin (one trigger each)             | The buyer                             |
| `seat-claimed`            | Batch, then feed only | OFF                            | The Team Admin who bought the Team Licence         | The Student who claimed the Seat      |

**Override recipient preferences** is in **Manage workflow**; commit after you change it. ON is what makes the two refund emails "always on" in Knock itself, so no preference can block them. The Discussion workflows must stay OFF, so the email toggle on the settings page works.

#### `refund-request-received`

`data`: `courseTitle`, `purchaseKind` (`"individual_purchase"` or `"team_licence"`), `amount` (cents), `url` (`/courses/<slug>` or `/team`).

- Feed title: `Refund requested — {{ data.courseTitle }}`
- Feed detail: `We have your refund request for {{ data.amount | divided_by: 100.0 | round: 2 | prepend: "$" }}. Our team reviews every request by hand.`
- Email subject: `Refund requested — {{ data.courseTitle }}`
- Email body (text):

  ```liquid
  Hi {{ recipient.name }},

  We have your refund request for "{{ data.courseTitle }}".
  The refund is for ${{ data.amount | divided_by: 100.0 | round: 2 }}, the amount you paid.
  {% if data.purchaseKind == "team_licence" %}Your Unclaimed Seats are on hold while the request is open.
  {% endif %}
  Our team reviews every refund request by hand. You do not need to do anything else — we will email you again when it is done.

  See where things stand: {{ vars.app_url }}{{ data.url }}

  — The Cadence team
  ```

Check in the preview that the amount shows two decimals ($79.00, not $79.0). Fix the filter in every template if it does not.

#### `refund-request-decided`

`data`: `courseTitle`, `purchaseKind`, `decision` (`"approved"` or `"declined"`), `amount` (cents, the full amount paid), `note` (string or null; always set when declined), `url` (`/courses/<slug>` or `/team`).

- Feed title: `Refund {{ data.decision }} — {{ data.courseTitle }}`
- Feed detail:

  ```liquid
  {% if data.decision == "approved" %}{{ data.amount | divided_by: 100.0 | round: 2 | prepend: "$" }}, the full amount you paid, is on its way back to you.{% if data.purchaseKind == "individual_purchase" %} Your progress in the course is kept.{% endif %}{% else %}We decided not to refund it: {{ data.note }} You may raise a new refund request.{% endif %}
  ```

- Email subject: `Refund {{ data.decision }} — {{ data.courseTitle }}`
- Email body (text):

  ```liquid
  Hi {{ recipient.name }},

  {% if data.decision == "approved" %}We have approved your refund request for "{{ data.courseTitle }}".
  ${{ data.amount | divided_by: 100.0 | round: 2 }}, the full amount you paid, is on its way back to you.{% if data.purchaseKind == "individual_purchase" %} Your progress in the course is kept.{% endif %}
  {% if data.note %}
  {{ data.note }}
  {% endif %}{% else %}We have looked at your refund request for "{{ data.courseTitle }}" and decided not to refund it.

  {{ data.note }}

  You still have everything you bought. If something changes, you can raise a new refund request.
  {% endif %}
  See where things stand: {{ vars.app_url }}{{ data.url }}

  — The Cadence team
  ```

#### `new-discussion-question`

`data`: `courseTitle`, `lessonTitle`, `excerpt` (plain text, up to 140 characters, ends in "…" when cut), `url` (`/courses/<slug>/lessons/<lessonId>`).

- Feed title: `New question on {{ data.lessonTitle }}`
- Feed detail: `{{ actor.name }} asked: "{{ data.excerpt }}"`
- Email subject: `New question on {{ data.lessonTitle }} — {{ data.courseTitle }}`
- Email body (text):

  ```liquid
  Hi {{ recipient.name }},

  {{ actor.name }} asked a question on "{{ data.lessonTitle }}" in {{ data.courseTitle }}:

  "{{ data.excerpt }}"

  Answer it: {{ vars.app_url }}{{ data.url }}

  — The Cadence team
  ```

#### `discussion-reply`

`data`: the same as `new-discussion-question`; `excerpt` is from the Discussion Reply.

- Feed title: `{{ actor.name }} replied to your question`
- Feed detail: `On {{ data.lessonTitle }}: "{{ data.excerpt }}"`
- Email subject: `{{ actor.name }} replied to your question on {{ data.lessonTitle }}`
- Email body (text):

  ```liquid
  Hi {{ recipient.name }},

  {{ actor.name }} replied to your question on "{{ data.lessonTitle }}" in {{ data.courseTitle }}:

  "{{ data.excerpt }}"

  Read the thread: {{ vars.app_url }}{{ data.url }}

  — The Cadence team
  ```

#### `new-refund-request`

No email step. `data`: `courseTitle`, `buyerName`, `amount` (cents), `url` (always `/admin/refunds`).

- Feed title: `New Refund Request — {{ data.courseTitle }}`
- Feed detail: `{{ data.buyerName }} asked for a refund of {{ data.amount | divided_by: 100.0 | round: 2 | prepend: "$" }}. Decide it in Refund Requests.`

#### `seat-claimed`

No email step. `data`: `courseTitle`, `teamLicencePurchaseId` (the batch key), `url` (always `/team`).

**Batch step** (before the feed step):

- Window: **fixed**, **10 minutes**.
- Batch key: `teamLicencePurchaseId`. It resolves to `data.teamLicencePurchaseId`, so claims are grouped per recipient and Team Licence.
- Batch order: the default ("first ten"). Leave "Immediately flush leading item" OFF.

After the batch, the templates can use `total_activities` (the number of claims), `total_actors`, `actors` (up to 10) and `activities` (up to 10). `data` is the merged trigger data, so `data.courseTitle` and `data.url` still work.

- Feed title: `{% if total_activities == 1 %}Seat claimed{% else %}{{ total_activities }} Seats claimed{% endif %} on {{ data.courseTitle }}`
- Feed detail: `{% if total_activities == 1 %}{{ actor.name }} claimed a Seat on your Team Licence.{% else %}{{ actors | map: "name" | join: ", " }}{% if total_actors > 10 %} and others{% endif %} claimed Seats on your Team Licence.{% endif %} See which Seats are left.`

The feed item appears only when the window closes, up to 10 minutes after the first claim. For a hand test you can shorten the window (for example to 30 seconds), but set it back to 10 minutes before you commit.

### 5. The default preference set

**Preferences → Default preference set** (environment level): leave it empty, or all on.

- Do not set `email: false` for any workflow.
- Do not set a top-level `channel_types.email: false`. It would turn off every email, and the settings card cannot turn it back on.

The settings card writes only `workflows: { "<key>": { channel_types: { email: false } } }` for `discussion-reply` and `new-discussion-question`, into each user's `default` set.

### 6. Hand checks in Development

Restart `npm run dev` after you change `.env`. Use the DevUI panel to switch users.

1. Every role sees the bell next to "Cadence". `.outbox/notifications/` gets no new files (Knock is used).
2. Each of the six Notifications appears in the right person's feed with plain detail text. Clicking it marks it read, closes the popover and opens the right page without a full reload.
3. The four email workflows send an email from `Cadence <hello@cadence.dev>`, and its link opens the right page on `http://localhost:5173`.
4. Claim three Seats of one Team Licence as three different Students inside the window. The Team Admin gets one feed item, "3 Seats claimed on <course>", which opens `/team`.
5. As an Instructor, turn off "New Discussion Question" on `/settings`, then post a top-level comment as a Student. The feed item appears, and the workflow run in Knock shows the email step skipped by preferences. As a Student, the card has no "New Discussion Question" row.
6. Turn a refund email off through the API (`PUT /v1/users/<id>/preferences/default` with `workflows: { "refund-request-received": { channel_types: { email: false } } }`), then raise a Refund Request. The email is still sent.
7. Reload, and switch users away and back: each toggle keeps its value.
8. With two tabs open, switch users in one. The other tab reloads when its token refreshes (the token route returns 409).
9. Remove the Knock keys from `.env` and restart: no bell, `/settings` says "Notifications aren't configured in this environment.", and Notifications are written to `.outbox/notifications/`.

## Part 2: Production

Do this before launch, after Part 1 passes. Production must start as secure as Development.

### 1. Keys and signing key

1. In Knock, switch to the **Production** environment.
2. **Developers → API keys**: copy the Production public key and secret key.
3. Generate a Production signing key and copy the private key. Knock shows it only once. It must be PKCS#8.
4. Copy the in-app feed channel id, as it shows in Production.

### 2. Where Production secrets live

Cadence has no deploy target yet. Wherever it runs:

- Set the four `KNOCK_*` variables as real environment variables in the host's secret settings. Do not ship a `.env` file and never commit one.
- `KNOCK_SECRET_API_KEY` and `KNOCK_SIGNING_KEY` are secrets. `KNOCK_PUBLIC_API_KEY` and `KNOCK_FEED_CHANNEL_ID` reach the browser and are not.
- Keep a copy of the signing key in the team's password manager. If it leaks, generate a new one in Knock and replace the variable.

### 3. Enhanced security

- **Developers → API keys**, Production: turn on **Enhanced security mode**. Today only Development has it. Without it, anyone with the public key could read any user's feed by guessing their id.

### 4. The `app_url` variable

- **Settings → Variables**: set `app_url` to the Production origin (for example `https://cadence.dev`), with no trailing slash. Variables are set per environment, so promoting the workflows does not copy it.

### 5. The email channel (Postmark)

- Open the email channel's **Production** settings. Set the Postmark server token (Production) and the from address `Cadence <hello@cadence.dev>`. Channel settings are per environment, so promoting does not copy them.
- In Postmark, check that the sender is verified and the account can send to any address (not in test mode).

### 6. Promote the six workflows

1. In Development, check that every workflow is committed, and that the `seat-claimed` batch window is back to 10 minutes.
2. **Commits**: promote the commits to Production. Check that all six keys exist in Production: `refund-request-received`, `refund-request-decided`, `new-discussion-question`, `discussion-reply`, `new-refund-request`, `seat-claimed`.
3. In Production, check each workflow's settings:
   - Override recipient preferences is **ON** for `refund-request-received` and `refund-request-decided`, and OFF for the other four.
   - Commercial is OFF for all six.
   - `seat-claimed` has the batch step: fixed, 10 minutes, key `teamLicencePurchaseId`.
4. Check the Production default preference set as in Part 1, step 5.

### 7. Hand checks in Production

- Log in as a real user. The bell shows, and the browser's requests to Knock carry a user token.
- Raise a Refund Request: the feed item appears, and the email arrives with a link to the Production origin.
- Watch the Knock logs and Cadence's server logs for "Notification failed to send" after launch.

## Known caveats

- **A reseed reuses user ids.** After `npm run db:seed`, a Development feed can show old Notifications that were sent to a different person with the same id. This is not fixed. Ignore it, or archive the old items.
- **"Powered by Knock"** shows in the popover footer on the free tier. This is accepted.
- **Free tier budget.** Knock's free tier is 10,000 messages a month. Each Notification on one Channel counts as one message (feed and email count as two). Check usage in Knock's billing page, and decide on the plan again at about 80% (8,000 a month).
- **A failed send is lost.** `notify` logs the failure and moves on. There is no retry queue in v1.
- **The session is not real sign-in yet.** The session cookie uses a hardcoded secret and `/api/switch-user` is open to anyone, so the feed is only as private as the session. Fix this before a public launch.
