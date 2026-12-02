import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sass from 'sass';

/**
 * Metin görünümlü düğmeler yükleme sırasında kutuya dönmez.
 *
 * Ajax tıklanan düğmeye `bttn--loading` ekler. `.link-button` / `.button-reset` adlarında `bttn--` yok ama çalışma
 * anında sınıf eklendiği için `[class*="bttn--"]` kuralına giriyorlardı: istek süresince gri dolgulu kutuya dönüyor,
 * parıltısı (konumlanmış ilk ataya göre) çevresindeki kartı kaplıyordu. Gri yükleme / disabled kuralı artık iki sınıfı
 * `:not(...)` ile dışarıda bırakıyor; onlara ayrı, yalnız soluklaştıran bir kural var ve `:disabled` kurallarından SONRA
 * geliyor (aynı özgüllük — sıra kazandırır).
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = sass.compileString(readFileSync(path.join(root, 'src/scss/components/_button.scss'), 'utf8'), {
  style: 'expanded',
  loadPaths: [path.join(root, 'src/scss')],
  silenceDeprecations: ['import'],
  quietDeps: true,
  logger: sass.Logger.silent,
}).css;

// Düz kurallar: [seçici, gövde] (@keyframes içi eşleşmez — iç içe süslü parantez).
const rules = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
const index = (pattern) => rules.findIndex(([selector]) => pattern.test(selector));
const NOT = /:not\(\.link-button, \.button-reset\)/;

describe('Metin görünümlü düğmenin yükleme durumu', () => {
  it('gri dolgulu yükleme kuralı iki sınıfı dışarıda bırakır', () => {
    const grey = rules.filter(([selector, body]) => /\.bttn--loading/.test(selector) && /!important/.test(body) && /background-color/.test(body));

    expect(grey.length).toBeGreaterThan(0);
    expect(grey.every(([selector]) => NOT.test(selector))).toBe(true);
  });

  it('parıltı (::after) kuralı da dışarıda', () => {
    const shimmer = rules.filter(([selector]) => /\.bttn--loading.*::after/.test(selector));

    expect(shimmer.length).toBeGreaterThan(0);
    expect(shimmer.every(([selector]) => NOT.test(selector))).toBe(true);
  });

  it('[disabled] gri kuralı da aynı dışlamayı taşır', () => {
    const disabled = rules.filter(([selector, body]) => /\[disabled\]/.test(selector) && /:is\(\.bttn/.test(selector) && /grey-100/.test(body));

    expect(disabled.length).toBeGreaterThan(0);
    expect(disabled.every(([selector]) => NOT.test(selector))).toBe(true);
  });

  it('metin düğmesinin yükleme kuralı var: solar, bekleme imleci, tıklanmaz', () => {
    const at = index(/^:is\(\.link-button, \.button-reset\)\.bttn--loading$/);

    expect(at).toBeGreaterThanOrEqual(0);
    expect(rules[at][1]).toMatch(/opacity:\s*0\.\d/);
    expect(rules[at][1]).toMatch(/cursor:\s*wait/);
    expect(rules[at][1]).toMatch(/pointer-events:\s*none/);
  });

  it('o kural `.link-button:disabled` ve `.button-reset:disabled` kurallarından SONRA gelir', () => {
    const at = index(/^:is\(\.link-button, \.button-reset\)\.bttn--loading$/);

    expect(index(/^\.link-button:disabled$/)).toBeGreaterThanOrEqual(0);
    expect(index(/^\.button-reset:disabled$/)).toBeGreaterThanOrEqual(0);
    expect(at).toBeGreaterThan(index(/^\.link-button:disabled$/));
    expect(at).toBeGreaterThan(index(/^\.button-reset:disabled$/));
  });
});
