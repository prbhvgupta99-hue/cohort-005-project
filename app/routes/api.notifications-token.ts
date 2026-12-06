import { data } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/api.notifications-token";
import { getFeedCredentials } from "~/lib/notifications.server";
import { getCurrentUserId } from "~/lib/session";

const tokenQuerySchema = z.object({
  userId: z.string().min(1),
});

// Refreshes the Knock feed's user token. The client reloads the page on 409,
// which means the session user changed since the feed was mounted.
export async function loader({ request, url }: Route.LoaderArgs) {
  const sessionUserId = await getCurrentUserId(request);
  if (sessionUserId === null) {
    throw data("Select a user from the DevUI panel", { status: 401 });
  }

  const parsed = tokenQuerySchema.safeParse(
    Object.fromEntries(url.searchParams)
  );
  if (!parsed.success) {
    throw data("Missing userId", { status: 400 });
  }

  const credentials = await getFeedCredentials(sessionUserId);
  if (!credentials) {
    throw data("Notifications are not configured", { status: 404 });
  }
  if (credentials.userId !== parsed.data.userId) {
    throw data("Session user has changed", { status: 409 });
  }

  return Response.json({ userToken: credentials.userToken });
}
