import { z } from 'astro/zod';

// `astro check` does not type-check MDX, so diagrams validate their props when the page builds.
export function parseProps<S extends z.ZodType>(schema: S, props: unknown, component: string, url: URL): z.output<S> {
  const result = schema.safeParse(props);
  if (!result.success) {
    throw new Error(`<${component}> on ${url.pathname}:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
