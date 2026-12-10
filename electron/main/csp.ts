/**
 * Content Security Policy for the renderer, injected as a <meta> tag at build time.
 *
 * Production: only bundled files may load. No remote scripts, no eval, no plugins,
 * no frames, no form posts. Inline style attributes are allowed because React and
 * Recharts set element styles directly; inline <script> is not.
 *
 * Development: the Vite dev server needs an inline React refresh preamble and a
 * local WebSocket for hot reload, so only those two are added in dev builds.
 */
export function buildCsp(options: { dev: boolean }): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': options.dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': options.dev ? ["'self'", 'ws://localhost:*', 'ws://127.0.0.1:*'] : ["'self'"],
    'object-src': ["'none'"],
    'frame-src': ["'none'"],
    'worker-src': ["'self'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
