/** Recognize browser and bundler messages produced when a lazy route cannot load. */
export function isRouteChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  return error.name === 'ChunkLoadError'
    || /failed to fetch dynamically imported module/i.test(error.message)
    || /importing a module script failed/i.test(error.message)
    || /unable to preload css/i.test(error.message)
    || /error loading dynamically imported module/i.test(error.message);
}
