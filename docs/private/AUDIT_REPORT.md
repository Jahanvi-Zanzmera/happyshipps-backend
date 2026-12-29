# Audit report

Private. Do not send this file or this repository to the client. Date: 29 December 2026.

## Result

| Check          | Before                                         | After                              |
| -------------- | ---------------------------------------------- | ---------------------------------- |
| Build          | Failed, 9 type errors                          | Passes                             |
| Start          | Failed: a source file was missing              | Passes (server, Lambda, Vercel type check) |
| Lint           | None configured                                | Passes, strict rules               |
| Tests          | None                                           | 173 pass                           |
| `npm audit`    | 15 findings: 4 critical, 5 high, 6 moderate    | 0                                  |

**How behaviour was compared.** The original app (with a stand-in for its missing file) and the new one received the same
181 requests against a real MongoDB with simulated carriers. Responses, database contents and carrier calls were
compared. All remaining differences are fixes listed here, changed wording or added fields. Not covered: real carrier,
mail and storage accounts, production data, the web app, and an actual deployment.

## What you need to do

1. **Replace the EasyPost and Shippo API keys.** The old code sent failed EasyPost requests, with the key, to the browser
   and wrote them to the logs. Treat both keys as exposed. Delete old logs that contain them.
2. **Set the webhook secrets before deploying.** `EASYPOST_WEBHOOK_SECRET` must equal the secret set on the EasyPost
   webhook. Append `?token=<SHIPPO_WEBHOOK_TOKEN>` to the Shippo webhook address. Without them, tracking updates are
   refused.
3. **Compare `sendVerificationMailToUser.ts`.** `adminRoutes.ts` imported it, but it was never committed. It was written
   anew from its route (`authService.sendVerificationMail`). If your server has its own copy, compare the two.
4. **Check user accounts** for administrators you do not recognise: anyone could sign up as one.
5. **Check the web app** against "Changes that clients can notice" below.
6. **Check old bills**: orders of the last day of a month were never billed (B1). The next run for such a month will add
   them to its bill.
7. Check that MongoDB is a replica set (needed before as well) and set the new variables in `.env.example`.

No secrets were found in the code or in the git history.

## Critical, all fixed

| #  | Finding                                                                                                   | Proven |
| -- | --------------------------------------------------------------------------------------------------------- | ------ |
| C1 | Failed carrier calls returned the full HTTP error, including the EasyPost API key, to the client and the log | Yes |
| C2 | One empty, anonymous request to `/webhook/easypost` stopped the whole server                               | Yes    |
| C3 | `reset-password?token[$ne]=x` reset another user's password without a token                                | Yes    |
| C4 | Sign-up accepted `role: "ADMIN"`                                                                           | Yes    |
| C5 | `GET /user/list` gave any customer every user's data, including password reset tokens                      | Yes    |
| C6 | `GET /order/pickup` gave anyone customers' names, addresses and phone numbers without a login              | Yes    |
| C7 | Anyone could change shipment statuses with unsigned webhooks                                               | Yes    |
| C8 | `POST /create-order` let any customer buy postage on the company's account                                 | Read   |
| C9 | The committed code could not start (missing file)                                                          | Yes    |

## High, all fixed

| #  | Finding                                                                                                            |
| -- | ------------------------------------------------------------------------------------------------------------------ |
| H1 | Customers could list all orders, cancel others' orders and delete others' addresses. More routes had no owner check: rates, service selection, weight checks |
| H2 | Any signed-in user could mark any invoice as paid                                                                  |
| H3 | Tokens stayed valid after a password change; refresh ignored deactivated and deleted accounts                      |
| H4 | When address verification failed, the tracking update stored an invented address; it also turned TLS checks off    |
| H5 | 50 to 100 MB request bodies were parsed before the login check                                                     |
| H6 | 15 known vulnerabilities in dependencies                                                                           |
| H7 | Reset tokens were stored in plain text; the reset link was malformed                                               |
| H8 | Uploaded images were stored without checking what they were                                                        |

## Medium and low, all fixed

