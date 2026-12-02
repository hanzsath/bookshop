# Architecture

The frontend is a React 18 single-page application written in TypeScript. Vite builds it; Tailwind CSS 3 provides utility styling, while global tokens and page/component styles remain in separate CSS files. Routes are declared in `frontend/src/App.tsx`; page modules are lazy-loaded behind authentication, role, permission and Viewer route boundaries.

The backend is an Express/TypeScript API. `backend/src/app.ts` applies Helmet, credentialed CORS, no-store API responses, request limits, JSON parsing, cookies, CSRF origin protection, authentication/maintenance/Viewer boundaries and module routers. Prisma Client accesses PostgreSQL. Validation uses Zod and shared middleware/rule modules. Error handling is centralized.

Authentication uses login/session routes and an HttpOnly cookie; authorization is enforced server-side with role/permission and company context. The frontend hides or guards controls for usability but is not a security boundary. Reports/exports and automation have separate data projections and authorization paths. Inspect the specific module before relying on behavior.

The local Compose topology is in `deployment/`. It is not a complete bootstrap or a certified production deployment recipe.
