import { Injectable } from '@angular/core';
import { TranslocoLoader, Translation } from '@jsverse/transloco';
import { Observable, from, of } from 'rxjs';

// Only bundle active languages (en, zh) per ACTIVE_LANG_CODES to avoid emitting ~1.3MB of unused chunks.
// Re-add es/ja/ko/pt/fr/de here when enabling those languages in ACTIVE_LANG_CODES.
const DYNAMIC_LOADERS: Record<string, () => Promise<{ default: Translation }>> = {
  en: () => import('../../../assets/i18n/en.json'),
  zh: () => import('../../../assets/i18n/zh.json'),
};

@Injectable({ providedIn: 'root' })
export class InlineTranslocoLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    const loader = DYNAMIC_LOADERS[lang];
    if (!loader) {
      return of({});
    }
    return from(loader().then(m => m.default as Translation));
  }
}
