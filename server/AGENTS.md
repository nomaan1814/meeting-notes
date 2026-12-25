# Backend rules

These rules apply to everything in `server/`. Humans and AI agents follow them the same way.
If a rule is wrong, change it through `decision.md`. Don't ignore it.

## What this backend does

Receives audio from the Electron desktop app, turns it into text through Groq, and (later)
makes notes and answers questions about meetings (that model provider is not chosen yet). See `docs/architecture.md`.

## Stack

- Node.js (current LTS), npm
- NestJS with TypeScript in strict mode
- Validation: `class-validator` and `class-transformer`
- Config: `@nestjs/config` with a validated schema
- Tests: Jest (the NestJS default)
- Why each choice was made: `decision.md`

## Workflow: spec first

No feature code is written before its spec exists and is approved.

1. **Spec.** Copy `docs/specs/_template.md` to `docs/specs/<feature>.md` and fill it in. Set its status to `Approved` only when the owner agrees.
2. **Tests.** Write tests from the spec's acceptance criteria. Each criterion gets at least one test, and the test names quote the criterion number (e.g. `AC-3`).
3. **Code.** Write the smallest code that makes the tests pass. Build only what the spec says.
4. **Docs.** Set the spec to `Implemented`. Update `docs/architecture.md` if the shape of the system changed.
5. **Decisions.** Any choice that is hard to undo, or that someone might question later, gets an entry in `decision.md`.

If the code and the spec disagree, the spec is wrong or the code is wrong. Fix one of them in the same change. Never leave them different.

## Feature-based structure

Code is grouped by feature, not by type (no top-level `controllers/` or `services/` folders).

```
server/
  AGENTS.md
  decision.md
  docs/
  src/
    main.ts
    app.module.ts
    config/                  Environment config and its validation
    common/                  Shared code, used by two or more features
      filters/  guards/  pipes/  interceptors/
    features/
      <feature>/
        <feature>.module.ts
        <feature>.controller.ts      HTTP routes (if any)
        <feature>.gateway.ts         WebSocket (if any)
        <feature>.service.ts         Business logic
        dto/                         Request and response shapes
        <feature>.service.spec.ts    Unit tests sit next to the code
        index.ts                     The only file other features may import
  test/                      End-to-end tests
```

Rules:

- A feature folder owns everything it needs. Another feature may import only from its `index.ts`, and only what its module exports.
- No circular imports between features. If two features need each other, the shared part becomes a third feature or goes in `common/`.
- Code goes in `common/` only when two features already use it. Don't build "shared" code in advance.
- Features are named after what the user gets (`transcription`, `notes`, `questions`), not after technical layers.
- One responsibility per file. Split a file that passes about 300 lines.

## Code rules

**TypeScript**
- No `any`. Use `unknown` and narrow it.
- Public methods have explicit return types.
- Prefer `readonly` and `const`. Don't mutate arguments.
- Use named exports only. No default exports.
- Don't disable lint or type checks to get past an error. Fix the cause.

**NestJS**
- Controllers and gateways only translate: read the request, call a service, return the result. No business logic in them.
- Services hold the logic. Inject every dependency through the constructor.
- Every request body, query and message is a DTO with `class-validator` decorators. Unknown fields are rejected (`whitelist` and `forbidNonWhitelisted`).
- Read environment variables only in `config/`. Everywhere else, inject `ConfigService`. The app refuses to start if a required variable is missing.
- Call outside services (such as Groq) through a small client class inside the feature, so tests can replace it.

**Errors**
- Throw Nest exceptions (`BadRequestException`, `BadGatewayException`, …) with a short message a user could act on.
- Never return raw errors from other services to the client. Log the details, return a safe message.
- No empty `catch` blocks.

**Logging**
- Use the Nest `Logger`, never `console.log`.
- Never log API keys, audio, transcripts or meeting notes. Log ids, sizes and durations instead.

**Security**
- Secrets live in environment variables only. `.env` is never committed. `.env.example` lists every variable with a fake value.
- API keys for outside services never leave the backend.
- Enforce size and duration limits on uploaded audio. Reject early.

**Naming and style**
- Files: `kebab-case`. Classes: `PascalCase`. Variables and functions: `camelCase`. Constants: `UPPER_SNAKE_CASE`.
- Comments explain why, not what. Keep them short.
- Formatting is done by the formatter, not by hand.

## Tests

- Unit tests sit next to the file: `thing.service.spec.ts`.
- End-to-end tests go in `test/`.
- Never call a real outside service (such as Groq) in automated tests. Use a fake client.
- A bug fix starts with a test that fails because of the bug.

## Docs

- `docs/specs/<feature>.md`: one spec per feature, from the template.
- `docs/architecture.md`: how the pieces fit together. Keep it current.
- `decision.md`: the log of decisions. Add to it. Don't rewrite old entries; replace one by adding a new entry that supersedes it.

## Definition of done

A change is done only when all of these are true:

- [ ] The spec exists, is approved, and matches the code
- [ ] Every acceptance criterion has a passing test
- [ ] Build, type check, lint and all tests pass
- [ ] No `any`, no `console.log`, no secrets in the code
- [ ] New environment variables are in `.env.example` and the config schema
- [ ] `docs/` and `decision.md` are updated where needed

## Never

- Write feature code without an approved spec
- Commit `.env` or any key
- Import another feature's internal files
- Log audio or transcripts
- Add a dependency without a line in `decision.md` saying why
- **Read, print, copy or search the contents of any `.env` file** (`.env`, `.env.local`, ...). It holds secrets. Only `.env.example` may be read. To change a setting, tell the user which line to add, or append a new line without reading the file. Checking that a variable exists must not show its value.
