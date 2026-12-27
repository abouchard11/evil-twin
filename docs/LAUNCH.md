# Launch copy — for Alex's approval

Nothing in this file goes public until Alex says so. Edit freely; the voice
should sound like Alex, not a press release. No marketing words.

**Launch day (default):** Tuesday, Dec 29, 2026, 9:00 AM ET (6:00 AM PT).
Confirm with Alex.

---

## 1. Show HN

**Title** (73 chars, under the 80 limit)

> Show HN: Evil Twin – an agent uses my Mac while I keep using it

**URL:** https://github.com/abouchard11/evil-twin

**First comment (Alex):**

> I share this Mac with an agent all day. Every desktop-agent tool I tried takes
> over the mouse: the cursor jumps to where it's working, my window loses focus,
> and I stop what I'm doing until it's finished.
>
> Evil Twin is the setup I actually use instead. It's three MIT projects wired
> together:
>
> - Freefall (Walid Boulanouar) plans the task and posts clicks and keys to the
>   target app, so the real pointer never moves.
> - cua-driver (trycua) draws a blue cursor that arcs to the target and ripples
>   when it clicks. You can see where the agent is working without losing your
>   mouse.
> - Hermes Agent (Nous Research) is the MCP client.
>
> The demo is a real reCAPTCHA v2: the blue cursor ticks the box, clicks the
> image tiles and hits Submit while I keep typing in another window. My pointer
> stays in the text window the whole time.
>
> We added three small patches to Freefall 0.2.0 (the frame gate reports
> separate changed rects, the overlay stops waking the CPU at 60 Hz when idle,
> and the Jev decider gets the images header it needs) and pinned that version
> on purpose: with confirmations off, 0.2.0 only still asks for quit and close
> shortcuts, while 0.3.1 also forces a confirmation on sign-ins, signatures and
> payments — which defeats the point when nobody is watching. The 0.3.1
> `always_ask` switch is included as an optional patch.
>
> Feedback welcome, especially on the pointer rule and the gate behaviour on
> other setups. Repo and demo script: https://github.com/abouchard11/evil-twin

**Anticipated questions** (answer only if asked; keep answers short)

| Q | A |
|---|---|
| Isn't this just Freefall? | Freefall is the engine, yes. We didn't build it. What we added is the working shared-use recipe: background clicks + the visible agent cursor + Hermes MCP wiring + the patches 0.2.0 needed for frame tracking, idle CPU and the Jev header (with `confirmations = false`, 0.2.0 only asks on quit/close shortcuts). Credits are at the top of the README. |
| Why pin 0.2.0 instead of latest? | 0.2.0 with `confirmations = false` only still asks for quit and close shortcuts; sign-ins, sends and submits go through. 0.3.1's gate also forces confirmation on credentials, signatures and payments even with confirmations off. We pin 0.2.0 (our three patches fix frame tracking, idle CPU and the Jev header — not confirmations) and ship the `always_ask` patch for 0.3.1 if you want the newer code. |
| Does it really not move my mouse? | Correct. Clicks are posted to the target pid (CGEventToPid or AX press). The script checks `NSEvent.mouseLocation` before and after: 0 px. |
| Can I use my keyboard/mouse while it works? | Yes, that's the point. The video shows the real pointer typing the whole time. |
| Which models does it need? | The planner is any OpenAI-compatible endpoint (demo: DeepSeek 4.1 Flash via OpenUncensored); the safety decider is TypeSafe Jev. Both keys are yours. |
| Linux / Windows? | macOS only for this recipe — Freefall's app is macOS. Freefall and cua-driver have Linux/Windows clients upstream; we haven't tested that path. |
| Captcha legality / ToS? | It's a real reCAPTCHA v2 demo page. Fine for demos; check the terms of wherever you point it. |
| Privacy? | The brain, app and scripts run locally and the brain listens on 127.0.0.1 only. Images leave the Mac to the services you configure: your planner model (unless local), the Jev decider (TypeSafe) for safety checks, and — for an image-grid challenge — the vision classifier (`EVIL_TWIN_VISION_API_KEY`, OpenAI by default), which receives the window screenshot unless you pass `--cells`. |
| Cost? | Your model calls. The demo takes a handful of small calls per task; a couple of cents on the cheap models we used. |
| Is the blue cursor deepfake-y? | It's just a drawn cursor over the screenshot, not a fake screen recording. The capture is a plain screen recording; the cursor is cua-driver's real overlay window. |
| Something doesn't work after install. | Permissions are per-signature on macOS. Our installer uses Freefall's stable local identity so you grant Screen Recording/Accessibility once. Troubleshooting is in `docs/HOW-IT-WORKS.md` and the skill. |

