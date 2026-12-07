import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One Markdown file in src/content/posts = one card in the album + one post page.
const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    /** Muted line shown above the title in the album caption. Falls back to site.defaultLead. */
    lead: z.string().optional(),
    date: z.coerce.date(),
    /** Album order (ascending). Ties are broken by newest date first. */
    order: z.number().default(0),
    /** Two colours for the generated cover when no image is given. */
    tone: z.tuple([z.string(), z.string()]).default(['#d9dde2', '#9aa3ad']),
    /** Optional cover image path under /public, e.g. "/covers/architecture.jpg". */
    cover: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
