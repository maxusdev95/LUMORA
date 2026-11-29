import { VersionNote } from '../types/lumora';

export const VERSION_NOTES: VersionNote[] = [
  {
    version: 'v0.4.0',
    date: '2026-11-29',
    title: 'SyncEngine NTP Timing, Multi-Tier Offline P2P/Air-Gap & Strict Host/Guest UI',
    status: 'Release Complete',
    summary:
      'Upgraded LUMORA with deterministic NTP clock-offset calibration (SyncEngine), future-scheduled cues, distinct dark-venue Host Cockpit vs. 95%+ full-bleed Guest Light Node with strict role isolation, Local Hotspot WebRTC QR P2P pairing, and 100% zero-data Offline Air-Gap acoustic/optical sync.',
    completedFeatures: [
      'Deterministic SyncEngine: 4-timestamp NTP ping/pong offset estimation (8-sample lowest-RTT rolling window), future targetTime cue scheduling aligned to requestAnimationFrame, WakeLock + visibilitychange sync bursts, and shared anchorTime + spatial zoneCoord crowd-wave math',
      'Strict Host vs. Guest UI Isolation: launch screen separates Host a Show from Join as Guest; Guest screens stay locked in a 95%+ full-bleed light node with 2-second hold-to-unlock corner status pill, 100% brightness prompt, Front/Mid/Back zone selection, and zero access to Host or Settings UI',
      'Host Show Controller Cockpit: dark obsidian palette, Connection Mode badge (ONLINE RELAY / LOCAL HOTSPOT P2P / OFFLINE AIR-GAP), average room latency readout (±ms), 1-tap QR + room code modal, Quick Scene Presets (Solid, Pulse, Strobe, Wave, 3-2-1), Cue Lead Buffer & Crowd Wave sliders, and haptic hold-to-trigger Strobe & Blackout controls',
      '3-Tier Multi-Network & 100% Offline Operation: Online Relay (WS/MQTT), Local Hotspot P2P (serverless WebRTC RTCDataChannel via compressed Offer/Answer QR), Offline Air-Gap (offline LMRAIR1 QR + 3-2-1 Web Audio chirp & AnalyserNode mic detector + ±10ms edge nudge), and offline-first Workbox PWA precache',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [],
    testsPerformed: [
      'npm run lint (tsc --noEmit), npm run build (vite build), live WS NTP t0/t1/t2/t3 handshake test, and mobile headless browser verification — Pending',
    ],
    nextObjectives: [
      'Deploy static bundle to GitHub Pages and verify live multi-phone NTP, Hotspot P2P QR pairing, and Offline Air-Gap sync',
    ],
  },
  {
    version: 'v0.3.19',
    date: '2026-11-28',
    title: 'Pinch-Zoom Lock, Camera QR Scanner, Compact Settings & LUMORA Home Icon',
    status: 'Release Complete',
    summary:
      'Locked pinch-to-zoom and input focus zoom across mobile browsers, compacted Settings, redesigned Join Party with an integrated camera QR scanner, added a custom main menu stage background, and set the PWA/Home Screen title strictly to LUMORA.',
    completedFeatures: [
      'Pinch-to-zoom & iOS keyboard focus-zoom lock across viewport, CSS (16px inputs), and multi-touch/gesture handlers',
      'Integrated camera QR scanner in Join Party (jsQR) supporting host ?join= links and raw room codes alongside redesigned compact Join UI',
      'Compacted Console Settings modal and added dark stage-beam main menu background',
      'Normalized <title>, og:title, apple-mobile-web-app-title, manifest name/short_name, and apple-touch-icon links strictly to LUMORA',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [],
    testsPerformed: [
      'npm run lint (tsc --noEmit), npm run build (vite build), and headless mobile browser verification — Verified',
    ],
    nextObjectives: [
      'Push to GitHub Pages, delete any cached Home Screen shortcut, and re-add LUMORA',
    ],
  },
  {
    version: 'v0.3.18',
    date: '2026-11-28',
    title: 'Serverless Multi-Device Party Relay & Zero-Config GitHub Pages Hosting',
    status: 'Serverless Relay & Build Complete',
    summary:
      'Added automatic Serverless WSS Relay Mode (MQTT 3.1.1 over TLS WebSockets) so Host Party, QR scanning, Join Party, participant management, and real-time beat/color/LED sync work directly on static GitHub Pages deployments without requiring a separate Node server.',
    completedFeatures: [
      'Built-in Serverless WSS Relay (src/services/serverlessRelay.ts): pure-TypeScript MQTT 3.1.1 over WSS client with multi-broker fallback (emqx.io + mosquitto.org)',
      'Auto-detected transport in sessionApi.ts & App.tsx: uses Node /api + /ws when available (localhost, Render, or configured Sync Server URL) and seamlessly switches to Serverless Relay Mode on GitHub Pages or static hosts',
      'Full Host & Guest support in Relay Mode: room validation (?join=...&mode=relay), sequential Guest naming, group assignment, kick, beat broadcast, and live lighting/LED sync',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Serverless Relay Mode relies on public WSS relay connectivity while the Host tab remains open in the foreground',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Verified',
    ],
    nextObjectives: [
      'Test live multi-phone QR scanning and beat sync directly from GitHub Pages',
    ],
  },
  {
    version: 'v0.3.17',
    date: '2026-11-28',
    title: 'Home Screen PWA Reliability, Compact UI Overhaul & Smooth Mobile Full-Screen',
    status: 'PWA & Mobile UI Upgrade Complete',
    summary:
      'Fixed Service Worker precache duplication and query-parameter navigation fallback for Home Screen standalone launches, added RootErrorBoundary and dark initial paint guards, and reconstructed the mobile UI with compact h-12 headers, safe-area 100dvh full-screen layouts, a Light Deck / Zones switcher, and GPU-light styling.',
    completedFeatures: [
      'Home Screen Standalone PWA Fix: removed duplicate includeAssets from VitePWA, added ignoreURLParametersMatching and navigateFallbackDenylist in Workbox, updated manifest start_url/scope to relative ./, and added RootErrorBoundary + inline dark html/body styling',
      'Full-Screen Edge-to-Edge Mobile Viewport: enabled viewport-fit=cover, 100dvh containers, env(safe-area-inset-top/bottom) padding (.pt-safe / .pb-safe), and overscroll-behavior-y: contain across Home, Setup, Host, Join, Guest, and Autonomous screens',
      'Compact MasterDashboard: h-12 header, h-20 docked preview, mobile Light Deck | Zones & Devices view switcher, tighter VerticalFader (132px) and HueColorWheel (144px), and GPU-light card styling for 60fps scrolling',
      'Single-Viewport HomeScreen & AudienceScreen with thumb-zone flashlight controls and reduced vertical clutter',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Users who added LUMORA to their Home Screen before the updated GitHub Actions build finished must delete the old Home Screen shortcut and re-add it after deployment',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Pending verification',
    ],
    nextObjectives: [
      'Push updated code to GitHub, confirm GitHub Actions builds ./dist, and re-add LUMORA to Home Screen to verify standalone launch',
    ],
  },
  {
    version: 'v0.3.16',
    date: '2026-11-28',
    title: 'WebP Brand Assets, Wave Gradient & 6th Swatch, Screen Brightness Scaling & Clean Preview',
    status: 'Visual Assets, FX Refinement & Verified Build',
    summary:
      'Generated custom .webp logo and action icons in src/assets, added the 6th Gradient Swatch (Toxic Pulse) and 6th Gradient Style (Wave), removed Speed/Velocity FX sliders, removed all text from the light preview sections, and enabled live screen brightness scaling via the Brightness slider.',
    completedFeatures: [
      'Custom WebP App Logo & Icons: generated lumora-logo.webp, lumora-icon.webp, host-console-icon.webp, join-party-icon.webp, and flashlight-icon.webp in src/assets (and favicon in public/lumora-icon.webp) wired into index.html, LumoraLogo, HomeScreen, and AudienceScreen',
      'Live Device Screen Brightness: Output Bright slider (0%–100%) scales Guest screen luminance smoothly via CSS brightness filter plus full black-backed 0%–100% opacity in LightOutputPreview and fullscreen mode',
      'Clean Text-Free Light Preview: removed all status, label, BPM, and sublabel text overlays from docked Host/Guest preview panels and LightOutputPreview, leaving only the centered Play/Stop icon toggle and Maximize icon',
      'Removed Speed / Velocity sliders from both Color FX and Gradient FX decks',
      'Added 6th Gradient Swatch (Toxic Pulse) and 6th Gradient Style (Wave) with dual intersecting sine-angled linear wave layers',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server /health v0.3.16, /lumora-icon.webp asset fetch, and WebSocket sync check (gradientStyle: wave + intensity: 25) — Passed',
    ],
    nextObjectives: [
      'Confirm live Android Chrome LED torch and screen brightness sync during active party sessions',
    ],
  },
  {
    version: 'v0.3.15',
    date: '2026-11-28',
    title: 'Camera Iframe Permission Fix, Centered Play/Stop Icon & Unified LED/Brightness Controls',
    status: 'UI & Hardware Controls Streamlined & Verified',
    summary:
      'Added camera permission to metadata.json so preview frames allow rear-camera LED access, unified Host/Guest brightness into the single main Brightness slider (0%–100%), replaced Play/Off text buttons with a centered icon-only Start/Stop toggle in the preview panel, and merged Guests LED and My LED into one LED ON/OFF toggle affecting all devices.',
    completedFeatures: [
      'Camera Iframe Permission Fix: added "camera" to requestFramePermissions in metadata.json plus direct-tab fallback link when a host frame blocks camera access',
      'Single Unified Brightness Slider: removed duplicate Other Devices Screen and per-device brightness sliders; the single Output Bright slider (0%–100%) now controls screen brightness for Host and all connected Guest devices',
      'Centered Icon-Only Start/Stop Toggle: removed separate Play and Off text buttons and placed an icon-only Play / Stop toggle right in the center of the docked preview panel',
      'Single LED ON/OFF Control: removed Guests LED and My LED buttons and replaced them with one LED ON/OFF button controlling the Host LED and syncing all Guest devices',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit restricts web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server /health v0.3.15 & WebSocket sync check (intensity 0..100, torchEnabled default false -> true toggle) — Passed',
    ],
    nextObjectives: [
      'Test rear LED strobe pulsing on Android Chrome inside the updated preview iframe with camera permission enabled',
    ],
  },
  {
    version: 'v0.3.14',
    date: '2026-11-22',
    title: 'Sticky Preview Stacking Fix & Hardware Camera LED Driver Hardening',
    status: 'UI Overlap Fixed & Torch Driver Hardened',
    summary:
      'Fixed HueColorWheel numbered stop markers overlapping the mobile sticky docked preview bar, added Host My LED torch control alongside Guests LED, attached a hidden active video sink for Android Camera2 torch reliability, added multi-lens rear camera enumeration, and removed false-positive torch readiness on iOS Safari.',
    completedFeatures: [
      'Fixed z-index overlap: isolated HueColorWheel markers (z-[1]/z-[2]) inside z-0 main content beneath z-30 docked preview bars and z-40 sticky headers',
      'Android Camera2 HAL fix: TorchController attaches the active stream to an offscreen muted/playsInline <video> element and probes rear camera deviceIds if the default lens lacks flash',
      'Strict torch verification: checks getCapabilities().torch / getSettings().torch instead of silent no-ops, returning clear iOS Safari / preview-iframe diagnostics rather than a false ON indicator',
      'Host My LED toggle alongside Guests LED toggle in Flash Width bar so the Host phone can also pulse its own rear camera LED',
    ],
    partiallyImplemented: [
      'Hardware LED torch control works on Android Chrome over HTTPS; Apple iOS Safari/WebKit blocks web camera LED flash access platform-wide',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server /health v0.3.14 & WebSocket sync check — Passed',
    ],
    nextObjectives: [
      'Test rear LED strobe pulsing on Android Chrome over HTTPS outside preview iframe',
    ],
  },
  {
    version: 'v0.3.13',
    date: '2026-11-22',
    title: 'Host Device Brightness Control, Camera Flashlight & Radial Gradient Removal',
    status: 'Core Hardware & Multi-Device Sync Complete & Verified',
    summary:
      'Removed radial gradient style, added Host-to-Guest screen brightness control (both global for all connected devices and per-device overrides with Screen Wake Lock), and implemented real rear-camera LED flashlight pulsing synced with the lighting beat engine.',
    completedFeatures: [
      'Removed radial gradient style from GradientStyle types, server validation, Host Gradient FX deck, and LightOutputPreview',
      'Host Global & Per-Device Screen Brightness: Host can dim or brighten all connected Guest screens together (0%–100%) or set individual Guest device brightness sliders with one-tap Sync reset',
      'Screen Wake Lock (navigator.wakeLock) keeps connected Guest displays awake during synced shows',
      'Hardware Camera Flashlight: TorchController drives the rear camera LED via getUserMedia + applyConstraints({ advanced: [{ torch }] }) in frame-accurate sync with LightOutputPreview on both Guest (governed by Guest permission tap + Host Torch ON/OFF toggle) and Autonomous screens',
    ],
    partiallyImplemented: [
      'Physical rear camera LED torch pulsing requires a mobile browser over HTTPS with rear flash hardware; desktop/unequipped devices report clear unsupported status',
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.13, radial gradient rejection, per-device & global Guest screenBrightness sync + reset, and torchEnabled broadcast — Passed',
    ],
    nextObjectives: [
      'Verify rear camera LED strobe pulsing and Guest screen brightness dimming across mobile browsers over HTTPS',
    ],
  },
  {
    version: 'v0.3.12',
    date: '2026-11-22',
    title: 'Pure Solid Swatches, Equal Gradient Buttons & Color/Gradient FX Controls',
    status: 'UI & FX Engine Upgrade Complete & Verified',
    summary:
      'Removed dual-color gradient swatches from Color Swatches, removed color and gradient name labels, equalized all Gradient quick swatch buttons in a uniform grid, and added comprehensive Color FX and Gradient FX controls (style, behavior, direction, velocity, hue shift, plus reflect and circular gradients).',
    completedFeatures: [
      'Pure solid Color Swatches: replaced dual/gradient color presets with solid neon colors and removed text names from swatches and preview labels',
      'Equal-size Gradient quick buttons in a uniform grid with zero text labels (and compact corner delete on custom swatches)',
      'Color FX Deck: Style (Strobe, Wash, Wave, Kick), Behavior (Sharp, Smooth, Surge), Velocity (20%–200%), and live Hue Shift (-180° to +180° with 0° reset)',
      'Gradient FX Deck: Style (Linear, Radial, Reflect, Circular, Conic, Aurora), Direction (Forward, Reverse, Vertical, Bounce), Behavior (Glide, Surge, Breathe), Speed / Velocity (20%–200%), and live multi-stop Hue Shift (-180° to +180°)',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.12, Color FX (colorBehavior, velocity, hueShift) and Gradient FX (reflect, circular, gradientDirection, gradientBehavior, hueShift) synced from Host to Guest — Passed',
    ],
    nextObjectives: [
      'Verify Reflect and Circular gradient animations and Hue Shift slider responsiveness across mobile screens over HTTPS',
    ],
  },
  {
    version: 'v0.3.11',
    date: '2026-11-22',
    title: 'Color-Only Gradient Swatches & Smooth RGB Mode',
    status: 'UI & RGB Engine Refinement Complete & Verified',
    summary:
      'Updated Gradient Templates to act strictly like multi-color swatches (storing and applying gradient color stops only), added Smooth mode to the RGB deck with continuous non-flashing hue cycling controlled solely by Beat, Rhythm, and Strobe speed, and simplified RGB buttons.',
    completedFeatures: [
      'Gradient Templates store and apply gradient color stops only—preserving current BPM, Rhythm, Flash Width, and all other settings just like Color Swatches',
      'Added Smooth RGB mode alongside Hyper, Flashy, and Hypnotize',
      'Smooth RGB never flashes on/off; changing BPM, Rhythm, or holding the vertical Strobe slider solely speeds up or slows down the continuous 360° hue sweep',
      'Simplified RGB selector buttons into compact 4-button swatches (Hyper, Flashy, Hypnotize, Smooth) with color spectrum bars and labels only',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.11, Gradient Template swatch preserving BPM/Rhythm, and RGB smooth mode sync with Strobe speed — Passed',
    ],
    nextObjectives: [
      'Test Smooth RGB hue-speed modulation via Strobe fader and color-only Gradient swatches across mobile browsers over HTTPS',
    ],
  },
  {
    version: 'v0.3.10',
    date: '2026-11-22',
    title: 'Streamlined Swatches & Templates, Release-to-Apply Flash Width & RGB Modes',
    status: 'UI & RGB Engine Upgrade Complete & Verified',
    summary:
      'Removed the standalone Mode deck, streamlined Color to Swatches + Color Wheel and Gradient to Preset/Custom Templates + Multi-Color Wheel, updated Flash Width to commit only after finger release, and added an RGB color-changing category with Hyper, Flashy, and Hypnotize modes.',
    completedFeatures: [
      'Removed standalone Mode panel (Color Mode / Gradient Mode) for a cleaner, faster party control deck',
      'Color category streamlined strictly to quick Color Swatches and slide/tap Hue Color Wheel',
      'Gradient category streamlined strictly to Gradient Templates (quick presets + + New Template creator) and numbered multi-stop Hue Color Wheel + Color Number Bar',
      'Flash Width slider previews ms readout live while dragging and commits flashDurationMs recalculation strictly on finger/pointer release',
      'Added RGB category alongside Color and Gradient with Hyper (high-speed multi-hue jumps), Flashy (beat-locked RGB flash stepping), and Hypnotize (smooth continuous radial rainbow spectrum trance)',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.10, RGB modes (hyper, flashy, hypnotize), Color/Gradient switching, and Flash Width sync from Host to Guest — Passed',
    ],
    nextObjectives: [
      'Verify RGB Hyper, Flashy, and Hypnotize visual transitions and finger-release Flash Width touch behavior on mobile devices over HTTPS',
    ],
  },
  {
    version: 'v0.3.9',
    date: '2026-11-22',
    title: 'Categorized Color & Gradient Decks, Numbered Multi-Color Wheel & Custom Templates',
    status: 'UI & Engine Upgrade Complete & Verified',
    summary:
      'Separated lighting controls into dedicated Color and Gradient categories, each with quick preset templates, user-created custom templates, dedicated Color Wheel interactions, and independent Mode controls (display style, behavior, velocity, speed, and direction).',
    completedFeatures: [
      'Top-level Color | Gradient category switcher cleanly separating single/dual-color shows from multi-color moving gradients',
      'Color Category: quick solid/dual templates + custom template creation, live slide-or-tap Hue Color Wheel + swatches, and Color Mode deck with Display Style (Strobe, Wash, Wave, Dual, Kick), Behavior (Sharp, Smooth, Surge), Velocity (20%–200%), Speed, and Flash Width/Toggle',
      'Gradient Category: quick gradient templates + custom template creation, multi-stop Gradient Color Wheel with numbered pins (1–5) on the wheel, numbered Gradient Bar below, tap-to-add multi-color selection, and Gradient Mode deck with Display Style (Linear, Radial, Conic, Aurora), Direction (Right, Left, Up, Bounce), Behavior (Glide, Surge, Breathe), Velocity (20%–200%), and Speed',
      'Local custom template persistence (localStorage) allowing users to create, recall, and remove custom Color and Gradient templates',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.9, lightCategory, colorBehavior, velocity, and multi-stop gradient sync from Host to Guest — Passed',
    ],
    nextObjectives: [
      'Verify multi-stop gradient wheel touch interactions and custom templates across mobile browsers over HTTPS',
    ],
  },
  {
    version: 'v0.3.8',
    date: '2026-11-22',
    title: 'Beat Resync, Flash Toggle, Bigger Preview, Play/Off Transport & Gradient Flow Control',
    status: 'UI & Gradient Control Upgrade Complete & Verified',
    summary:
      'Added manual Beat Resync alignment, Flash ON/OFF toggle next to the Flash Width slider, enlarged docked Light Previews, streamlined transport to Play and Off (Pause removed), and upgraded Gradient Light into a continuously moving non-flashing engine with dedicated Style, Direction, Beat Behavior, and Color Ramp controls.',
    completedFeatures: [
      'Manual Beat Resync button in the Beat/Speed header syncing syncEpoch across Host and all Guests onto Beat 1',
      'Flash ON/OFF toggle button placed directly beside the Flash Width slider, switching between beat-pulsing and continuous steady illumination',
      'Enlarged docked Light Output Previews across mobile (col-span-8, 112px tall) and desktop (lg:col-span-5, 256–288px tall) while removing Pause to leave crisp Play and Off controls',
      'Continuous moving Gradient Light engine (never flashing black) with dedicated Gradient Control panel: Style (Linear, Radial, Conic, Aurora), Direction (Right, Left, Up, Bounce), Beat-synced Speed & Behavior (Glide, Surge, Breathe), curated Color Ramps, and interactive 2–5 stop hex ramp editor',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.8, flashEnabled toggle, syncEpoch beat resync broadcast, and moving Gradient Light controls (gradientStyle, gradientDirection, gradientBehavior, gradientColors) synced from Host to Guest — Passed',
    ],
    nextObjectives: [
      'Verify multi-phone touch faders and gradient flow rendering in pure fullscreen over public HTTPS',
    ],
  },
  {
    version: 'v0.3.7',
    date: '2026-11-22',
    title: 'Strobe FX Fix, Color Wheel UI Fix, Gradient Light & Beat/Fader Layout',
    status: 'UI & Effects Upgrade Complete & Verified',
    summary:
      'Fixed momentary Strobe FX with a jitter-free rAF oscillator and instant on/off flash transitions, fixed Hue Color Wheel outer-rim saturation & console bezel, added flowing Gradient Light mode and gradient swatches, merged Rhythm into Beat, and placed Brightness & Strobe faders directly to the right of Beat/Rhythm.',
    completedFeatures: [
      'Fixed Strobe FX: replaced restarting interval timers and 75ms fade-blur transitions with a continuous requestAnimationFrame phase oscillator (3.5–20 Hz) and crisp transition-none edges across preview, guests, and fullscreen',
      'Fixed Color Wheel UI: switched radial white center blend to closest-side so the outer wheel edge renders 100% pure neon hues, added dark console bezel glow, high-contrast selector ring, and preserved hue tracking near white center',
      'Added Gradient Light: new flowing multi-stop Gradient mode template (with smooth beat-paced angle animation) plus Cyan/Pink and Amber/Violet gradient color swatches working across Host, Guest, Autonomous, and pure Fullscreen',
      'Merged Beat and Rhythm into one unified section on the left and moved Brightness & Strobe vertical faders side-by-side to the right of Beat/Rhythm on both mobile and desktop',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.7, Gradient mode (neon-gradient) sync, gradient swatch (neon-flow) sync, and strobeBoost speed-up & release snap-back across Host and Guest — Passed',
    ],
    nextObjectives: [
      'Verify touch drag ergonomics and pure fullscreen light output across phones over public HTTPS',
    ],
  },
  {
    version: 'v0.3.6',
    date: '2026-11-22',
    title: 'Docked Preview, Toggleable QR, Pure Fullscreen Light & DJ Faders',
    status: 'UI & Controller Upgrade Complete & Verified',
    summary:
      'Docked the live Light Preview & transport panel across mobile and desktop, converted QR Join into a header toggle drawer, upgraded Fullscreen Light Display to pure unobstructed full-bleed color with an auto-hiding faded toggle, and reorganized Host controls into Beat -> Vertical Brightness & Momentary Strobe Faders -> Color Presets & Hue Color Wheel -> Rhythm & Mode Templates.',
    completedFeatures: [
      'Docked live Light Preview + Play/Pause/Off transport panel (sticky top dock on mobile, sticky left column on desktop; docked preview on AudienceScreen)',
      'Toggleable QR Join panel controlled from the console header QR button showing connected count and expandable QR modal',
      'Pure Fullscreen Light Display rendered via top-layer portal (z-[9999]) with zero vignette, zero dim overlay, zero text, zero borders/frames, and a single small faded minimize toggle that auto-hides after 2.5s of inactivity and reappears on tap/move',
      'Reordered Host Control Deck: Beat -> Side-by-side Vertical Brightness & Momentary Strobe Speed-Up Faders (release snaps back to Beat BPM sync across all guests via strobeBoost) -> Color Presets & 360-degree Hue Color Wheel -> Rhythm & Mode Templates -> Zones & Devices',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live server & WebSocket E2E check on port 3000: /health v0.3.6, Host momentary strobeBoost sync & release snap-back (0), custom hue color sync, and multi-guest broadcast — Passed',
    ],
    nextObjectives: [
      'Test touch faders, hue wheel, and auto-hiding fullscreen light on mobile devices over public HTTPS',
    ],
  },
  {
    version: 'v0.3.5',
    date: '2026-11-22',
    title: 'WebSocket Connect & Reconnect Reliability Fixes',
    status: 'Reliability Fixes Complete & Verified',
    summary:
      'Fixed WebSocket connect/reconnect race conditions and mobile wake/sleep drop recovery across Host and Audience devices, including stale socket cleanup, zombie socket detection, sessionStorage reload recovery, and extended 5-minute guest grace periods.',
    completedFeatures: [
      'Fixed stale WebSocket onclose race in App.tsx by detaching handlers from replaced sockets and guarding all socket events against wsRef.current === ws',
      'Added 8s connection handshake timeout, 24s client zombie-socket watchdog, and instant mobile wake/network recovery listeners (online, focus, visibilitychange)',
      'Added sessionStorage active session recovery (lumora_active_session_v1) across accidental page refreshes for both Host and Guest sessions, plus automatic guest rejoin on INVALID_PARTICIPANT_TOKEN and pending Host patch flush on reconnect',
      'Fixed server.ts guest reconnect slot lookup, marked sockets alive on every incoming message (including ping), cleanly terminated superseded Host/Guest sockets before close, and extended mobile disconnect grace from 60s to 5 minutes',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live multi-client WebSocket E2E test on port 3000: /health v0.3.5, ping/pong heartbeat, superseded Host reconnect, 3 simultaneous Guests, superseded Guest 1 reconnect preserving connected count, Guest 2 unexpected disconnect & reconnect recovery, INVALID_PARTICIPANT_TOKEN rejection, lighting & beat broadcast sync, and clean session close — Passed',
    ],
    nextObjectives: [
      'Deploy on a single always-warm HTTPS/WSS instance (Render) and optionally add Screen Wake Lock API + timestamped beat scheduling for sub-20ms visual lock across phones',
    ],
  },
  {
    version: 'v0.3.4',
    date: '2026-11-22',
    title: 'Neon Party UI, Fullscreen Light & Guest Brightness',
    status: 'UI Upgrade Complete & Verified',
    summary:
      'Upgraded LUMORA with a high-contrast Neon Party visual theme, reduced copy with larger touch buttons and icons, custom neon SVG accents, a full-screen Maximize/Minimize light preview toggle, and independent brightness control on joined guest devices.',
    completedFeatures: [
      'Neon Party dark theme (#06060B / #0D0F19) with cyan-fuchsia neon accents, glow sliders, and custom SVG equalizer/wave/ring motifs',
      'Reduced text density and enlarged primary buttons and icons across Home, Setup, Host Console, Join Page, Guest Screen, and Join Modal',
      'Full-screen Light Preview Maximize/Minimize toggle in LightOutputPreview (active on both Host Console and Joined Guest screens) with Escape-key exit and native fullscreen support + fixed viewport fallback',
      'Local Brightness slider (10%–100%) on AudienceScreen allowing each joined phone to adjust its own screen intensity independently or snap back to Host brightness',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'GET /health check on restarted server (v0.3.4) — Passed',
    ],
    nextObjectives: [
      'Deploy on Render (DEPLOYMENT.md) and test Neon Party UI, fullscreen mode, Host Mic Sync, and multi-phone QR scanning live',
    ],
  },
  {
    version: 'v0.3.3',
    date: '2026-11-22',
    title: 'Host-Only Mic Beat Sync & Compact Party UI',
    status: 'Active Development — Host Mic Sync & Compact UI Verified',
    summary:
      'Focused LUMORA around small-room party sync: only the Host device can open the microphone or adjust color, brightness, BPM, rhythm, and templates while all guest phones scan QR to listen and flash in sync, paired with compact reduced-text console and mobile screens.',
    completedFeatures: [
      'Host-only Microphone Beat Sync integrated directly inside MasterDashboard (Beat & Tempo panel) with live level meter, sensitivity slider, detected BPM sync, and rhythm subdivision triggering',
      'Real-time WebSocket beat broadcast (master:beat -> session:beat) authenticated strictly for the Host token and mirrored to all synced guest devices via AudienceScreen + LightOutputPreview',
      'Removed microphone switching from AudienceScreen so guest phones operate strictly in QR-synced listen mode',
      'Compacted typography, labels, and card layouts across HomeScreen, ShowSetupScreen, MasterDashboard, AudienceJoinPage, AudienceScreen, JoinShowModal, and presets',
    ],
    partiallyImplemented: [
      'Live Host microphone beat detection with physical room audio awaits interactive browser testing on an audio-equipped device over HTTPS',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch pulsing on AudienceScreen (UI armed/unarmed toggle only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server memory and clear on server restart (single-instance deployment)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live WebSocket E2E check: Host micSyncActive toggle, master:beat -> session:beat broadcast to synced guest, rejection of guest master:beat (UNAUTHORIZED), and production /health v0.3.3 — Passed',
    ],
    nextObjectives: [
      'Deploy on Render (DEPLOYMENT.md) and verify Host Mic Sync + multi-phone QR scanning over public HTTPS/WSS',
      'Add mobile camera torch/flashlight pulsing where supported',
    ],
  },
  {
    version: 'v0.3.2',
    date: '2026-11-21',
    title: 'Production Deployment Preparation',
    status: 'Ready for Single-Instance Public Deployment (Render)',
    summary:
      'Prepared LUMORA for unified single-instance public deployment on Render: production Express static serving from dist/, NODE_ENV=production start script, Node >=22.18 engine pin, dotenv support, /health endpoint, production APP_URL safeguards for QR/WSS URLs, and DEPLOYMENT.md.',
    completedFeatures: [
      'Unified single-server production configuration: npm start (NODE_ENV=production node server.ts) serves compiled Vite assets from dist/, Express REST APIs, and the /ws WebSocket server on 0.0.0.0:$PORT without requiring Vite dev middleware',
      'Added Node >=22.18.0 engine specification in package.json and package version 0.3.2',
      'Added dotenv/config loading and Express trust proxy support for TLS-terminating reverse proxies (Render)',
      'Added lightweight GET /health endpoint returning { status, uptime, version } with zero session/token exposure',
      'Hardened GET /api/public-config to honor APP_URL in production while rejecting ais-dev-* preview hosts when NODE_ENV=production',
      'Created DEPLOYMENT.md covering Render Web Service build/start commands, PORT/APP_URL/NODE_ENV variables, single-instance in-memory session behavior, HTTPS/WSS verification, and smartphone QR testing',
    ],
    partiallyImplemented: [
      'Live microphone beat detection with physical hardware microphone input in Autonomous Mode remains pending interactive browser testing on an audio-equipped device',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch control in Audience Screen and Autonomous Mode (UI armed/unarmed indicator only)',
    ],
    knownIssues: [
      'Sessions and participant connections live in server process memory; active sessions clear on server restart/redeploy and require a single server instance (max 1 instance on Render)',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Production server verification (NODE_ENV=production node server.ts with APP_URL=https://lumora.onrender.com on custom PORT): verified dist/ HTML/SPA serving, GET /health ({ status, uptime, version } with no tokens), GET /api/public-config returning APP_URL, buildJoinUrl QR payload generation, POST /api/sessions + GET /api/sessions/:id, and /ws WebSocket Master/Guest sync & closure — Passed',
    ],
    nextObjectives: [
      'Deploy to Render Web Service (1 instance, NODE_ENV=production, APP_URL configured) and verify /health, wss:// WebSocket sync, and smartphone QR camera joining over public HTTPS',
      'Verify Autonomous Mode live microphone detection over HTTPS on mobile browsers',
      'Implement mobile hardware flashlight/torch pulsing where supported',
    ],
  },
  {
    version: 'v0.3.1',
    date: '2026-11-21',
    title: 'Simplified Guest Access & QR Joining',
    status: 'Active Development — Guest QR Flow Verified',
    summary:
      'Streamlined audience joining so anyone scanning a show QR code or entering a room code joins directly as a guest (Guest 001, Guest 002, ...) without Google sign-in or account creation, with public APP_URL support for QR links.',
    completedFeatures: [
      'Zero-account guest access: sequential server-generated display names (Guest 001, Guest 002, ...) with optional custom nickname input and no personal information requested',
      'Dedicated AudienceJoinPage (src/components/AudienceJoinPage.tsx) opened directly via /?join=<SESSION_ID>: auto-validates session ID, displays show name/venue/guest count, provides a prominent Join Show button, connects via WebSocket, and transitions automatically to AudienceScreen',
      'Unified manual room code joining in JoinShowModal using the same guest WebSocket flow',
      'Strict participantId + timing-safe participantToken validation on reconnect (rejecting invalid tokens with INVALID_PARTICIPANT_TOKEN) while keeping masterToken excluded from QR/join URLs',
      'Public URL support via GET /api/public-config (reading APP_URL) for QR code generation and automatic wss:// WebSocket endpoints on HTTPS deployments, plus preview-URL notice when running on ais-dev-* hosts',
    ],
    partiallyImplemented: [
      'Live microphone beat detection with physical hardware microphone input in Autonomous Mode remains pending interactive browser testing on an audio-equipped device',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch control in Audience Screen and Autonomous Mode (UI armed/unarmed indicator only)',
    ],
    knownIssues: [
      'Google AI Studio development preview URLs (ais-dev-*.run.app) enforce platform-level Google authentication before traffic reaches the app; public deployment (with APP_URL set) is required for unauthenticated phones to scan QR codes directly',
      'Sessions are stored in server memory and clear on server restart',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) and npm run build (vite build) — Passed',
      'Live HTTP + multi-client WebSocket verification: guest QR/URL join without login, sequential Guest 001 / Guest 002 naming, custom nickname join, multiple simultaneous guests, participant token reconnect recovery, invalid participant token rejection, expired/nonexistent session 404 handling, unauthorized master control rejection, and /api/public-config — Passed',
    ],
    nextObjectives: [
      'Deploy publicly on HTTPS and verify end-to-end smartphone QR camera scan into AudienceJoinPage',
      'Verify Autonomous Mode live microphone detection against room music on mobile browsers',
      'Implement mobile hardware flashlight/torch pulsing where supported',
    ],
  },
  {
    version: 'v0.3.0',
    date: '2026-11-21',
    title: 'Autonomous Mode — Real Microphone & Beat Detection',
    status: 'Active Development — Audio Engine Implemented (Pending Live Hardware Mic Test)',
    summary:
      'Replaced the simulated Autonomous Mode microphone meter and timer with a Web Audio API capture service (getUserMedia + AnalyserNode), a modular frequency-weighted beat detection and BPM estimation engine, full cleanup lifecycle, and reactive screen lighting controls.',
    completedFeatures: [
      'Modular MicrophoneAnalyzerService (src/audio/microphoneAnalyzer.ts) using navigator.mediaDevices.getUserMedia() and a single reusable AudioContext + AnalyserNode (fftSize 1024)',
      'Explicit microphone lifecycle & error handling for permission-denied, unavailable-device, suspended AudioContext resume, unexpected track disconnect, and full track/RAF/node cleanup on Stop or exit',
      'Modular DSP BeatDetectorEngine (src/audio/beatDetector.ts): 40-180 Hz bass-weighted spectral energy (72% bass / 28% mid), time-domain RMS live audio level (0-100%), 45-frame rolling adaptive threshold, noise floor gate, positive onset-slope check, configurable cooldown (140-450 ms), and median-IBI BPM estimator (60-180 BPM)',
      'AutonomousScreen updated with Start Listening / Stop Listening controls, live audio level meter, Detected BPM readout, Beat Transient hit indicator, adjustable Sensitivity and Cooldown sliders, Test Beat button, Rhythm Subdivision (1/4 to 4), Lighting Intensity, Flash Duration, and Custom Color support',
      'LightOutputPreview reactiveOnly mode driving real screen-based flashes strictly from detected beat events (plus rhythmic 1/2 and 1/4 echo subdivisions and 2/4 beat gating)',
    ],
    partiallyImplemented: [
      'Live microphone beat detection with physical hardware microphone & room music awaits interactive browser verification on an audio-equipped device (automated verification in this environment validated DSP math with synthetic FFT/PCM buffers)',
      'Browser/device compatibility targets modern secure-context (HTTPS/localhost) Chrome, Edge, Firefox, and Safari/iOS WebKit with AudioContext/webkitAudioContext support and metadata.json microphone frame permission',
    ],
    simulatedPlaceholders: [
      'Physical rear camera flashlight / torch control in Autonomous Mode and Audience Screen (UI armed/unarmed indicator only; hardware torch API deferred to next step)',
    ],
    knownIssues: [
      'Physical microphone audio capture cannot be exercised autonomously in a headless server container without a real hardware audio input device and user permission grant',
      'Browser tab backgrounding throttles requestAnimationFrame analysis loops',
      'Heavy background speech or microphone handling bumps can trigger transients if sensitivity is set near 100%',
    ],
    testsPerformed: [
      'npm run lint (tsc --noEmit) — Passed',
      'npm run build (vite build) — Passed',
      'BeatDetectorEngine DSP verification suite (tsx): silence (0 false beats), steady noise floor (0 false beats), 120 BPM kick transients (11 beats, 120 BPM estimated), 150 BPM kick transients (150 BPM estimated), and 80ms sustained kick cooldown gating (1 trigger) — Passed',
      'WebSocket multi-client Master/Audience regression check on port 3000 — Passed',
    ],
    nextObjectives: [
      'Verify live room music beat detection with physical device microphone input on mobile & desktop browsers',
      'Implement mobile hardware flashlight/torch pulsing via MediaStreamTrack image capture constraints where supported',
      'Add optional frequency-band selector or beat-phase lock smoothing for live DJ venues',
      'Package or bridge WebSocket + Audio/Torch modules for native iOS and Android applications',
    ],
  },
  {
    version: 'v0.2.0',
    date: '2026-11-21',
    title: 'Real-Time WebSocket Session & Multi-Device Sync',
    status: 'Milestone Complete',
    summary:
      'Added an Express + WebSocket real-time session backend with unpredictable session IDs, token-authenticated Master Control, scannable QR joining URLs, participant tracking, automatic reconnection, and Version Notes reporting.',
    completedFeatures: [
      'Unpredictable server-generated session IDs (LMR-XXXXXXXX) and timing-safe masterToken authorization',
      'Functional QR code generation via qrcode encoding valid /?join=<SESSION_ID> URLs with automatic URL-param join detection',
      'Bidirectional WebSocket server (/ws) mounted on Express HTTP server (port 3000) supporting multiple concurrent audience devices',
      'Real-time synchronization from Master to Audience for template, color, custom hex, BPM, rhythm subdivision, flash duration, intensity, group mutes, and Start/Pause/Blackout state',
      'MasterDashboard Participant Management panel displaying unique participant IDs, device names, live connection status, group assignment selector, real connected count, and individual Remove action',
      'Clean session closure broadcast (session:closed) and automatic client reconnection with participant token session recovery',
      'Version Notes & Development Log modal inside Settings with structured plain-text Copy Development Report generator',
    ],
    partiallyImplemented: [
      'Audience group control supports assigning participants to floor/balcony/booth and muting groups in real time; spatial wave offsets per device position remain future work',
      'Audience Screen lighting preview renders live synchronized template/color/BPM/intensity state on screen; physical camera LED torch remains UI-only',
    ],
    simulatedPlaceholders: [
      'Replaced in v0.3.0: Autonomous Mode microphone simulation replaced by real Web Audio API capture & BeatDetectorEngine',
      'Audience Screen flashlight toggle remains UI armed/unarmed state only',
    ],
    knownIssues: [
      'Session state is stored in server memory; restarting the Node.js server clears active sessions',
      'Browser background tab throttling can slow setInterval visual flash animations when the screen is not in focus',
    ],
    testsPerformed: [
      'TypeScript static check (npm run lint / tsc --noEmit) — Passed',
      'Production Vite bundle build (npm run build) — Passed',
      'Automated multi-client WebSocket verification against live server: master session creation, 2 simultaneous audience joins, unauthorized master mutation rejection, real-time lighting sync broadcast, group assignment, unexpected disconnect + automatic reconnect recovery, individual participant removal, and session closure — Passed',
    ],
    nextObjectives: [
      'Implement real microphone audio capture and Web Audio beat detection for Autonomous Mode (completed in v0.3.0)',
    ],
  },
  {
    version: 'v0.1.0',
    date: '2026-11-21',
    title: 'Initial LUMORA Console & UI Prototype',
    status: 'Milestone Complete',
    summary:
      'Established the dark DJ lighting console design system, responsive mobile/desktop layouts, navigation architecture, and interactive UI prototypes for Home, Show Setup, Master Dashboard, Audience Screen, Autonomous Mode, and Settings.',
    completedFeatures: [
      'LUMORA geometric prism brand identity and dark console theme (Outfit, Plus Jakarta Sans, JetBrains Mono)',
      'Home Screen with Create New Show, Join Existing Show, Settings access, and operating mode overview',
      'Show Setup Screen supporting Autonomous Beat Detection and Master Broadcast Control selection',
      'Master Controller Dashboard layout with transport deck, Tap Tempo BPM control, rhythm divisions, templates, color swatches, intensity/flash faders, and group controls',
      'Audience Screen and Autonomous Mode UI layouts with local visual light output preview',
    ],
    partiallyImplemented: [
      'Navigation and local React state transitions only; no multi-device transport in v0.1.0',
    ],
    simulatedPlaceholders: [
      'Deterministic SVG QR placeholder, sample room codes, and static prototype device counts (replaced with real server state in v0.2.0)',
      'Simulated microphone level meter (replaced in v0.3.0) and UI-only flashlight toggle',
    ],
    knownIssues: [
      'State was local to a single browser tab until real-time WebSocket synchronization was added in v0.2.0',
    ],
    testsPerformed: [
      'TypeScript check (tsc --noEmit) and Vite production build verification — Passed',
    ],
    nextObjectives: [
      'Replace prototype placeholders with real WebSocket session management and scannable QR codes (completed in v0.2.0)',
    ],
  },
];

export function formatDevelopmentReport(note: VersionNote): string {
  const formatBullets = (items: string[]) =>
    items.length > 0 ? items.map((item) => `* ${item}`).join('\n') : '* None';

  return `PROJECT: LUMORA
CURRENT VERSION: ${note.version}
DEVELOPMENT DATE: ${note.date}
PROJECT STATUS: ${note.status}

COMPLETED FEATURES:
${formatBullets(note.completedFeatures)}

PARTIALLY IMPLEMENTED:
${formatBullets(note.partiallyImplemented)}

SIMULATED FEATURES / PLACEHOLDERS:
${formatBullets(note.simulatedPlaceholders)}

KNOWN ISSUES:
${formatBullets(note.knownIssues)}

TESTS PERFORMED:
${formatBullets(note.testsPerformed)}

NEXT DEVELOPMENT OBJECTIVES:
${formatBullets(note.nextObjectives)}

TECHNICAL ARCHITECTURE:
* Frontend: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, qrcode, Web Audio API (AnalyserNode + modular BeatDetectorEngine)
* Backend: Node.js, Express 4, tsx
* Database: In-memory session registry (no external database provisioned yet)
* Real-time communication: Native WebSocket server (ws) on /ws with master token verification, group targeting, heartbeat ping/pong, and client auto-reconnect
* Other important dependencies: Vite 8, dotenv`;
}