---

## 2. X thread (6 posts, video first)

1. Your agent uses your Mac while you keep using it.
   My pointer never moves. The blue cursor does the work. [video]

2. A real reCAPTCHA v2, top to bottom: box → image grid → VERIFY → Submit.
   Meanwhile I'm typing in the window on the right.

3. Under the hood: clicks are posted to the target app's process, not the
   system cursor. That's Freefall's background mode. The blue cursor is
   cua-driver's agent cursor.

4. I glued three MIT projects together — Hermes (Nous Research), Freefall
   (Walid Boulanouar), cua-driver (trycua) — plus three small Freefall patches
   and the recipe to run it with confirmations off (quit/close still ask).

5. Repo, demo script and installer (macOS): github.com/abouchard11/evil-twin

6. Huge credit to the upstream authors. We just made them work together as
   one shared-use desktop agent. If that's useful, a star helps.

---

## 3. LinkedIn (Alex voice)

I share this Mac with an agent all day. Every desktop agent I tried takes the
mouse — the cursor jumps away, my window loses focus, and I wait.

This one doesn't. A blue cursor clicks in the Chrome window on the left and
solves a real reCAPTCHA while I keep typing on the right. My pointer never
moves.

It's three open-source projects glued together: Hermes (Nous Research),
Freefall (Walid Boulanouar) and cua-driver (trycua), plus three patches of
ours and the working recipe.

Repo and 65-second demo: github.com/abouchard11/evil-twin

---

## 4. Reddit (spaced 24 h apart, check each sub's rules)

**r/LocalLLaMA** — "I wired Freefall + cua-driver + Hermes so an agent clicks
your Mac without touching your mouse (demo: solving a reCAPTCHA while I type)"

**r/macapps** — "Evil Twin: a second, visible cursor that uses your Mac while
you keep using it (macOS, MIT, demo inside)"

**r/selfhosted** — "Shared-use desktop agent: Hermes + Freefall + cua-driver,
all local, one installer"

Body: 4 short paragraphs (what it is, what you see in the video, how it works,
credits + link). Link to the GitHub repo, not an image host. Answer every
comment for the first few hours.

---

## 5. Newsletter / creator tips (after HN)

**Subject:** An agent that uses your Mac while you keep using it (65 s demo)

One-liner: Evil Twin is an open-source macOS recipe (Hermes + Freefall +
cua-driver) that lets an agent solve a reCAPTCHA in one window with a visible
blue cursor while the real pointer keeps typing in another. Repo + demo:
https://github.com/abouchard11/evil-twin

Targets (find their current submission form with Firecrawl): Ben's Bites,
TLDR AI, The Rundown, AI Tool Report, Latent Space. Budget ≤ $30 if a paid
slot is needed.

---

## 6. Treg

Publish `evil-twin` as a skill/recipe on treg.to after the repo is public; add
the Treg link to the README's star CTA section.

---

## 7. After launch

- Answer every HN / X / Reddit comment for the first 3 hours.
- Watch HN rank hourly; re-share the clip as a standalone tweet if it sticks.
- Track stars: `gh api repos/abouchard11/evil-twin --jq .stargazers_count`,
  append to `takes/stars.log` every few hours.
- Week 2: blog post on midnightdev.dev (`/work/evil-twin`), link back to the repo.

Star math (honest): a front-page HN hit for a visual dev tool usually lands
300–1,500 stars; 500 is the target if HN lands, 1,000 is the stretch.
