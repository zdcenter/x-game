function notFoundHtmlResponse() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found - Puzzle PK</title></head>' +
    '<body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">' +
    '<div style="text-align:center"><h1 style="font-size:3rem;margin:0">404</h1>' +
    '<p>The page you are looking for does not exist.</p>' +
    '<a href="/en" style="color:#38bdf8">← Back to Puzzle PK</a></div></body></html>',
    {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    }
  );
}

function isClientOnlyRoute(pathname) {
  const langMatch = pathname.match(/^\/(en|zh|es|ja|ko|pt|fr|de)(\/|$)/);
  const langPrefix = langMatch ? langMatch[0] : '/';
  const rel = pathname.slice(langPrefix.length).replace(/\/+$/, '');
  return (
    rel === '' ||
    rel === 'login' || rel === 'register' || rel === 'profile' ||
    rel === 'pk-arena' ||
    rel === 'admin' || rel.startsWith('admin/')
  );
}

export async function onRequest(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const pathname = url.pathname;
    const hasCloudflareAssets = !!(env && env.ASSETS && typeof env.ASSETS.fetch === 'function');

    // Static files (JS, CSS, images, etc.) — serve directly
    const lastSegment = pathname.split('/').pop();
    if (lastSegment && lastSegment.includes('.')) {
      if (!hasCloudflareAssets) {
        if (typeof context.next === 'function') {
          return context.next();
        }
        return new Response('Not Found', { status: 404 });
      }
      const response = await env.ASSETS.fetch(request);

      // Cloudflare Pages SPA fallback returns 200 text/html for missing assets.
      // Intercept this to prevent MIME type errors and force the client to reload and fetch the latest build.
      const isHtmlFallback = response.status === 200 && response.headers.get('content-type')?.includes('text/html');

      if (response.status === 404 || isHtmlFallback) {
        if (pathname.endsWith('.js')) {
          return new Response("window.location.reload(true);", {
            headers: {
              "Content-Type": "application/javascript",
              "Cache-Control": "no-cache, no-store, must-revalidate"
            }
          });
        }
        return new Response('Not Found', { status: 404 });
      }

      if (pathname === '/version.json' || pathname === '/sw.js') {
        const headers = new Headers(response.headers);
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        return new Response(response.body, { status: response.status, headers });
      }

      return response;
    }

    // Root: detect browser language via Accept-Language header (server-side, bot-friendly)
    if (pathname === '/') {
      if (!hasCloudflareAssets) {
        if (typeof context.next === 'function') {
          return context.next();
        }
      }
      const acceptLang = request.headers.get('Accept-Language') ?? '';
      const isZh = acceptLang.toLowerCase().startsWith('zh');
      const code = isZh ? 302 : 301;
      const lang = isZh ? 'zh' : 'en';
      return Response.redirect(new URL(`/${lang}`, request.url).toString(), code);
    }

    // Legacy /lobby paths — 301 permanently redirect to clean language roots (/en, /zh)
    if (pathname === '/en/lobby' || pathname === '/en/lobby/') {
      return Response.redirect(new URL('/en', request.url).toString(), 301);
    }
    if (pathname === '/zh/lobby' || pathname === '/zh/lobby/') {
      return Response.redirect(new URL('/zh', request.url).toString(), 301);
    }

    // Legacy /pages/* links (old footer links) — consolidate on /legal/*
    if (pathname.includes('/pages/')) {
      return Response.redirect(new URL(pathname.replace('/pages/', '/legal/'), request.url).toString(), 301);
    }

    // Consolidated language strategy: permanently 301 redirect legacy non-core languages
    // (ja, ko, de, fr, es, pt) to English (/en) equivalent paths
    const nonCoreLangMatch = pathname.match(/^\/(es|ja|ko|pt|fr|de)(\/.*)?$/);
    if (nonCoreLangMatch) {
      const subPath = (nonCoreLangMatch[2] || '').replace(/\/lobby\/?$/, '').replace(/\/+$/, '');
      return Response.redirect(new URL(`/en${subPath}`, request.url).toString(), 301);
    }

    // Bare content paths without lang prefix (/games/*, /blog*, /docs*, /legal/*, /leaderboard, /daily) -> 301 to /en/...
    if (/^\/(games|blog|docs|legal|leaderboard|daily|pk-arena)(\/|$)/.test(pathname)) {
      return Response.redirect(new URL(`/en${pathname.replace(/\/+$/, '')}`, request.url).toString(), 301);
    }

    // EdgeOne Pages path: static prerendered pages are already served before reaching this function.
    // Non-prerendered requests reach here: serve /index.csr.html for client-only SPA routes, 404 otherwise.
    if (!hasCloudflareAssets) {
      if (isClientOnlyRoute(pathname)) {
        const spaShell = await fetch(new URL('/index.csr.html', request.url));
        if (spaShell.ok) {
          return new Response(spaShell.body, {
            status: 200,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-cache, must-revalidate',
            },
          });
        }
      }
      return notFoundHtmlResponse();
    }

    // Serve prerendered page via explicit index.html path.
    // Avoids 301 trailing-slash redirects that env.ASSETS.fetch emits for bare directory paths,
    // which would cause a redirect loop (/zh/lobby → 301 → /zh/lobby/ → 301 → ...).
    const cleanPath = pathname.replace(/\/+$/, '');

    // IMPORTANT: Cloudflare Pages ASSETS.fetch NEVER returns 404 for a missing
    // path — it answers 200 with the SPA fallback shell (/index.html) instead.
    // So missing pages are detected by comparing the response against the root
    // shell: the shell is a fixed small file (the zh lobby shell), while every
    // real prerendered page has a different, much larger body. Compare
    // Content-Length first (zero overhead for real pages), then confirm by body
    // when lengths match.
    let response = await env.ASSETS.fetch(new Request(new URL(cleanPath + '/index.html', request.url)));
    const isHtml = (response.headers.get('content-type') || '').includes('text/html');

    // Core language homepages (/en and /zh) are prerendered and never fallbacks.
    if (cleanPath === '/en' || cleanPath === '/zh') {
      return response;
    }

    if (isHtml) {
      const shellResp = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)));
      const shellLen = shellResp.headers.get('content-length');
      const pageLen = response.headers.get('content-length');
      let isFallback = false;
      let shellBody = '';

      if (pageLen && shellLen && pageLen !== shellLen) {
        // Lengths differ → real prerendered page, response stream untouched.
        isFallback = false;
      } else {
        // Same length (or missing length headers) → confirm by comparing bodies.
        const b = await response.text();
        shellBody = await shellResp.text();
        isFallback = b === shellBody;
        if (!isFallback) {
          response = new Response(b, { status: response.status, headers: response.headers });
        }
      }

      if (isFallback) {
        // Missing page → soft-404 prevention: only client-side-only Angular
        // routes (auth / profile / arena / admin) legitimately need the app
        // shell. Everything else is a genuine 404 — returning 200 with the
        // lobby shell would create soft-404s that hurt Google crawl quality.
        const langMatch = pathname.match(/^\/(en|zh|es|ja|ko|pt|fr|de)(\/|$)/);
        const langPrefix = langMatch ? langMatch[0] : '/';
        const rel = pathname.slice(langPrefix.length).replace(/\/+$/, '');
        const isClientRoute =
          rel === '' ||
          rel === 'login' || rel === 'register' || rel === 'profile' ||
          rel === 'pk-arena' ||
          rel === 'admin' || rel.startsWith('admin/');
        if (!isClientRoute) {
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 Not Found - Puzzle PK</title></head>' +
            '<body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">' +
            '<div style="text-align:center"><h1 style="font-size:3rem;margin:0">404</h1>' +
            '<p>The page you are looking for does not exist.</p>' +
            '<a href="/en" style="color:#38bdf8">← Back to Puzzle PK</a></div></body></html>',
            {
              status: 404,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'public, max-age=300',
              },
            }
          );
        }
        // SPA fallback: Angular app shell handles client-side routing (login,
        // profile, pk-arena, admin). Rebuild from the already-read body
        // `shellBody` — shellResp's stream is consumed, so reusing it would throw.
        response = new Response(shellBody, { status: shellResp.status, headers: shellResp.headers });
      }
    }

    // Fix Link header: Cloudflare converts <link rel="modulepreload" href="chunk-X.js"> to HTTP
    // Link headers using the relative href as-is. Browsers resolve these relative to the request
    // URL (e.g. /zh/lobby/chunk-X.js) instead of <base href="/">, causing MIME type errors.
    // Solution: rewrite relative paths to absolute (prepend /).
    const linkHeader = response.headers.get('Link');
    if (!linkHeader) return response;

    const fixedLink = linkHeader.replace(/<([^/h][^>]*)>/g, '</$1>');
    const headers = new Headers(response.headers);
    headers.set('Link', fixedLink);
    
    // Cloudflare Pages requires body to be null if status is 304, but response.body might be a stream that we shouldn't pass
    const body = [204, 205, 304].includes(response.status) ? null : response.body;
    return new Response(body, { status: response.status, headers });
  } catch (err) {
    return new Response(err.stack || err.message, { status: 500 });
  }
}
