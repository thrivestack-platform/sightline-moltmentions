# Sightline

Sightline is a sample SaaS product that shows marketing teams how AI engines talk about their brand. It is a made-up company. Its job is to prove that a complete, working product can be built on the MoltMentions API alone.

The app is built and runs end to end. To try it with no key and no cost, run `npm run demo` and open http://127.0.0.1:3100. The sketches below are the original plan, and the real screens differ in small ways (see "Status" at the end).

## What a user can do

1. Set up their brand in about two minutes.
2. See where AI engines mention them, who gets cited instead, and how that changes over time.
3. Add and remove the prompts their buyers would ask.
4. Re-run the check whenever they want, always seeing the price first.
5. Get a list of pages and content to fix.

## How it is put together

- **MoltMentions is the whole backend.** Brands, prompts, answers, metrics, audits and balance all come from the API. Sightline keeps no data of its own.
- **One dedicated MoltMentions account** is created only for this product. Its API key sits in a `.env` file on the server. `.env` is never committed to git and never sent to the browser, so nobody using the app can see it.
- **Nothing is spent without a yes.** Before any paid action the app shows the price, and runs only after the user confirms that exact amount.
- **Demo mode.** `npm run demo` runs the whole app on a fake API, free and with no key.

## The whole journey

```text
   Visit Sightline
         |
         v
  +---------------+     first time      +-----------------------+
  |  Signed in?   | ------------------> |      Onboarding       |
  +---------------+                     |  (4 short screens)    |
         | yes                          +-----------+-----------+
         |                                          |
         v                                          v
  +-------------------------------------------------------------+
  |                          THE APP                            |
  |  Overview  Prompts  Runs  Competitors  Sources  Actions ... |
  +----+-----------+----------+-----------------------+---------+
       |           |          |                       |
       |           |          v                       v
       |           |   Start a new check      Audit a page /
       |           |   (see price, confirm)   get content ideas
       |           v                          (see price, confirm)
       |     Add / remove prompts
       v
  Watch visibility change over time
```

## Onboarding

Four screens. One decision each. A progress bar at the top, Back on every screen after the first. If someone leaves halfway, they pick up where they stopped.

```text
  You  ->  Your brand  ->  Your market  ->  First check  ->  Overview
  (1)        (2)             (3)              (4)
```

### 1. You

```text
+--------------------------------------------------------+
|  Sightline                          [====----------]   |
|                                                        |
|  Welcome. Let's find out what AI says about you.       |
|                                                        |
|  Your name        [ Priya Shah                     ]   |
|  Your role        [ Head of Marketing           v  ]   |
|  Company website  [ acme.com                       ]   |
|                                                        |
|                                  [ Continue ]          |
+--------------------------------------------------------+
```

### 2. Your brand

Sightline reads the website and shows what it understood. The user corrects anything wrong.

```text
+--------------------------------------------------------+
|  Sightline                          [========------]   |
|                                                        |
|  Is this your company?                                 |
|                                                        |
|  Acme  -  invoicing software for small agencies        |
|  Market  [ United States v ]   Language [ English v ]  |
|                                                        |
|  This step costs $0.0420. Your balance: $4.81          |
|                                                        |
|  [ Back ]                    [ Yes, spend $0.0420 ]    |
+--------------------------------------------------------+
```

### 3. Your market

Sightline suggests who the buyers are, who the competitors are and which topics matter. The user ticks what to keep.

```text
+--------------------------------------------------------+
|  Sightline                          [===========---]   |
|                                                        |
|  Who do you compete with?                              |
|  [x] FreshBooks   [x] Harvest   [ ] Wave   [x] Bonsai  |
|                                                        |
|  Which topics should we ask about?                     |
|  [x] best invoicing software                           |
|  [x] invoicing for freelancers                         |
|  [ ] late payment reminders                            |
|                                                        |
|  [ Back ]                              [ Continue ]    |
+--------------------------------------------------------+
```

### 4. First check

