# Architecture

## Layers

A request passes through the layers from top to bottom. A layer may use the ones below it, never the ones above.

```
routes        URL, access rules, validation rules, controller
controllers   read the request, call one function, send the response
services      standard features: accounts, addresses, catalogue, labels, reports
domain        rules specific to this product: shipping, orders, billing
integrations  one module per external service
models        MongoDB schemas and their types
utils, config, constants, types
```

| Folder              | Responsibility                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `src/app.ts`        | Builds the Express app without connecting to anything                                      |
| `src/routes`        | The complete list of endpoints. Shows for each who may call it and how input is checked    |
| `src/middleware`    | Authentication, validation, uploads, webhook checks, rate limits, error responses          |
| `src/validations`   | Validation rules, one file per resource                                                    |
| `src/controllers`   | The only code that reads requests and writes responses                                     |
| `src/services`      | Use cases without product-specific rules                                                   |
| `src/domain/<area>` | Product rules. `*.types.ts` holds the public types; `internal/` is private to the domain   |
| `src/integrations`  | HTTP calls to carriers, storage, mail and one-time passwords                               |
| `src/models`        | Schemas, indexes and document types                                                        |
| `src/jobs`          | Scheduled work                                                                             |
| `tests`             | `unit` for functions, `integration` for HTTP behaviour and security                        |

ESLint enforces the direction of imports (`eslint.config.mjs`).

## Conventions

- **Responses** have the form `{ success, message, data }`. Failed validation adds `errors`.
- **Errors**: code throws `AppError` (or a helper such as `notFound`). One error handler turns every error into a
  response. Unexpected errors become a plain 500, failures of external services a 502; details go to the log only.
- **Transactions**: writes to several collections use `runInTransaction`. External calls happen before the transaction.
- **Dates** are stored and compared in UTC.

## Security model

- **Sessions**: access tokens last one day, refresh tokens seven, each kind signed with its own secret. Every request
  reloads the user, so a changed role, a deactivated account or a new password takes effect at once.
- **Access**: routes declare roles; services and domain functions check ownership. Customers reach only their own data.
- **Input**: every route validates its input. Query strings are parsed as plain text, and bodies that contain MongoDB
  operators are refused.
- **Webhooks**: refused without a valid signature (EasyPost) or token (Shippo).
- **Files**: uploads are checked by content and size. Labels are fetched from a fixed list of hosts, without redirects.
- **Logs**: credentials and contact details are removed before anything is written.
