SET lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.binder_slug_reserved(slug text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT slug = ANY (ARRAY['api','app-shell','auth','docs','e2e-harness','home','mcp','oauth','share','studio','u',
    'settings','admin','new','login','logout','account','inventory','dex','offline','help','credits','sets','pokemon',
    'illustrators','search','cards','feedback'])
$$;