```text
+--------------------------------------------------------+
|  Sightline                          [==============]   |
|                                                        |
|  Run your first check                                  |
|                                                        |
|  Engines   [x] ChatGPT   [ ] Gemini   [ ] Others...    |
|                                                        |
|  Write 10 prompts ............................ $0.1500 |
|  Ask them on ChatGPT ......................... $0.0300 |
|  --------------------------------------------------    |
|  Total ....................................... $0.1800 |
|  Balance ...................................... $4.77  |
|                                                        |
|  [ Back ]                       [ Run it, spend $0.18 ]|
+--------------------------------------------------------+
```

Then a progress screen ("Writing prompts", "Asking ChatGPT", "Reading answers") and the Overview opens when the results are in.

## Paying for things

Every paid action in the app follows the same path, so users always know what they will spend.

```text
  User clicks "Run a check"
            |
            v
  App asks the API for the price      (free)
            |
            v
  Shows each line + total + balance
            |
     +------+--------------------+
     | balance too low?          |
     v yes                       v no
  "Not enough credit.        [ Run it, spend $X ]
   Pick fewer engines."              |
                                     v
                          User confirms that amount
                                     |
                                     v
                          App runs it (charged once,
                          even if the user clicks twice)
                                     |
                                     v
                          Shows what was billed
                          and the new balance
```

## The app

Left menu, brand switcher at the top, balance in the corner.

```text
+----------+-------------------------------------------------------+
| Sightline|  Acme  v                           Balance $4.77  (o) |
|          +-------------------------------------------------------+
| Overview |                                                       |
| Prompts  |   (page content, see below)                           |
| Runs     |                                                       |
| Competit.|                                                       |
| Sources  |                                                       |
| Brand kit|                                                       |
| Actions  |                                                       |
| Spend    |                                                       |
| Settings |                                                       |
+----------+-------------------------------------------------------+
```

The look follows the MoltMentions design system (colours, fonts, buttons, dark and light themes), and the results pages are the live version of the assessment report tabs.

### Overview

```text
+--------------------------------------------------------------+
|  Overview                                [ Run a new check ] |
|                                                              |
|  Visibility    Avg position    Share of voice    Citations   |
|    42%  +6       2.4  -0.3        18%  +2          31  +9   |
|                                                              |
|  Visibility over time                                        |
|   60|                                      ____/ ChatGPT     |
|   40|              ____/\____/\___/------                     |
|   20|  ___/\______/                          Gemini          |
|     +---------------------------------------------------     |
|      Oct       Nov                  Dec                      |
|                                                              |
|  Where you lose                                              |
|   "best invoicing software"            FreshBooks wins       |
|   "invoicing for freelancers"          Harvest wins          |
+--------------------------------------------------------------+
```

### Prompts

The place where users add and remove what is asked. (The MoltMentions API has no call to edit a prompt or move it to another topic, so Sightline does not offer either.)

```text
+--------------------------------------------------------------+
|  Prompts                               [ + Add prompts ]      |
|                                                              |
|  Topic: best invoicing software (6)                          |
|  +---------------------------------------+---------+------+ |
|  | Prompt                                | Mention | Row  | |
|  +---------------------------------------+---------+------+ |
|  | What is the best invoicing tool...    |   3/4   | ...  | |
|  | Which invoicing app is cheapest...    |   1/4   | ...  | |
|  | Invoicing software for agencies...    |   0/4   | ...  | |
|  +---------------------------------------+---------+------+ |
|                                                              |
|  Click a prompt to read every engine's answer and sources.   |
+--------------------------------------------------------------+
```

Each row: read the answers, or remove the prompt.

### Runs

```text
+--------------------------------------------------------------+
|  Runs                                      [ Start a check ] |
|                                                              |
|  14 Dec   ChatGPT, Gemini     30 prompts    billed $0.2700   |
|  07 Dec   ChatGPT, Gemini     30 prompts    billed $0.2700   |
|  30 Nov   ChatGPT             24 prompts    billed $0.0720   |
|                                                              |
|  Running now:  ChatGPT [=========-] 27/30   Gemini [====---] |
+--------------------------------------------------------------+
```

