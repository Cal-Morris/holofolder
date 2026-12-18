import test from 'node:test';
import assert from 'node:assert/strict';
import { pickExternalCardImageUrl } from '../lib/catalog-queries';

test('a reviewed printing image takes precedence over its base card artwork', () => {
  assert.equal(
    pickExternalCardImageUrl({
      catalog: { image: 'https://product-images.tcgplayer.com/685563.jpg' },
      tcgdex: { image: 'https://assets.tcgdex.net/en/me/mep/070/high.webp' },
    }),
    'https://product-images.tcgplayer.com/685563.jpg',
  );
});

test('pickExternalCardImageUrl prefers mirrored PokemonTCG art before TCGplayer product art', () => {
  assert.equal(
    pickExternalCardImageUrl({
      pokemon_tcg: {
        imageLarge: 'https://images.pokemontcg.io/smp/SM184_hires.png',
      },
      tcgdex: {
        variantThirdParty: [{ tcgplayer: 659232 }],
      },
    }),
    'https://images.pokemontcg.io/smp/SM184_hires.png',
  );
});

test('pickExternalCardImageUrl falls back to TCGplayer product art from TCGdex third-party metadata', () => {
  assert.equal(
    pickExternalCardImageUrl({
      tcgdex: {
        variantThirdParty: [{ tcgplayer: 659232 }],
      },
    }),
    'https://product-images.tcgplayer.com/659232.jpg',
  );
});

test('explicit-slot catalog mode includes non-dex rows while legacy search stays Pokémon-only', async () => {
  const { toSearchCardResult, cardSearchSelect } = await import('../lib/catalog-queries');
  // Synthetic mirror row, not a real card or provider record.
  const trainer = {
    id: 'synthetic-trainer',
    series_id: 'synthetic',
    set_id: 'synthetic',
    local_id: '1',
    name_en: 'Trainer',
    name_json: { en: 'Trainer' },
    tcg_sets: { id: 'synthetic', name_en: 'Synthetic' },
    tcg_card_dex_ids: [],
  };
  assert.equal(toSearchCardResult(trainer, 'en'), null);
  assert.deepEqual(toSearchCardResult(trainer, 'en', true)?.dexIds, []);
  assert.equal(toSearchCardResult(trainer, 'en', true)?.name, 'Trainer');
  assert.equal(toSearchCardResult(trainer, 'ja', true)?.language, undefined);
  assert.equal(toSearchCardResult({ ...trainer, image_languages_json: ['ja'] }, 'ja', true)?.language, 'ja');
  assert.match(cardSearchSelect(), /tcg_card_dex_ids!inner\(/);
  assert.doesNotMatch(cardSearchSelect(true), /tcg_card_dex_ids!inner\(/);
  assert.match(cardSearchSelect(true), /tcg_card_dex_ids\(/);
  assert.deepEqual(
    toSearchCardResult({ ...trainer, tcg_card_dex_ids: [{ dex_id: 25 }, { dex_id: 143 }] }, 'en', true)?.dexIds,
    [25, 143],
  );
});

test('printing tiles keep the number, name and artwork without detail or Dex joins', async () => {
  const { toPublicSetCard } = await import('../lib/server/public-sets');
  const row = {
    id: 'synthetic-1',
    series_id: 'synthetic',
    set_id: 'synthetic',
    local_id: '1',
    name_json: { en: 'Example' },
    name_en: 'Example',
    image_languages_json: ['en'],
    external_ids_json: { catalog: { localId: '1a', image: 'https://product-images.tcgplayer.com/685563.jpg' } },
  };
  const tile = toPublicSetCard(row);
  const full = toPublicSetCard({ ...row, rarity: 'Rare', illustrator: 'Artist', tcg_card_dex_ids: [{ dex_id: 1 }] });
  assert.ok(tile.image);
  assert.deepEqual([tile.name, tile.number, tile.image], [full.name, full.number, full.image]);
  assert.deepEqual(tile.dexIds, []);
});
