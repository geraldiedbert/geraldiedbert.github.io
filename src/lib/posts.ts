import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'posts'>;

/** Published posts in album order. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort(
    (a, b) => a.data.order - b.data.order || b.data.date.valueOf() - a.data.date.valueOf(),
  );
}

/** Inline CSS custom properties that drive a post's generated cover. */
export function toneStyle(post: Post): string {
  const [c1, c2] = post.data.tone;
  return `--c1:${c1};--c2:${c2}`;
}
