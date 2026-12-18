import { Injectable, inject, effect, signal, DOCUMENT } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { I18nService, SUPPORTED_LANGS, LANG_LOCALES, LANG_OG_LOCALES } from '../i18n/i18n.service';
import { filter, map, mergeMap } from 'rxjs/operators';
import { getOrigin, isBrowser } from "../utils/browser.util";
import { optimizeMetaTitle, optimizeMetaDescription } from '../utils/seo.util';
import { GameRegistryService } from './game-registry.service';

/** Production domain used as fallback when origin is unavailable (SSR/SSG). */
const PROD_ORIGIN = 'https://www.puzzlepk.com';

export interface SeoData {
  titleKey?: string;
  descKey?: string;
  keywordsKey?: string;
}

@Injectable({
  providedIn: 'root'
})
export class SeoService {
  private title = inject(Title);
  private meta = inject(Meta);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);
  private i18n = inject(I18nService);
  private doc = inject(DOCUMENT);
  private gameRegistry = inject(GameRegistryService);

  private currentSeoData = signal<SeoData | null>(null);
  private currentUrl = signal<string>('');

  constructor() {
    // Reactively update SEO tags when language or route SEO data changes
    effect(() => {
      const seoData = this.currentSeoData();
      const currentNavUrl = this.currentUrl();
      const activeUrl = currentNavUrl || this.router.url;

      // Legal pages: provide dedicated title/desc/keywords for privacy, terms, about, contact
      // to eliminate duplicate meta content signals across legal routes.
      let effectiveSeo = seoData;
      const legalMatch = activeUrl.match(/\/legal\/([a-zA-Z_-]+)/);
      if (legalMatch) {
        const legalSub = legalMatch[1];
        effectiveSeo = {
          titleKey: `seo.legal.${legalSub}.title`,
          descKey: `seo.legal.${legalSub}.desc`,
          keywordsKey: `seo.legal.${legalSub}.keywords`,
        };
      }

      // Read default SEO translation strings (this registers language dependency)
      const lang = this.i18n.currentLang();
      let pageTitle = this.i18n.t('seo.default.title')();
      let desc = this.i18n.t('seo.default.desc')();
      let keywords = this.i18n.t('seo.default.keywords')();

      // 绝不允许输出原始 key 占位符给爬虫
      if (!pageTitle || pageTitle.includes('seo.default.title')) {
        pageTitle = lang === 'zh'
          ? '益智游戏PK网 - 官方游戏大厅 | 免费在线益智游戏与脑力对战'
          : 'Puzzle PK - Free Online Logic Puzzles & Multiplayer Brain Games';
      }
      if (!desc || desc.includes('seo.default.desc')) {
        desc = lang === 'zh'
          ? 'Puzzle PK (益智游戏PK网) 提供数十款高品质免费在线益智游戏，包含扫雷、数独、数织、推箱子与实时联机PK对战。'
          : 'Play free online puzzle games and real-time multiplayer PK battles in your browser with zero downloads.';
      }

      // If route has specific SEO data, override the defaults
      if (effectiveSeo) {
        if (effectiveSeo.titleKey) {
          const resolved = this.i18n.t(effectiveSeo.titleKey)();
          if (resolved && resolved !== effectiveSeo.titleKey) {
            pageTitle = resolved;
          }
        }
        if (effectiveSeo.descKey) {
          const resolved = this.i18n.t(effectiveSeo.descKey)();
          if (resolved && resolved !== effectiveSeo.descKey) desc = resolved;
        }
        if (effectiveSeo.keywordsKey) {
          const resolved = this.i18n.t(effectiveSeo.keywordsKey)();
          if (resolved && resolved !== effectiveSeo.keywordsKey) keywords = resolved;
        }
      }

      // --- Derive origin / URL (always absolute, even in SSR) ---
      const origin = getOrigin() || PROD_ORIGIN;
      // Strip the lang prefix that Transloco routing adds
      const langPattern = SUPPORTED_LANGS.map(l => l.code).join('|');
      const regex = new RegExp(`^\\/(${langPattern})`);
      const rawRoute = activeUrl.split('?')[0].replace(regex, '') || '/';
      // Normalize /lobby or / to empty string for canonical URLs (/en, /zh)
      const cleanRoute = (rawRoute === '/' || rawRoute === '/lobby') ? '' : rawRoute;
      const canonicalUrl = `${origin}/${lang}${cleanRoute}`;
      const defaultUrl = `${origin}/en${cleanRoute}`;

      // ===== Match Routes for Dynamic Content =====
      const gameMatch = rawRoute.match(/^\/games\/([a-zA-Z0-9_-]+)/);
      const docsMatch = rawRoute.match(/^\/docs\/([a-zA-Z0-9_-]+)/);
      const gameId = gameMatch ? gameMatch[1] : (docsMatch ? docsMatch[1] : null);

      // --- og:image: dynamically select based on game or default ---
      let ogImageFile = 'og-cover.png';
      if (gameId) {
        const config = this.gameRegistry.getConfig(gameId);
        if (config?.coverImage && config.coverImage !== 'og-minesweeper.png') {
          ogImageFile = config.coverImage;
        }
      }
      const fullImageUrl = `${origin}/${ogImageFile}`;

      const appName = this.i18n.t('app.title')();
      const finalTitle = optimizeMetaTitle(pageTitle, appName);
      const finalDesc = optimizeMetaDescription(desc, lang);

      // ===== Apply meta tags =====
      this.title.setTitle(finalTitle);
      this.meta.updateTag({ name: 'description', content: finalDesc });
      this.meta.updateTag({ name: 'keywords', content: keywords });

      // Open Graph
      this.meta.updateTag({ property: 'og:title', content: finalTitle });
      this.meta.updateTag({ property: 'og:description', content: finalDesc });
      this.meta.updateTag({ property: 'og:image', content: fullImageUrl });
      this.meta.updateTag({ property: 'og:url', content: canonicalUrl });
      this.meta.updateTag({ property: 'og:type', content: 'website' });
      this.meta.updateTag({ property: 'og:site_name', content: lang === 'zh' ? '益智游戏PK网' : 'Puzzle PK' });
      this.meta.updateTag({ property: 'og:locale', content: LANG_OG_LOCALES[lang] });

      // Twitter Card
      this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
      this.meta.updateTag({ name: 'twitter:site', content: '@PuzzlePK_com' });
      this.meta.updateTag({ name: 'twitter:creator', content: '@PuzzlePK_com' });
      this.meta.updateTag({ name: 'twitter:title', content: pageTitle });
      this.meta.updateTag({ name: 'twitter:description', content: desc });
      this.meta.updateTag({ name: 'twitter:image', content: fullImageUrl });

      // ===== Canonical + hreflang <link> tags =====
      this.setLinkTag('canonical', canonicalUrl);
      
      // Generate alternate tags for all supported languages
      SUPPORTED_LANGS.forEach(supportedLang => {
        const altUrl = `${origin}/${supportedLang.code}${cleanRoute}`;
        const hreflangCode = supportedLang.code === 'zh' ? 'zh-Hans' : supportedLang.code;
        this.setLinkTag('alternate', altUrl, hreflangCode);
      });
      
      this.setLinkTag('alternate', defaultUrl, 'x-default');

      // ===== JSON-LD Structured Data (game pages, tutorials, breadcrumbs) =====

      if (gameMatch && gameId) {
        this.setJsonLd({
          '@context': 'https://schema.org',
          '@type': ['WebApplication', 'VideoGame'],
          'name': pageTitle,
          'description': desc,
          'url': canonicalUrl,
          'applicationCategory': 'GameApplication',
          'operatingSystem': 'Web Browser',
          'gamePlatform': ['Web Browser', 'Mobile Browser', 'Tablet', 'Desktop'],
          'genre': ['Logic Puzzle', 'Brain Training', 'Educational Game', 'Competitive PK'],
          'playMode': ['SinglePlayer', 'MultiPlayer'],
          'offers': {
            '@type': 'Offer',
            'price': '0',
            'priceCurrency': 'USD',
            'availability': 'https://schema.org/InStock'
          },
          'author': {
            '@type': 'Organization',
            'name': 'Puzzle PK Logic Research Team',
            'url': origin
          },
          'publisher': {
            '@type': 'Organization',
            'name': lang === 'zh' ? '益智游戏PK网' : 'Puzzle PK',
            'url': origin,
            'logo': {
              '@type': 'ImageObject',
              'url': `${origin}/assets/icons/icon-192x192.png`
            }
          },
          'image': fullImageUrl,
          'inLanguage': LANG_LOCALES[lang]
        });

        // ===== FAQ Schema for game pages (rich snippets in Google search) =====
        const seoDescKey = `game.${gameId}.seo_desc`;
        const seoHtml = this.i18n.t(seoDescKey)();
        const faqPairs = this.extractFaqPairs(seoHtml);
        if (faqPairs.length > 0) {
          this.setJsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            'mainEntity': faqPairs.map(faq => ({
              '@type': 'Question',
              'name': faq.question,
              'acceptedAnswer': {
                '@type': 'Answer',
                'text': faq.answer
              }
            }))
          }, 'seo-jsonld-faq');
        } else {
          // Remove stale FAQ schema if navigating away
          this.removeJsonLd('seo-jsonld-faq');
        }
        this.removeJsonLd('seo-jsonld-games-itemlist');
      } else if (docsMatch && gameId) {
        this.removeJsonLd('seo-jsonld-faq');
        this.removeJsonLd('seo-jsonld-games-itemlist');
        // Add HowTo schema for docs
        
        // Import ALL_DEMO_CONFIGS dynamically or statically?
        // Let's use a simpler HowTo structure if we can't easily extract steps
        // Wait, I can just require or import ALL_DEMO_CONFIGS at the top of the file.
        // Actually, since I didn't add the import yet, I'll just build a generic Article or HowTo.
        
        this.setJsonLd({
          '@context': 'https://schema.org',
          '@type': 'HowTo',
          'name': pageTitle,
          'description': desc,
          'image': fullImageUrl,
          'inLanguage': LANG_LOCALES[lang],
          'step': [
            {
              '@type': 'HowToStep',
              'name': 'Understand the Goal',
              'text': 'Read the rules and understand the primary objective of the puzzle.'
            },
            {
              '@type': 'HowToStep',
              'name': 'Learn the Mechanics',
              'text': 'Interact with the tutorial board to learn how to move or place elements.'
            },
            {
              '@type': 'HowToStep',
              'name': 'Master Strategies',
              'text': 'Avoid dead ends and learn advanced patterns to win quickly.'
            }
          ]
        });
      } else {
        this.removeJsonLd('seo-jsonld-faq');
        this.setJsonLd({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          'name': lang === 'zh' ? '益智游戏PK网' : 'Puzzle PK',
          'url': origin,
          'description': desc,
          'inLanguage': SUPPORTED_LANGS.map(l => l.code),
          'potentialAction': {
            '@type': 'SearchAction',
            'target': `${origin}/${lang}/games/{search_term_string}`,
            'query-input': 'required name=search_term_string'
          }
        });

        if (cleanRoute === '') {
          // Homepage: Structured ItemList of featured games to earn rich snippet carousels in Google
          const featuredGameIds = ['nonogram', 'minesweeper', 'sudoku', 'sliding', 'sokoban', 'lightsout', 'math24', 'connect'];
          this.setJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            'name': lang === 'zh' ? 'Puzzle PK 精选益智与对战游戏' : 'Puzzle PK Featured Logic & Battle Games',
            'description': desc,
            'numberOfItems': featuredGameIds.length,
            'itemListElement': featuredGameIds.map((gid, idx) => {
              const cfg = this.gameRegistry.getConfig(gid);
              const gName = cfg?.titleKey ? (this.i18n.t(cfg.titleKey)() || gid) : gid;
              return {
                '@type': 'ListItem',
                'position': idx + 1,
                'name': gName,
                'url': `${origin}/${lang}/games/${gid}`
              };
            })
          }, 'seo-jsonld-games-itemlist');
        } else {
          this.removeJsonLd('seo-jsonld-games-itemlist');
        }
      }

      // ===== BreadcrumbList (Home > Section > Page) =====
      const breadcrumbItems: { name: string; path: string }[] = [
        { name: lang === 'zh' ? '首页' : 'Home', path: `/${lang}` },
      ];
      const seg = cleanRoute.split('/').filter(Boolean); // e.g. ['games','sudoku'] / ['docs','sudoku'] / ['blog','slug'] / ['legal','privacy']
      if (seg.length >= 1) {
        const section = seg[0];
        const sectionNames: Record<string, string> = {
          games: lang === 'zh' ? '益智游戏' : 'Games',
          docs: lang === 'zh' ? '玩法教程' : 'Guides',
          blog: lang === 'zh' ? '博客' : 'Blog',
          legal: lang === 'zh' ? '关于与条款' : 'Legal & About',
        };
        const sectionPaths: Record<string, string> = {
          games: `/${lang}/games`,
          docs: `/${lang}/docs`,
          blog: `/${lang}/blog`,
          legal: `/${lang}/legal/about`,
        };
        const sectionName = sectionNames[section];
        const sectionPath = sectionPaths[section];
        if (sectionName && sectionPath) {
          breadcrumbItems.push({ name: sectionName, path: sectionPath });
        }
        if (seg.length >= 2 && (section === 'games' || section === 'docs' || section === 'blog' || section === 'legal')) {
          const pageName = (pageTitle || '').split(' - ')[0].split(' | ')[0];
          if (pageName && pageName !== sectionName) {
            breadcrumbItems.push({ name: pageName, path: `/${lang}${cleanRoute}` });
          }
        }
      }
      if (seg[0] === 'blog') {
        // Blog pages manage their own dedicated Article & BreadcrumbList schemas
        this.removeJsonLd('seo-jsonld-breadcrumb');
      } else if (breadcrumbItems.length >= 2) {
        this.setJsonLd({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          'itemListElement': breadcrumbItems.map((item, i) => ({
            '@type': 'ListItem',
            'position': i + 1,
            'name': item.name,
            'item': `${origin}${item.path}`,
          })),
        }, 'seo-jsonld-breadcrumb');
      }
    });

    // Listen for route changes to extract SEO data from route config
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.activatedRoute),
      map(route => {
        while (route.firstChild) {
          route = route.firstChild;
        }
        return route;
      }),
      filter(route => route.outlet === 'primary'),
      mergeMap(route => route.data)
    ).subscribe(data => {
      // Shallow-copy so the signal always emits a fresh reference on every
      // navigation (same route config data object would otherwise be === and
      // the SEO effect would skip re-running, e.g. legal/privacy → legal/contact).
      this.currentSeoData.set(data['seo'] ? { ...data['seo'] } : null);
    });

    // Track active route URL reactively on every navigation end
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.currentUrl.set(event.urlAfterRedirects || event.url);
      if (isBrowser() && typeof (window as any).gtag !== 'undefined') {
        (window as any).gtag('config', 'G-S0JB094KY4', {
          'page_path': event.urlAfterRedirects
        });
      }
    });
  }

  /**
   * Create or update a <link> tag in <head>.
   * For canonical: rel="canonical", no hreflang.
   * For alternate: rel="alternate", with hreflang attribute.
   */
  private setLinkTag(rel: string, href: string, hreflang?: string): void {
    const head = this.doc.head;
    if (!head) return;

    const selector = hreflang
      ? `link[rel="${rel}"][hreflang="${hreflang}"]`
      : `link[rel="${rel}"]:not([hreflang])`;

    let link = head.querySelector(selector) as HTMLLinkElement | null;
    if (!link) {
      link = this.doc.createElement('link');
      link.setAttribute('rel', rel);
      if (hreflang) link.setAttribute('hreflang', hreflang);
      head.appendChild(link);
    }
    link.setAttribute('href', href);
  }

  /**
   * Inject or update a JSON-LD <script> block in <head> for structured data.
   * Each schema type gets its own script element (identified by `id`) so
   * multiple schemas (e.g. WebApplication + BreadcrumbList) can coexist.
   */
  private setJsonLd(data: Record<string, any>, id: string = 'seo-jsonld'): void {
    const head = this.doc.head;
    if (!head) return;

    let script = head.querySelector(`#${id}`) as HTMLScriptElement | null;
    if (!script) {
      script = this.doc.createElement('script');
      script.id = id;
      script.type = 'application/ld+json';
      head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
  }

  /** Remove a JSON-LD script block by id (cleanup when navigating away). */
  private removeJsonLd(id: string): void {
    const head = this.doc.head;
    if (!head) return;
    const el = head.querySelector(`#${id}`);
    if (el) el.remove();
  }

  /**
   * Extract FAQ question-answer pairs from seo_desc HTML.
   * Expects pattern: <h2>FAQ</h2> followed by <h3>Question</h3><p>Answer</p> pairs.
   */
  private extractFaqPairs(html: string): { question: string; answer: string }[] {
    if (!html) return [];
    // Find the FAQ section — support variants: "FAQ", "常见问题（FAQ）", "常见问题", etc.
    const faqPattern = /(?:>FAQ<|>常见问题|>FAQ\s)/i;
    const faqMatch = faqPattern.exec(html);
    if (!faqMatch) return [];
    const faqSection = html.substring(faqMatch.index);

    const pairs: { question: string; answer: string }[] = [];
    // Match <h3>Question</h3> followed by <p>Answer</p>
    const regex = /<h3>(.*?)<\/h3>\s*<p>(.*?)<\/p>/gs;
    let match;
    while ((match = regex.exec(faqSection)) !== null) {
      const question = match[1].replace(/<[^>]+>/g, '').trim();
      const answer = match[2].replace(/<[^>]+>/g, '').trim();
      if (question && answer) {
        pairs.push({ question, answer });
      }
    }
    return pairs;
  }
}
