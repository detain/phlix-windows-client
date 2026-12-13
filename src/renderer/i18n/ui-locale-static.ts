/**
 * ui-locale-static.ts — the windows-side static locale registry.
 *
 * Upstream law moved at the v1.1.0 re-vendor: the vendored barrel
 * (src/renderer/i18n/ui-locale-bundles/index.ts) is a lazy loader graph —
 * per-bundle dynamic `import()` chunks so hosted web builds never drag six
 * catalogs into the entry graph (phlix-ui S-ui-shell-25 / decision 009). It
 * exports LOCALE_LOADERS / LOCALE_CODES / isPhlixLocaleCode /
 * loadLocaleMessages and no static registry object.
 *
 * This client does not want lazy loading: the Electron renderer ships as one
 * bundled app, and registration is synchronous at module load (see
 * ./index.ts). Upstream sanctions exactly this consumer shape — the vendored
 * docblock: "Consumers ... keep deep-importing individual bundle files
 * directly; they are static modules". So the static map lives HERE, built by
 * deep-importing the six vendored bundle files, byte-ident in effect to the
 * registry the v1.0.3 barrel used to hand us. Key order mirrors the barrel's
 * LOCALE_CODES (the order-parity law is asserted in
 * tests/unit/i18nLocales.test.ts, which imports LOCALE_CODES directly from
 * the vendored barrel).
 *
 * Value typing is the documented vendor relaxation (transforms in
 * scripts/sync-ui-locale-bundles.mjs): the bundles are complete
 * `PhlixMessages`-shaped maps typed as plain nested records; the key-set law
 * against the INSTALLED catalog lives in the runtime suite.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import { ES_MESSAGES } from './ui-locale-bundles/es';
import { FR_MESSAGES } from './ui-locale-bundles/fr';
import { DE_MESSAGES } from './ui-locale-bundles/de';
import { IT_MESSAGES } from './ui-locale-bundles/it';
import { PT_BR_MESSAGES } from './ui-locale-bundles/pt_BR';
import { JA_MESSAGES } from './ui-locale-bundles/ja';
import { type PhlixLocaleCode } from './ui-locale-bundles';

export type { PhlixLocaleCode };

/** tag → full ui catalog, all six estate locales, static graph. */
export const UI_LOCALE_MESSAGES: Record<
  PhlixLocaleCode,
  Record<string, Record<string, string>>
> = {
  es: ES_MESSAGES,
  fr: FR_MESSAGES,
  de: DE_MESSAGES,
  it: IT_MESSAGES,
  pt_BR: PT_BR_MESSAGES,
  ja: JA_MESSAGES,
};
