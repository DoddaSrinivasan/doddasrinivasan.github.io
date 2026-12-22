import rss from '@astrojs/rss';
import { getContainerRenderer } from '@astrojs/mdx/container-renderer';
import type { APIContext } from 'astro';
import { render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { getPosts, postUrl } from '../lib/posts';
import { site } from '../lib/site';
import { summaryHtml } from '../lib/summary';

const rfc822 = (date: Date) => date.toUTCString().replace('GMT', '+0000');

export async function GET(context: APIContext) {
  const origin = context.site!;
  const posts = await getPosts();
  const container = await AstroContainer.create({ renderers: await loadRenderers([getContainerRenderer()]) });

  const items = await Promise.all(
    posts.map(async (post) => {
      const { Content } = await render(post);
      const link = new URL(postUrl(post), origin);
      const html = await container.renderToString(Content, { request: new Request(link) });
      // Feed readers resolve links against the feed, not the post, so make them absolute.
      const description = summaryHtml(html).replace(/(href|src)="\//g, `$1="${origin.origin}/`);
      return { title: post.data.title, link: link.href, pubDate: post.data.date, description };
    }),
  );

  const lastBuild = posts[0]?.data.date;
  return rss({
    title: site.title,
    description: `Recent content on ${site.title}`,
    site: origin,
    xmlns: { atom: 'http://www.w3.org/2005/Atom' },
    customData: [
      '<generator>Astro</generator>',
      '<language>en-us</language>',
      lastBuild ? `<lastBuildDate>${rfc822(lastBuild)}</lastBuildDate>` : '',
      `<atom:link href="${new URL('index.xml', origin).href}" rel="self" type="application/rss+xml"/>`,
    ].join(''),
    items,
  });
}
