// PROTOTYPE — variant C of "What the in-app feed looks like". Throwaway.
import { useRouteLoaderData } from "react-router";
import { NotificationsInboxPage } from "~/components/notification-feed.prototype";

export default function NotificationsPrototype() {
  const layout = useRouteLoaderData("routes/layout.app") as
    | { feedCredentials: unknown }
    | undefined;
  if (!layout?.feedCredentials)
    return (
      <div className="p-8 text-muted-foreground">
        Select a user from the DevUI panel (and check the KNOCK_* keys in .env).
      </div>
    );
  return <NotificationsInboxPage />;
}
