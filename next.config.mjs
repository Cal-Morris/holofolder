import { withWorkflow } from 'workflow/next';
import { createMDX } from 'fumadocs-mdx/next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/app',
  // e2e builds (scripts/e2e-server.ts) go to their own folder so they never replace a real build.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async redirects() {
    return [
      {
        source: '/:path((?!app(?:/|$)|sw\\.js$|api/ebay/account-deletion$).*)',
        has: [{ type: 'host', value: 'binder.cal.gg' }],
        destination: 'https://binder.cal.gg/app/:path',
        basePath: false,
        permanent: false,
      },
    ];
  },
  async rewrites() {
    // Binder addresses (lib/binders/url.ts) render the app at `/`. afterFiles: real routes win, except optional
    // catch-all indexes (`/docs`, `/help`), which run after afterFiles and so are excluded by name.
    const slug = ':binderSlug((?!(?:api|docs|help)$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)';
    const afterFiles = [`/${slug}`, `/${slug}/:view(binder|list|slabs)`, `/${slug}/binder/:page(\\d{1,4})`].map(
      (source) => ({ source, destination: '/?binderSlug=:binderSlug' }),
    );
    return {
      afterFiles,
      beforeFiles: ['/sw.js', '/api/ebay/account-deletion'].map((source) => ({
        source,
        has: [{ type: 'host', value: 'binder.cal.gg' }],
        destination: `https://app.holofolder.com/app${source}`,
        basePath: false,
      })),
    };
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Service-Worker-Allowed', value: '/' },
          { key: 'Cache-Control', value: 'no-cache' },
        ],
      },
      {
        // Crawlers read the spec's path keys (`/listings/{id}`) as links and report them as 404s.
        source: '/openapi.json',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
  allowedDevOrigins: ['localhost', '10.4.1.154'],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Framer proxies first-party forms to app.holofolder.com.
    serverActions: { allowedOrigins: ['holofolder.com'] },
    // Key "use cache" entries by a hash of the code that produces them instead of the deployment id, so the shared
    // mirror and public binder caches survive deploys that don't change that code. Tags still revalidate as before.
    durableUseCacheEntries: true,
  },
  typescript: {
    // Typecheck CI checks the full repo with oxlint (tsrs) before building; keep local builds checked too, except e2e
    // builds, which only need to run.
    ignoreBuildErrors: process.env.VERCEL === '1' || Boolean(process.env.CI) || process.env.HOLOFOLDER_E2E === '1',
  },
  turbopack: {
    root: projectRoot,
  },
  images: {
    // Card scans top out at 600px; smaller candidates match the image proxy's widths.
    deviceSizes: [600],
    imageSizes: [96, 160, 240, 320, 480],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'assets.holofolder.com',
      },
    ],
  },
  // The server picture matcher (lib/server/card-identify.ts) passes onnxruntime-web the WASM it fetched from R2, so
  // the 15 MB copy Turbopack emits for the bundled import is never read on the server.
  outputFileTracingExcludes: { '/*': ['.next/server/assets/ort-wasm-*.wasm'] },
  outputFileTracingIncludes: {
    '/*': [
      './node_modules/@workflow/world-postgres/**/*',
      './node_modules/@vercel/queue/**/*',
      './node_modules/cbor-x/**/*',
      './node_modules/drizzle-orm/**/*',
      './node_modules/graphile-worker/**/*',
    ],
    '/u/[username]/[binderSlug]/preview.jpg': ['./assets/fonts/*.ttf'],
  },
};

export default withWorkflow(await createMDX()(nextConfig));
