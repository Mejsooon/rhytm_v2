// A notification that comes while the app is open slides in from the top, and a tap on any of them opens its screen
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { Platform } from "react-native";

import { isAnySheet } from "~/components/open-sheets";
import { useOpenTarget } from "~/screens/notifications/use-open-target";

import type { PushData } from "./actions";
import { Banner } from "./banner";
import { isTap, respond } from "./respond";
import { isGymInFront, REST_ID } from "./rest-alert";

const VISIBLE_MS = 6000;

type Shown = { id: string; title: string; body: string; data: PushData };
let show: ((next: Shown) => void) | null = null;

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async ({ request: { identifier, content } }) => {
      // The workout shows its rest itself, so only the sound
      if (identifier === REST_ID && isGymInFront()) return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: true, shouldSetBadge: false };
      // A sheet covers our banner, and before signing in there is none
      const isOurs = show !== null && !isAnySheet();
      if (isOurs) show?.({ id: identifier, title: content.title ?? "", body: content.body ?? "", data: (content.data ?? {}) as PushData });
      return { shouldShowBanner: !isOurs, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
    },
  });
}

export function InAppNotifications() {
  const router = useRouter();
  const openTarget = useOpenTarget();
  const open = (data: PushData) => {
    // Out of the assistant first, or a second copy of the app would open above it
    if (router.canDismiss()) router.dismissAll();
    openTarget(data);
  };
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    show = setShown;
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <>
      {Platform.OS !== "web" && <Taps onOpen={open} />}
      {shown && (
        <Banner
          key={shown.id}
          {...shown}
          onClose={() => setShown(null)}
          onOpen={() => {
            setShown(null);
            void Notifications.dismissNotificationAsync(shown.id).catch(() => {});
            open(shown.data);
          }}
        />
      )}
    </>
  );
}

function Taps({ onOpen }: { onOpen: (data: PushData) => void }) {
  const response = Notifications.useLastNotificationResponse();
  useLayoutEffect(() => {
    if (!response) return;
    // Otherwise the same tap would open it again after signing in
    Notifications.clearLastNotificationResponse();
    // A button that started the app may have been pressed before anyone listened
    if (isTap(response)) onOpen((response.notification.request.content.data ?? {}) as PushData);
    else void respond(response).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per response
  }, [response]);
  return null;
}
