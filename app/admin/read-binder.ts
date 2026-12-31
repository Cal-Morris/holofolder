'use server';
import { requireAdmin } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildTcgdexAssetImageUrl, pickImageLanguage } from '@/lib/tcgdex-shared';
import { pickCardAssetUrl } from '@/lib/card-image-url';
import { getPokemonSummary } from '@/lib/pokemon-catalog';
import type { Pocket } from './growth';

export async function readBinder(account: string, binder: string, page: number): Promise<Pocket[] | null> {
  if (!Number.isSafeInteger(page) || page < 0 || typeof account !== 'string' || typeof binder !== 'string') return null;
  await requireAdmin();
  const { data, error } = await createAdminClient().rpc('admin_binder_page', { account, binder, page_number: page });
  if (error) return null;
  return data.map(
    (row: {
      identity: { language?: string; pokemonId?: number; cardId?: string } | null;
      image_languages_json: unknown;
      external_ids_json: unknown;
      series_id: string;
      set_id: string;
      local_id: string;
      slot_position: number;
      name_en: string | null;
      owned: boolean;
      status: string;
    }) => {
      const lang = row.identity?.language || 'en';
      const imageLang = pickImageLanguage(row.image_languages_json, lang);
      const src = imageLang
        ? buildTcgdexAssetImageUrl(imageLang, row.series_id, row.set_id, row.local_id, 'high', 'webp')
        : null;
      const pokemon = row.identity?.pokemonId;
      return {
        position: row.slot_position,
        name:
          row.name_en ||
          row.identity?.cardId ||
          (pokemon ? getPokemonSummary(pokemon)?.name || '#' + pokemon : 'Empty'),
        image: row.name_en ? pickCardAssetUrl(row.external_ids_json, imageLang, src, lang) : undefined,
        state: row.owned ? 'Owned' : row.status === 'wishlisted' ? 'Wanted' : row.identity ? 'Target' : 'Empty',
      };
    },
  );
}
