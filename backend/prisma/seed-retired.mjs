console.error(
  'The legacy Prisma seed is retired. No database connection was opened. Fresh installation is not yet supported; no replacement initialization command is available.',
);
process.exitCode = 1;
