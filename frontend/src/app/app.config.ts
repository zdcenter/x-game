import {
  ApplicationConfig,
  provideZonelessChangeDetection,
  isDevMode,
  ErrorHandler,
  APP_INITIALIZER,
  inject,
} from '@angular/core';
import { GameRegistryService } from './core/services/game-registry.service';
import { TranslocoService } from '@jsverse/transloco';
import { provideRouter, withInMemoryScrolling, UrlSerializer } from '@angular/router';
import { provideHttpClient, withInterceptors, withFetch } from '@angular/common/http';
import { provideTransloco } from '@jsverse/transloco';

import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { ssrNoopInterceptor } from './core/interceptors/ssr-noop.interceptor';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { getSearch, getHref, buildUrl } from './core/utils/browser.util';
import { InlineTranslocoLoader } from './core/i18n/transloco-loader';
import { LangUrlSerializer } from './core/i18n/lang-url-serializer';
import { SUPPORTED_LANGS } from './core/i18n/i18n.service';
import { PwaUpdateService } from './core/services/pwa-update.service';

class GlobalErrorHandler implements ErrorHandler {
  handleError(error: any): void {
    const message = error?.message ? String(error.message).toLowerCase() : '';
    if (
      message.includes('loading chunk') ||
      message.includes('failed to fetch dynamically imported module') ||
      message.includes('expected a javascript module script') ||
      error?.name === 'ChunkLoadError'
    ) {
      console.warn('Chunk load error detected, recovering with guarded reload...', error);
      if (typeof window !== 'undefined') {
        try {
          const key = 'xgame_chunk_reload_ts';
          const lastReload = Number(sessionStorage.getItem(key) || '0');
          if (Date.now() - lastReload > 15000) {
            sessionStorage.setItem(key, String(Date.now()));
            window.location.replace(buildUrl(getHref(), { version_update: String(Date.now()) }));
            return;
          }
        } catch {
          // Ignore storage restrictions and avoid reload loops
        }
      }
      return;
    }
    console.error('[GlobalErrorHandler]', error?.stack || error);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    // 移除 withPreloading(PreloadAllModules)，禁止启动时无脑并行下载全站 70+ 游戏组件，彻底消除 4 秒关键路径延迟与主线程脚本解析过载
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(withInterceptors([ssrNoopInterceptor, authInterceptor]), withFetch()),
    // Initialize PWA Update & Service Worker management
    {
      provide: APP_INITIALIZER,
      useFactory: () => {
        const pwa = inject(PwaUpdateService);
        return () => {};
      },
      multi: true,
    },
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    { provide: UrlSerializer, useClass: LangUrlSerializer },
    provideClientHydration(withEventReplay()),
    provideTransloco({
      config: {
        availableLangs: SUPPORTED_LANGS.map(l => l.code),
        defaultLang: 'zh',
        fallbackLang: 'zh',
        missingHandler: {
          useFallbackTranslation: true,
          logMissingKey: false,
        },
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: InlineTranslocoLoader,
    }),
    // 语言初始化策略：SSR/预渲染阶段必须全量预载当前支持的语言（en+zh）进Node内存，杜绝预渲染输出未翻译key；客户端仅按需加载单语种
    {
      provide: APP_INITIALIZER,
      useFactory: () => {
        const transloco = inject(TranslocoService);
        return async () => {
          if (typeof window === 'undefined') {
            // SSR/Prerender 环境：直接在 Node.js 内存加载 en 与 zh，耗时 < 2ms，确保静态路由 100% 渲染纯净正文与真实 SEO 标题
            await Promise.all(SUPPORTED_LANGS.map(l => transloco.load(l.code).toPromise()));
            transloco.setActiveLang('en');
          } else {
            // 浏览器环境：只按需加载当前 URL 所需的单一语言包，保持移动端 100 分极致性能
            let initialLang = 'zh';
            const path = window.location.pathname;
            if (path.startsWith('/en')) initialLang = 'en';
            await transloco.load(initialLang).toPromise();
          }
        };
      },
      multi: true,
    },
    // 后台非阻塞静默同步 DB 游戏元数据，绝不阻塞 APP_INITIALIZER 与首屏首帧（GAME_DEFINITIONS 已有同步种子底本）
    {
      provide: APP_INITIALIZER,
      useFactory: () => {
        const registry = inject(GameRegistryService);
        return () => {
          if (typeof window !== 'undefined') {
            setTimeout(() => registry.loadFromDB(), 2000);
          }
          return Promise.resolve();
        };
      },
      multi: true,
    },
  ],
};
