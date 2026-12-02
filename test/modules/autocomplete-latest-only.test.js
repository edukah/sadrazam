import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/js/modules/progress-bar.js', () => ({
  default: { start: vi.fn(), done: vi.fn() }
}));
vi.mock('../../src/js/modules/snackbar.js', () => ({
  default: { insert: vi.fn() }
}));
vi.mock('../../src/js/language/core/language.js', () => ({
  default: { get: vi.fn((key) => `[${key}]`) }
}));
vi.mock('../../src/js/services/log-relay.js', () => ({
  default: { capture: vi.fn() }
}));

import Autocomplete from '../../src/js/modules/autocomplete.js';

/**
 * Öneri kutusu: yazarken iki istek üst üste binince liste son yazılanın önerisini gösterir; kutu kapandıktan
 * (seçim, Esc, boşaltma, `destroy`) sonra gelen cevap onu yeniden açmaz.
 *
 * Gerçek `Ajax` kullanılır; yalnız `fetch` sahte (cevabı test verir, iptal sinyalinde düşer).
 */
describe('Autocomplete — üst üste binen istekler', () => {
  let pending;
  let input;
  let list;
  let errorSpy;

  const html = (label) => `<ul><li class="autocomplete__suggestion" data-autocomplete-value="${label}">${label}</li></ul>`;

  const respond = (index, label) => {
    pending[index].resolve({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () => Promise.resolve(JSON.stringify({ html: html(label) }))
    });
  };

  const type = async (value) => {
    input.value = value;
    input.dispatchEvent(new globalThis.KeyboardEvent('keyup', { key: 'a' }));
    await vi.advanceTimersByTimeAsync(250);   // debounce
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    pending = [];

    globalThis.fetch = vi.fn((url, options) => new Promise((resolve, reject) => {
      pending.push({ body: options.body, signal: options.signal, resolve, reject });

      options.signal.addEventListener('abort', () => {
        reject(new globalThis.DOMException('The operation was aborted.', 'AbortError'));
      });
    }));

    globalThis.document.body.innerHTML = '<input type="text" id="arama">';
    input = globalThis.document.getElementById('arama');
    input.focus();

    new Autocomplete({ target: input, source: '/oneri' });
    list = input.nextElementSibling;

    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    errorSpy.mockRestore();
  });

  it('"ka" cevabı "kal"dan SONRA gelirse liste "kal"ın önerisinde kalır', async () => {
    await type('ka');
    await type('kal');

    expect(pending).toHaveLength(2);

    respond(1, 'kalem');
    respond(0, 'kahve');   // geç gelen eski cevap
    await vi.advanceTimersByTimeAsync(0);

    expect(list.textContent).toBe('kalem');
    expect(list.classList.contains('is-open')).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('Esc ile kapatıldıktan sonra gelen cevap listeyi yeniden açmaz', async () => {
    await type('ka');
    respond(0, 'kahve');
    await vi.advanceTimersByTimeAsync(0);
    expect(list.classList.contains('is-open')).toBe(true);

    await type('kal');
    input.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape' }));

    respond(1, 'kalem');
    await vi.advanceTimersByTimeAsync(0);

    expect(list.classList.contains('is-open')).toBe(false);
    expect(list.textContent).toBe('kahve');
  });

  it('kutu boşaltıldıktan sonra gelen cevap listeyi açmaz', async () => {
    await type('ka');
    await type('');

    respond(0, 'kahve');
    await vi.advanceTimersByTimeAsync(0);

    expect(list.classList.contains('is-open')).toBe(false);
    expect(list.textContent).toBe('');
  });

  it('zaman aşımında liste gizlenir (iptal sayılmaz)', async () => {
    await type('ka');
    respond(0, 'kahve');
    await vi.advanceTimersByTimeAsync(0);
    expect(list.classList.contains('is-open')).toBe(true);

    await type('kalx');
    await vi.advanceTimersByTimeAsync(15000);   // Ajax zaman aşımı

    expect(list.classList.contains('is-open')).toBe(false);
  });

  it('önbellekten cevaplanan arama yoldaki eski isteği geçersiz kılar', async () => {
    input.__autocomplete.destroy();
    new Autocomplete({ target: input, source: '/oneri', cache: true });
    list = input.nextElementSibling;

    await type('kal');
    respond(0, 'kalem');
    await vi.advanceTimersByTimeAsync(0);

    await type('ka');      // istek yolda
    await type('kal');     // önbellekten çizilir, istek gitmez
    expect(pending).toHaveLength(2);
    expect(list.textContent).toBe('kalem');

    respond(1, 'kahve');   // "ka"nın geç gelen cevabı
    await vi.advanceTimersByTimeAsync(0);

    expect(list.textContent).toBe('kalem');
  });

  it('destroy() sonrası gelen cevap hata üretmez, yoldaki istek kesilir', async () => {
    await type('ka');

    input.__autocomplete.destroy();
    expect(pending[0].signal.aborted).toBe(true);

    respond(0, 'kahve');
    await vi.advanceTimersByTimeAsync(0);

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
