import assert from 'node:assert/strict';
import { test } from 'node:test';
import showcase from '../scripts/showcase-pages.json';
import { stories, storySlides, storyHtml } from '../marketing/social/page-stories.mjs';

const cards = Array.from({ length: 9 }, (_, index) => ({
  name: 'Card ' + (index + 1),
  number: 'GG' + (26 + index) + '/159',
  set: 'Crown Zenith',
  illustrator: 'A & B',
  image: 'https://example.test/' + index,
}));
const forest = stories.find((s) => s.slug === 'forest-puzzle');
assert.ok(forest);
const post = { ...forest, title: 'Forest', cards };

test('each story refers to a single 3 × 3 showcase page with nine different printings', () => {
  assert.equal(new Set(stories.map((s) => s.slug)).size, stories.length);
  for (const story of stories) {
    const pages = showcase.pages.filter((p) => p.slug === story.slug);
    assert.equal(pages.length, 1, story.slug);
    const page = pages[0];
    assert.deepEqual([page.view?.rows, page.view?.cols], [3, 3], story.slug);
    assert.equal(page.cards?.length, 9);
    assert.equal(new Set(page.cards?.map((c) => c?.cardId)).size, 9);
    const slides = storySlides({ ...story, title: page.name, cards }, 'tiktok');
    assert.deepEqual(
      slides.map((slide) => slide.kind),
      ['question', 'detail', 'detail', 'list'],
    );
    for (const slide of slides) assert.ok(slide.alt && !slide.alt.includes('undefined'));
  }
});

test('pockets are one-based and the checklist keeps row order and gallery numbers', () => {
  const [first, second, third, list] = storySlides(post, 'ig');
  assert.equal(first.kind, 'question');
  assert.match(second.alt, /Pocket 2, Card 2 · Crown Zenith GG27/);
  assert.match(third.alt, /Pocket 5, Card 5 · Crown Zenith GG30/);
  assert.doesNotMatch(list.alt, /\/159/);
  assert.deepEqual(
    list.alt.match(/GG\d+/g),
    cards.map((c) => c.number.split('/')[0]),
  );
  const x = storySlides(post, 'x');
  assert.equal(x.length, 1);
  assert.ok(x[0].alt.includes(post.sub));
  assert.ok(x[0].alt.includes('GG34'));
});

test('do not quietly drop cards or point both close-ups at the same pocket', () => {
  assert.throws(() => storySlides({ ...post, cards: cards.slice(1) }, 'ig'), /nine cards/);
  assert.throws(() => storySlides({ ...post, details: [[1], [1]] }, 'ig'), /distinct close-ups/);
  assert.throws(() => storySlides({ ...post, details: [[0], [9]] }, 'ig'), /Unknown pocket/);
});

test('story templates escape catalog names and include credits on a close-up', () => {
  const data = { ...post, cards: cards.map((card) => ({ ...card, name: '<card>' })) };
  const slides = storySlides(data, 'ig');
  const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = storyHtml('ig', data, slides[1], 1, 4, { width: 1080, height: 1440 }, 'mark', escape);
  assert.match(html, /&lt;card&gt;/);
  assert.match(html, /Illustrated by A &amp; B/);
  assert.match(html, /Not affiliated with The Pokémon Company/);
  assert.doesNotMatch(html, /<card>/);
});
