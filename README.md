# Sightline

Sightline is a sample SaaS product that shows marketing teams how AI engines talk about their brand. It is a made-up company. It exists to show how a whole product can be built on the MoltMentions API.

To try it with no key and no cost, run `npm run demo` and open http://127.0.0.1:3100.

## What a user can do

1. Set up their brand.
2. See where AI engines mention them, who gets cited instead, and how that changes over time.
3. Add and remove the prompts their buyers would ask.
4. Run the check again when they want, seeing the price first.
5. Get a list of pages and content to fix.

## How it is put together

The browser talks only to the Sightline server. The server holds the API key and calls MoltMentions.

```mermaid
flowchart LR
    B["Browser<br/>Sightline screens"] --> S["Sightline server<br/>holds the API key"]
    S --> M["MoltMentions API<br/>brands, prompts, runs,<br/>reports, balance"]
    S --> L["Google favicon service<br/>brand logos only"]
    S -. "npm run demo" .-> F["Fake API<br/>example data, no cost"]
```

Brands, prompts, answers, figures, audits and balance come from MoltMentions, and Sightline keeps no database. It uses one MoltMentions account made for this product. That account's API key sits in `.env` on the server, which is not committed to git and not sent to the browser. Demo mode runs the whole app on the fake API.

## The journey through the app

```mermaid
flowchart TD
    A([Open Sightline]) --> Q{Any brands yet?}
    Q -- No --> O[Onboarding]
    Q -- Yes --> P[Brand picker]
    P -- "Create brand" --> O
    P -- "Open a brand" --> D[Brand dashboard]
    O --> D
    D --> R["AI visibility report<br/>see where the brand stands"]
    D --> X["Recommended actions<br/>see what to fix"]
    R -- "Run a new check" --> C[["Confirm the price"]]
    X -- "Audit, scan or ask for ideas" --> C
    C --> N[New results on the screen]
```

## Onboarding

Four screens. Green boxes are free. Orange boxes show a price first and spend only after a yes. If someone leaves halfway, onboarding picks up at the first step that is not done.

```mermaid
flowchart TD
    S1["1. You<br/>name, role, website<br/><i>creates the brand</i>"]
    S2["2. Your brand<br/>market and language<br/><i>reads the website, builds the brand kit</i>"]
    S3["3. Your market<br/>keep or change competitors and topics<br/><i>saves the brand kit</i>"]
    S4A["4a. First check: write prompts<br/><i>writes, saves and turns them on</i>"]
    S4B["4b. First check: ask the engines<br/><i>runs the prompts</i>"]
    OV([Overview])

    S1 --> S2 --> S3 --> S4A --> S4B --> OV

    classDef free fill:#e6f4ea,stroke:#2e7d32,color:#10240f
    classDef paid fill:#fdecd8,stroke:#d2691e,color:#2b1503
    class S1,S3 free
    class S2,S4A,S4B paid
```

Step 4 asks for two separate yeses, one to write the prompts and one to run them. A brand that already has prompts goes straight to the run.

## Paying for things

Every paid action follows the same path, so users know what they will spend before they spend it.

```mermaid
sequenceDiagram
    actor U as User
    participant S as Sightline server
    participant M as MoltMentions API

    U->>S: Click a paid button
    S->>M: Ask for the price (free)
    M-->>S: Lines, total, balance
    S-->>U: Show the price in the page

    alt Balance or daily limit is too low
        S-->>U: Explain why it cannot run
    else User confirms that exact amount
        U->>S: Run it
        S->>S: Check the amount, the daily limit, no other job running
        S->>M: Start the work with an idempotency key
        loop Until finished
            U->>S: How far is it?
        end
        S-->>U: Result and what was billed
    end
```

A quoted price is kept for 15 minutes and can be used once.

## The screens

The app always opens on the brand picker. Inside a brand, the left menu has two groups.