### Sources

```text
+--------------------------------------------------------------+
|  Sources            [ All ] [ Review sites ] [ Your pages ]  |
|                                                              |
|  Domain           Type           Cited      Your pages       |
|  g2.com           review site     48          -              |
|  capterra.com     review site     41          -              |
|  acme.com         your site       12          5 pages        |
|  reddit.com       community       9           -              |
+--------------------------------------------------------------+
```

### Actions (what to fix)

```text
+--------------------------------------------------------------+
|  Actions                                                     |
|  [ Audit a page ]  [ Scan my site ]  [ Content ideas ]       |
|                                                              |
|  Page audit: acme.com/pricing                 Score 72/100   |
|   HIGH    AI crawlers are blocked in robots.txt   [ See fix ]|
|   MEDIUM  No FAQ section for buyer questions      [ See fix ]|
|                                                              |
|  Content ideas                                               |
|   Write: "Invoicing for agencies, a buyer's guide"  [Outline]|
|   Get listed: capterra.com category page          [Template] |
+--------------------------------------------------------------+
```

### Other pages, in short

| Page | What the user does |
|---|---|
| Competitors | See who is mentioned next to or instead of them. Add or remove a competitor. |
| Brand kit | Read and edit the saved profile: buyers, personas, topics, market, language. |
| Spend | See the balance, every charge and a link to top up. |
| Settings | Switch or archive a brand, theme, sign out. |

## Which API powers which page

| Page | MoltMentions API area |
|---|---|
| Onboarding | Brands, Brand kit, Prompts, Runs, Wallet estimate |
| Overview | Analytics (AI visibility), Runs |
| Prompts | Prompts, Topics, per-prompt answers |
| Runs | Runs, Wallet estimate |
| Competitors, Brand kit | Brand kit |
| Sources | Analytics (cited domains, cited pages) |
| Actions | Page audit, Crawl insights, Content ideas |
| Spend | Wallet balance, transactions, usage |
| Settings | Brands |

## Keeping the balance safe

Because the whole product runs on one dedicated account, the balance is shared by everyone who uses it. So:

- Every paid action needs the user to confirm the price.
- A daily spend limit stops the app from spending more than a set amount (default $5, set in `.env`).
- A public copy on a subdomain can run in demo mode only, so nobody spends real credit.

## Setup

Needs Node 20.12 or newer. There is nothing to install: the app has no dependencies. Run `npm test` to check it.

```text
1. Create a MoltMentions account just for Sightline and add some credit.
2. Create an API key in its dashboard.
3. Copy .env.example to .env and put the key in it.   (.env is git-ignored)
4. npm start        or        npm run demo   (no key, no cost, example brand)
   npm run demo:new   (no key, no cost, starts at onboarding with an empty account)
```

## Status

All nine pages and the four onboarding screens are built and run end to end against the built-in fake API. `npm test` runs 13 server tests. The pages were also checked in a browser at desktop, tablet and phone widths, in dark and light.

The real screens differ from the sketches above in a few ways:

- The price of each paid action appears in a confirmation dialog, not inline on the page.
- The Runs page shows the latest check plus what past checks cost. The API has no list of runs, so history comes from billing records.
- The trend chart makes one API call per week, because the API has no time series.
- Onboarding builds the full brand profile in one paid step.
- The Prompts page can add and remove prompts. The API has no call to edit a prompt or move it to another topic.

Things to know when you build on it:

- **Engine list.** It is kept in one file, `lib/plans.js`, and not read from the API. Edit it there if the supported engines change.
- **Content ideas price.** That quote uses the action name `content_ideas.recommendations`. If the quote is refused, check the name in `lib/plans.js` against the API reference.
- **No sign-in.** The live app listens only on your own computer. A public copy should run in demo mode only.

Out of scope for version 1: teams and roles, payments inside Sightline, scheduled runs, email reports, white-label.
