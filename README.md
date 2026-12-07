# AI Proposal Generator

A web tool that turns a field technician's job details into a formatted, ready-to-paste customer proposal. It was built as an internal tool for a low-voltage services company (access control, cameras, door hardware, networking) to help its technicians produce proposals quickly.

> **This is an anonymized version of a real internal tool.** "Northwind Technologies" is fictional. Client names, addresses, pricing and the company's own proposal wording have been replaced with samples, and deployment identifiers have been moved into git-ignored config files. The architecture and code are otherwise the working system.

## The problem

Writing a proposal for an installation job means turning site notes into a consistent document: the same section order every time, the same wording for recurring caveats, exact quantities, and a labor total that matches the quote. The proposal software in use (Quotient) also has its own text markup, so a draft written elsewhere has to be reformatted before it can be pasted in. This tool does that conversion from a structured form.

## What it does

- **Structured job forms.** Nine job types (ButterflyMX, cameras, Doorking, door hardware, astragals, WiFi, access-control expansion, LiftMaster, and a free-form Custom tab), each with the hardware and options that type needs.
- **Proposal generation.** The form data is combined with a house-style ruleset and sent to Claude, which returns the proposal in Quotient's markup. The result is split into per-section copy boxes that match Quotient's fields.
- **AI Fill.** Paste an email thread or site notes and the tool maps them onto the form. Every proposed value is shown with a confidence level and the source text it came from, and nothing is applied until the user accepts it.
- **Pricing.** Ticking a hardware box adds a priced line item. Labor, discounts, tax and totals are calculated in code.
- **Drafts, templates and history** are kept in the browser's local storage. Nothing is written to a database.
- **A fixed-wording email tab** that fills blanks in a template without any AI, for text that must never vary.

## Architecture

```
Browser (public/index.html, one static page)
   │  Google sign-in via Firebase Auth  →  ID token
   │
   │  POST /api/generateProposal      { prompt }
   │  POST /api/extractProposalData   { sourceText, formSchema }
   ▼
Firebase Hosting ── rewrites /api/* ──► Cloud Functions (functions/index.js)
                                          1. verify the ID token
                                          2. check verified email + allowed domain
                                          3. call the Anthropic Messages API
                                             (key held in Secret Manager)
```

| Path | Role |
| --- | --- |
| `public/index.html` | The whole frontend: forms, pricing, prompt assembly, AI Fill preview, local drafts. |
| `functions/index.js` | Two HTTP functions. `generateProposal` writes the proposal text; `extractProposalData` maps pasted text onto form controls using a forced tool call so the reply is always structured. |
| `functions/test/auth.test.js` | Access-control tests for both functions (no network, synthetic data). |
| `firebase.json` | Hosting config and the `/api/*` rewrites, so the page never hardcodes a function URL. |
| `dev-server.js` | Local server with canned responses for UI testing without a deployment. |

## Design decisions

- **The model writes prose; code does arithmetic.** Totals are computed in the browser and passed in as fixed figures the model is told to reproduce exactly. The proposal body carries one labor total, and the proposal software calculates tax and grand totals itself.
- **Access is enforced on the server.** The page hides the app behind sign-in, but the check that counts is in the functions: a valid Firebase ID token, a verified email, and the allowed domain. An unset domain denies everyone.
- **API keys never reach the browser.** They live in Google Cloud Secret Manager and are read by the function at request time.
- **Pasted text is treated as untrusted data.** AI Fill wraps the source in delimiters, tells the model it is data and not instructions, restricts output to known form control IDs, and caps input and schema size.
- **A person approves every AI-filled value.** Extraction results are a preview with evidence, not an automatic write, because a wrong quantity or price is expensive.
- **Two models, chosen by job.** A larger model for proposal prose and a faster one for structured extraction, where the user is waiting on the result.
- **Fixed text stays out of the model.** Terms, payment language and other boilerplate live in the proposal software's template rather than being regenerated each time.

## Known limitations

- The frontend is one large HTML file (about 6,700 lines) with inline script and no build step. That kept deployment simple for a small tool; a larger one should be split into modules with unit tests for pricing and validation.
- The prompt is assembled in the browser, so the server trusts signed-in users from the allowed domain to send reasonable prompts. Moving prompt assembly server-side would remove that trust.
- Automated tests cover server-side access control only. The UI is checked by hand with the local test modes below.
- The house-style ruleset in this repository is a short sample. The production version was much longer and specific to the company.

## Setup

Requirements: Node.js 24 (see `functions/package.json`), the [Firebase CLI](https://firebase.google.com/docs/cli), a Firebase project with Google sign-in enabled, and an Anthropic API key.

```sh
git clone <this-repo-url>
cd <repo>/functions && npm install && cd ..

cp .firebaserc.example .firebaserc                              # your Firebase project id
cp public/firebase-config.example.js public/firebase-config.js  # your web app config + allowed domain
cp functions/.env.example functions/.env                        # ALLOWED_DOMAIN

firebase login
firebase functions:secrets:set ANTHROPIC_API_KEY
firebase deploy --only hosting,functions
```

The three copied files are git-ignored. `ALLOWED_DOMAIN` appears in both `public/firebase-config.js` (for the sign-in hint) and `functions/.env` (the enforced check); keep them the same.

## Testing

```sh
cd functions && npm test
```

Runs the access-control tests: missing token, invalid token, wrong domain, lookalike domain, unverified email, unset domain, and the allowed case, for both functions.

For the UI, run `node dev-server.js` and open:

- `http://localhost:8123/?testfill=1` for a filled ButterflyMX job
- `http://localhost:8123/?testfill=astragal` for a filled astragal job
- `http://localhost:8123/?testfill=aifill` for a deterministic AI Fill result

Test mode shows the UI without signing in and answers from canned local responses. It does not bypass authentication on a deployed site. To proxy real API calls through the dev server, set `LIVE_ORIGIN` to your deployed site's URL.
