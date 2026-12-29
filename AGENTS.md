# Rules for AI assistants and contributors

These rules are mandatory. If a request conflicts with one, stop and ask; do not work around it.

## Before you change anything

1. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the files you will touch.
2. Look for an existing function before writing a new one.
3. If behaviour is not covered by a test, first add a test that records what it does today.

## Before you say you are done

`npm run check` passes. Report failures and skipped steps as they are. Never:

- disable or weaken a lint rule, compiler option or test
- use `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `any`, `as unknown as` or `!` to silence an error
- change a test so that it accepts a bug

## Structure

- Routes: one line per endpoint with its access rule, `validate(...)` and a controller. No logic.
- Controllers: read input, call one service or domain function, respond with `sendSuccess`. No database, no
  calculations, no `try`/`catch`; wrap them in `asyncHandler`.
- Services: standard features. No `req` or `res`.
- Domain (`src/domain`): every price, weight, billing, status or import rule belongs here and nowhere else.
  - Exported functions have explicit parameter and return types. Types go in `<area>.types.ts`.
  - Helpers that only the domain uses go in `internal/`. Nothing outside `src/domain` imports from there.
  - Comments in `*.types.ts` describe the data, never the rule.
- Integrations: one module per external service, with a timeout on every call.
- Limits: 300 lines per file, 80 per function, 5 parameters, complexity 15. Split by responsibility, not by length.
- Do not add layers, base classes, wrappers or options without a present need.

## Security

- Every new route has `authenticate` and, for staff, `requireRole` or `requireAdmin`. A public route needs a stated
  reason, a rate limit and an entry in `PUBLIC_ROUTES` in `tests/integration/accessControl.test.ts`.
- Anything read or changed by id checks its owner in the query or with `assertCanAccessOrder`. Take the user from the
  session, never from the request body.
- Every route validates its input with `validate(...)`. Check that text is text (`isString`) before using it in a query.
- Never pass a request body straight to the database. Name the fields you accept.
- Escape text used in a regular expression with `containsRegExp`.
- Never return password hashes, tokens, `tokenVersion`, stack traces or errors of external services.
- Never fetch an address supplied by a user, except through a fixed list of hosts.
- Never turn off TLS checks. Never invent data when an external service fails; report the failure.
- Secrets come from the environment through `src/config/env.ts`. Never write one in code, tests, logs or documentation.
  If you find one, name its location and type, not its value, and ask for it to be replaced.

## Data

- Writes to several collections use `runInTransaction`. Its callback may run twice: no external calls, no responses, and
  no changes to variables outside it.
- Validate money and weights as numbers. Do not add strings.
- Compare months and days in UTC with the helpers in `src/utils/dates.ts`.
- Filter lists of ids and pages in the database. Every list has a page size limit.
- Never run scripts, migrations or tests against a production database.

## Code

- No dead code, commented-out code, debug output or `TODO` without an issue. Use `logger`, never `console`.
- Names say what something is or does. Comments explain why, not what.
- Errors: throw `AppError` helpers with a message the user can act on. Never swallow an error silently.
- Do not add a dependency if the platform or an installed package does the job. Keep `npm audit` free of high and
  critical findings.

## Changes

- One purpose per commit, with a clear message in the style `type: summary`.
- Do not push, deploy, rewrite history or change deployment settings unless asked.
- Do not add GitHub workflows or connect this repository to a server unless asked.
- Changing a response, status code or route breaks clients. Point it out before you do it.
- Update tests, `.env.example` and the documentation in the same change.
<!-- private:start -->

## Confidentiality

- The client must never see this repository, only the review copy made by `npm run review-copy`.
- Product rules, their constants and their explanations appear only in `src/domain`, `tests/domain` and `docs/private`.
  Keep them out of controllers, services, models, other tests, public documentation and commit messages of the copy.
- Never edit the review copy by hand. Change this repository and create the copy again.
- Never remove product rules from this repository to make the copy.
- A new top-level file is left out of the copy until it is added to the list in `scripts/create-review-copy.mjs`.
<!-- private:end -->
