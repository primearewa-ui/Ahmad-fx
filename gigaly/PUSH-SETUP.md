<!-- coderabbit-ai-generated:v1 -->

# Set up phone notifications

Announcements still appear in GIGASUB’s Notices. Phone notifications arrive on devices that install GIGASUB and turn them on. A notification can include a JPG, PNG or WebP photo up to 1 MB. Some phones show the photo only after the customer taps the notification.

1. Apply [supabase/push.sql](supabase/push.sql) in the GIGASUB Supabase project. This adds two tables and a public bucket for notification photos. Photos and notification contents are intended for public updates; do not put customer information in a broadcast.
2. On your own computer, from the `gigaly` folder, run `npm install` and `npx --no-install web-push generate-vapid-keys`. Keep the private key out of chat and Git. Use a separate pair for Preview if it shares a database with Production. Keep the production pair stable so customers stay subscribed.
3. In Vercel, set `PUSH_PUBLIC_KEY` and `PUSH_PRIVATE_KEY` to the matching values. Set `PUSH_SUBJECT` to your public GIGASUB HTTPS URL or a support email as `mailto:support@example.com`. Redeploy. The keys only enable this feature and do not require changes to your VTU.ng or payment settings.
4. Install GIGASUB, open it from the home screen, sign in and go to **Settings → Phone notifications → Turn on**. On iPhone and iPad, install from the Share menu and use iOS/iPadOS 16.4 or newer.
5. Go to **Admin → Notifications** and use **Send test to this device** first. Close or background GIGASUB and confirm that the notification arrives, then tap it and check the photo. Test **Turn off** from Settings before sending to subscribers.

Keep the admin page open during a broadcast. “Accepted” counts requests accepted by the push service; the phone controls whether and when it displays them. If a send stops, part of it may already have been sent. Check the count and your test device before sending again.

The notification preference follows the installation, including after sign-out. Turn it off in Settings to stop updates on that device. If you replace the keys, users must turn notifications off and on again on their installed app.

See [Apple’s Web Push guidance](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) and [browser notification options](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification).
