// PROTOTYPE ONLY — the full feed page for Notifications variant B.
import { useOutletContext } from "react-router";
import {
  VariantBFeedPage,
  type NotificationsState,
} from "~/components/notifications-prototype";

export default function PrototypeNotificationsPage() {
  const { notifications } = useOutletContext<{
    notifications: NotificationsState;
  }>();
  return <VariantBFeedPage state={notifications} />;
}
