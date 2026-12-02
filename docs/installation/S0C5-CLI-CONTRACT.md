# S0C.5 — Interactive first-superadmin CLI contract

The source provides `NodeFirstAdministratorPrompts` and `runFirstAdministratorSetup` for dependency-injected use. No package script or executable command is registered. This source is not an instruction to create an account on any current installation.

The interaction displays Bookshop Management setup purpose, checks eligibility before collecting details, asks for username, full name and optional email, prompts twice for a password with terminal echo disabled, validates with the existing user-create rules, displays a summary without password fields, and asks for explicit confirmation. Only an exact `y` proceeds; empty input and every other response cancel. The service rechecks the verified installation and account state inside its transaction.

EOF, Ctrl-C, explicit cancellation and non-TTY execution fail safely. Hidden input restores the prior raw-mode setting and does not print typed characters. Plaintext passwords are never written to output or error text and are passed only to the existing Argon2 hashing contract. JavaScript strings cannot be guaranteed to be erased from memory; the implementation limits their use and makes no erasure claim. Passwords are not accepted as CLI arguments or generated automatically.

The adapter contract is dependency-injected and currently has no Prisma implementation. It must use the shared transaction lock `(814637, 1)`, perform the fresh-install and account checks under that lock, enforce the existing username uniqueness constraint, create one active user with the existing superadmin role ID, write the actorless bootstrap audit event, and verify the resulting user before commit. No session, company, membership, user permission override, additional role, setting or business record is created. Any error must roll back the transaction.

The CLI layer returns a sanitized result; it does not include credentials, password hashes, database details, tokens or installation fingerprints. No unauthenticated web setup endpoint or normal-startup initialization exists.
