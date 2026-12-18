# Google sign-in for Goongram

The Google Identity Services button uses a browser popup. The site verifies Google's ID token on its own origin at /api/auth/google. Supabase still issues the existing Goongram session and shares it with Messages. Leave the Supabase Google provider disabled for this flow.

## Google Auth Platform

1. In the production Google Cloud project, configure an external audience and branding for Goongram. Use a monitored support address and developer contact. Verify ownership of goongram.com in Search Console with a project owner or editor. Add goongram.com under authorized domains.
2. Use https://www.goongram.com/about as the public home page, https://www.goongram.com/privacy for privacy and https://www.goongram.com/terms for the terms. Use the square Goongram mark from https://www.goongram.com/pwa-icons/180.png after checking it. Verify and publish the brand in Google Auth Platform. Google decides how branding appears. Request only basic identity information.
3. Create a Web application client. Add https://www.goongram.com and https://goongram.com under authorized JavaScript origins. The popup passes the credential to JavaScript, so it requires no OAuth redirect URI. Keep the client secret out of the app.
4. On the Vercel project serving both domains (noya-7725/experiment), set GOOGLE_CLIENT_ID to the public Web client ID for production and redeploy. The button stays hidden without configuration or on other production hosts. For local development use a separate client with http://localhost:3000 in its authorized origins and set GOOGLE_CLIENT_ID locally.
5. Test the complete flow on an authorized origin with designated adult test accounts before publishing the audience. To disable the integration, remove GOOGLE_CLIENT_ID and redeploy. Existing sessions stay active.

## Verification

Run `node scripts/test-google-auth.mjs` with Node 22.13 or newer for mocked route checks. These do not test real Google signatures or hosted session issuance.

- Check both login and signup, popup cancellation and blocked third-party scripts. Email and password must still work.
- Create a new account using Gmail or Workspace. Confirm the username is chosen explicitly and the real name and photo are absent. Check adult consent and a duplicate username. Sign out and back in and verify the same profile, preferences and Messages access.
- For an existing email account, try a wrong password first. Confirm the correct Goongram password links it once and future sign-ins preserve the original profile. If you need to set a password on a Google-created account, use Forgot password before disconnecting.
- Verify redirects remain local. Verify no email arrives for session creation. Never record credentials, tokens or session cookies in screenshots or logs.