- No security headers and no rate limits. CORS listed storage and carrier hosts that never call the API.
- Forgotten password, resend code and verify code revealed whether an account exists.
- User input was used unescaped in regular expressions and database queries.
- Label merging was open to abuse by size and count; hosts were already limited.
- Personal data and request bodies were written to the log.
- Errors in uploads and missing settings left requests hanging.
- Order numbers had 5 random digits, so collisions became likely after a few hundred orders. Now 7 digits, checked.
- Serverless permissions allowed calling every API in the account.
- `package-lock.json` was ignored by git, so every deployment could install different versions.
- Every push to `main` deployed to the EC2 server without any check. As you asked, all GitHub workflows are removed, so a
  push no longer deploys or runs anything. Run `npm run check` before merging.

## Bugs in business rules, fixed

| #  | Before                                                                  | Now                                                 |
| -- | ----------------------------------------------------------------------- | --------------------------------------------------- |
| B1 | Orders created on the last day of a month were never billed             | Billed with that month                              |
| B2 | Adding orders to a paid bill left it marked as paid                     | The status follows the open amount                  |
| B3 | A corrected price left the bill's service lines and freight unchanged   | The order is taken off completely, then billed anew |
| B4 | A payment sent as text was joined to the total instead of added         | Amounts are numbers                                 |
| B5 | Two payments at the same moment could overwrite each other              | Both are booked                                     |
| B6 | Orders whose customer order was missing were marked as invoiced         | They stay open                                      |
| B7 | Webhook events were not saved; two statuses were invalid and failed     | Saved; "pre-transit" keeps the status, "out for delivery" is in transit |
| B8 | Changing one package dimension erased the others                        | Only the given ones change                          |
| B9 | Updating only the address of a tracking record erased the tracking number | It is kept                                        |
| B10 | A carrier quote could create an empty fulfilment order                 | It cannot                                           |
| B11 | Approving a user with JSON `true` declined them                        | Approved                                            |
| B12 | Deleting an order never worked, as its id format was refused           | Works                                               |
| B13 | The invoice list always failed with status 500                         | Works                                               |
| B14 | The spreadsheet import ignored the uploaded file                       | Uses it; without one, reads `data/orders.xlsx` as before |
| B15 | A retried transaction could return imported or mapped orders twice     | Once                                                |
| B16 | A failure after buying a label lost track of the purchase              | The error names the carrier's order and says not to buy again |
| B17 | An order with two labels was billed twice                             | Billed once, whenever the second label is bought    |

## Changes that clients can notice

- Failed validation always has `message: "Validation failed"` and the details in `errors`. Sign-up used to send the list
  in `message`; some routes sent the specific text there.
- Failures of external services are status 502 (was 500), without details.
- New passwords need 8 to 72 characters. Existing passwords keep working.
- A password change or reset signs the user out everywhere.
- The reset link is `/reset-password?token=…&email=…` (was `?token=…?email=…`). The API accepts both forms.
- `/user/list`, `/manage-roles`, `/create-order` and `/mark-paid-invoice` are for administrators; `/order/pickup` is for
  administrators, order managers and delivery staff. You confirmed these roles.
- Pages have at most 1,000 entries. Ordinary requests have a 2 MB limit, the two bulk imports 50 MB.
- `POST /post` (a leftover example) and the ngrok development tunnel were removed.

## Left as it was: your decision

1. **A second label** can still be bought for the same order, as you decided. The customer is billed once (B17).
   Bills made by the old code may contain an order twice and are not corrected automatically.
2. The administrators' "estimated" list also shows orders that have not been estimated.
3. Correcting an address gives it a new id at the carrier, so older orders no longer show it.
4. Tracking webhooks update the fulfilment order, not the status the customer sees.
5. Marking an invoice as paid and generating bills are GET requests. POST would be correct, but the web app must change too.
6. `BREAVO_API_KEY` keeps its misspelled name so that existing servers keep working.

## Structure

Before: large controllers that mixed HTTP, rules and queries, with the same code in several files. After: thin
controllers, services for standard features, and all product rules in `src/domain`. See `docs/ARCHITECTURE.md`.

## Review copy

`npm run review-copy` creates `../happyshipps-backend-client-review`. It copies only listed files, replaces every
function in `src/domain` with a typed stub, leaves out `internal/`, `tests/domain` and `docs/private`, scans for forbidden
text, then installs, lints, type checks, tests and builds the copy. It has a new git history with one commit.

Still visible in the copy by design: database fields, status names, endpoint names, input rules, response messages and
the names and types of withheld functions. They show what the product does, not how. Look through it before sending.
