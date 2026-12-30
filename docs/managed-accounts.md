# Managed accounts

On the private admin host, choose **Managed accounts** to create a profile or switch between profiles. Save the bio, photo and links before switching. **Publish** opens the current uploader with that account selected. A batch accepts up to 20 files. Select **Separate posts** or **One carousel** for normal posts with tags. **Stories** uses a separate queue for photos and videos, with optional captions. It also offers a text story editor. An account can have up to 20 active stories.

**Inbox** lists requests and conversations across managed accounts. Select a thread to read it. Sending the first reply accepts a pending request. Text replies use the site's account messaging format. Incoming photos open inside the thread. Switching conversations clears the draft. The inbox refreshes every 12 seconds while the page is visible.

**Publish → Manage accounts** controls publishing only. Enabling an existing creator never grants profile editing or inbox access. Managed accounts have a permanently login-disabled internal ID for messaging, no email and no password. The private console requires a current administrator session. No administrator can sign into a managed profile through public login.

## Rollout

1. Apply the three migrations dated 20261230 in order. The database must already have the admin, story and account messaging schemas, including the existing conversation secret.
2. In private R2 story bucket CORS, preserve current rules and add the exact HTTPS admin origin to allow PUT with Content-Type. Use the same admin origin as the public media uploader. Keep the bucket private.
3. Deploy the app. Check a managed profile, its publisher entry, message request and reply with test accounts. Check a photo story in the 24-hour tray. Check Home and Reels as a guest and as a signed-in follower.

## Checks

Use an isolated database for the two SQL tests. They roll back their fixtures. The browser test uses mock server actions and intercepts network traffic. With project dependencies, playwright-core and Chrome available, run `node tests/managedAccounts.cjs`. Set CHROME_BIN for Chromium in a custom location.
