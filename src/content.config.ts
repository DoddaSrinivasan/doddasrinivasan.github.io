import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ base: './src/content', pattern: '*/*.mdx' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      date: z.coerce.date(),
      draft: z.boolean().default(false),
      kind: z.enum(['War story', 'How-to', 'Decision', 'Journey']),
      description: z.string(),
      versions: z.string().default(''),
      images: z.array(image()).default([]),
      tags: z.array(z.string()).default([]),
      keywords: z.array(z.string()).default([]),
    }),
});

const series = defineCollection({
  loader: file('src/data/series.json'),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    weight: z.number(),
    comingSoon: z.boolean().default(false),
  }),
});

export const collections = { posts, series };
