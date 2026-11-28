# Deploying LUMORA on Render

LUMORA runs as a **single Node.js Web Service** serving both the compiled Vite React frontend (`dist/`) and the Express + WebSocket (`/ws`) backend on one port.

---

## Architecture Notes

* **Single Server Instance Required:** Active shows, participants, and lighting sync states are stored in process memory (`sessions` map in `server.ts`).
  * Keep Render scaling set to **1 instance** (do not enable horizontal autoscaling across multiple instances).
  * Active sessions are cleared whenever the server restarts or redeploys.
* **No External Database:** LUMORA intentionally uses no database or Redis for this stage.
* **HTTPS & Secure WebSockets (`wss://`):** Render terminates TLS at its edge proxy and forwards HTTP + `Upgrade: websocket` traffic to the Node server. The client automatically selects `wss://` when loaded over `https://`.

---

## Render Web Service Setup

1. Push this repository to GitHub/GitLab and create a new **Web Service** on Render.
2. Configure the service settings:
   * **Runtime:** `Node` (Node `>=22.18.0`, configured via `package.json` `engines.node`)
   * **Build Command:**
     ```bash
     npm install && npm run build
     ```
   * **Start Command:**
     ```bash
     npm start
     ```
     (`npm start` runs `NODE_ENV=production node server.ts` and serves the static bundle from `dist/` without Vite dev middleware.)
   * **Health Check Path:**
     ```text
     /health
     ```
   * **Instance Count:** `1` (single instance; a paid/always-on instance is recommended during live shows so Render does not spin down idle services mid-event).

---

## Environment Variables

Configure these in the Render dashboard (**Environment** tab):

| Variable | Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | Ensures Express serves static files from `dist/` instead of Vite dev middleware. |
| `APP_URL` | `https://<your-service>.onrender.com` | Public HTTPS origin used when generating QR code join URLs. Use your custom domain if attached. |
| `PORT` | *(Injected by Render)* | `server.ts` automatically binds `0.0.0.0:$PORT` (falls back to `3000` locally). |

> **Do not set `APP_URL` to an AI Studio `ais-dev-*` preview URL.** Production builds ignore `ais-dev-` URLs in `APP_URL` and fall back to `window.location.origin`.

---

## Post-Deployment Verification

### 1. Verify Health & HTTPS
Visit:
```text
https://<your-service>.onrender.com/health
```
Expected HTTP `200` JSON response (contains no session or token data):
```json
{
  "status": "ok",
  "uptime": 12.34,
  "version": "0.3.2"
}
```

### 2. Verify WebSocket (`wss://`) Connectivity
1. Open `https://<your-service>.onrender.com` in a desktop or mobile browser.
2. Click **Create New Show** → choose **Master Broadcast Control** → click **Launch Show**.
3. Confirm the header connection status indicator displays **Live** (connected).
4. Optional check in browser DevTools (**Network → WS**): confirm a `101 Switching Protocols` connection to `wss://<your-service>.onrender.com/ws`.

### 3. Test QR Joining from Another Smartphone
1. On the Master Controller Dashboard, locate the generated QR code.
2. Scan the QR code using a second phone's camera (on mobile data or different Wi-Fi network).
3. Confirm the phone opens `https://<your-service>.onrender.com/?join=<SESSION_ID>` **without** any login or Google sign-in prompt.
4. Confirm the **Audience Join** screen displays the show name and a **Join Show** button.
5. Tap **Join Show** (optionally leaving Display Name blank to auto-assign `Guest 001`), verify the **Audience Screen** appears, and test changing colors/BPM/Blackout from the Master Dashboard to verify real-time sync.
6. Verify microphone beat detection in **Autonomous Mode** over HTTPS (browsers require HTTPS for `getUserMedia`).