```mermaid
flowchart LR
    D[Brand dashboard] --> R[AI visibility report]
    D --> A[Recommended actions]
    R --> R1["Overview, Topics, AI Engines"]
    R --> R2["Prompts, Runs"]
    R --> R3["Competitors, Sources"]
    R --> R4["Brand kit, Spend, Settings"]
    A --> A0[Overview]
    A --> A1["Technical: Crawl insights,<br/>Entity signals, Content and SEO"]
    A --> A2["Content: Owned, Earned"]
```

| Screen | What the user does | MoltMentions API area |
|---|---|---|
| Overview | Sees the headline figures, the trend, engines, competitors and topics | Analytics, Runs |
| Topics, AI Engines | Compares the brand by topic or by engine | Analytics |
| Prompts | Adds or removes prompts and reads each engine's answer | Prompts, Analytics |
| Runs | Sees the latest check and past costs, starts a new one | Runs, Wallet |
| Competitors | Sees who is named instead, edits the tracked list | Analytics, Brand kit |
| Sources | Sees which domains and pages get cited | Analytics |
| Brand kit | Reads and edits the saved brand profile | Brand kit |
| Recommended actions | Audits a page, scans the site, asks for content ideas | Page audit, Crawl insights, Content ideas |
| Spend | Sees the balance, charges and usage | Wallet |
| Settings | Adds, renames or archives a brand, sets the theme | Brands |

The API has no call to edit a prompt or move it to another topic, so Sightline offers neither. It takes the history of past checks from the billing records. The trend chart makes one call per week.

Prices appear in a panel inside the page.

## Look

The look follows the MoltMentions report templates: the dotted top bar with the serif title, the side menu with icons, the score gauge, metric tiles, mono tags, sticky-header tables and orange bars. Recommended actions uses the recommendations template's expandable rows and copy boxes.

The three fonts (Libre Franklin, Source Serif 4, IBM Plex Mono) load from Google Fonts, so the server's content security policy allows `fonts.googleapis.com` and `fonts.gstatic.com`. Without them the pages use system fonts.

Brand logos are the one lookup that does not go through the MoltMentions API, because the public API has no logo endpoint. The server fetches each brand's favicon from Google's favicon service (`t1.gstatic.com/faviconV2`), keeps it for 24 hours and serves it from `/api/logo?domain=...`. Only the brand's public domain is sent. If the lookup fails, the brand's initial is shown. Demo mode makes the same lookup.

## Keeping the balance safe

The whole product runs on one account, so everyone who uses it shares the balance.

- Every paid action needs the user to confirm the price.
- A daily limit stops the app from spending more than a set amount (default $5, `DAILY_SPEND_CAP_USD` in `.env`).
- The app has no sign-in, so the live version listens only on your own computer. A public copy should run in demo mode.

## Setup

Needs Node 20.12 or newer. There is nothing to install, because the app has no dependencies. Run `npm test` to check it.

1. Create a MoltMentions account for Sightline and add some credit.
2. Create an API key in its dashboard.
3. Copy `.env.example` to `.env` and put the key in it. `.env` is git-ignored.
4. Start it with one of these:

| Command | What it does |
|---|---|
| `npm start` | Live app, uses your key |
| `npm run demo` | Fake API, example brand, no key, no cost |
| `npm run demo:new` | Fake API with an empty account, starts at onboarding |
| `npm run live` | Like `start`, restarts when a file changes |
| `npm run live:demo` | Like `demo`, restarts when a file changes |

## Status

All the screens above and the four onboarding screens run end to end against the fake API.

### Known gap for live use

The figures on Overview, Topics, AI Engines, Prompts, Competitors and Sources come from four older analytics calls (`/v1/analytics/ai_visibility`, `/v1/analytics/visibility/by_prompt`, `/v1/analytics/cited_domains`, `/v1/analytics/cited_pages`) that MoltMentions has replaced with answer analytics reports. These figures work in demo mode. Do not rely on them with a live key until Sightline is moved to the reports.

### When you build on it

- The engine list is kept in `lib/plans.js`. The app does not read it from the API.
- The content ideas price covers keeping the latest run's answers and writing the recommendations. The action names are in `lib/plans.js`.

Out of scope for version 1: teams and roles, payments inside Sightline, scheduled runs, email reports, white-label.
