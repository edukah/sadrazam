import { describe, it, expect, vi, beforeEach } from 'vitest';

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

import Ajax from '../../src/js/services/ajax.js';
import ProgressBar from '../../src/js/modules/progress-bar.js';
import Snackbar from '../../src/js/modules/snackbar.js';
import LogRelay from '../../src/js/services/log-relay.js';

/**
 * `latestOnly` — aynı kimlikle yeni istek gidince öncekinin cevabı uygulanmaz.
 *
 * Sahte `fetch` gerçek tarayıcı gibi davranır: cevabı test ne zaman isterse o zaman verir ve isteğin iptal sinyali
 * gelirse `AbortError` ile düşer. Böylece "ilk istek ikinciden SONRA cevaplanıyor" sırası elle kurulur.
 */
describe('Ajax latestOnly', () => {
  let pending;

  const respond = (index, body) => {
    pending[index].resolve({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () => Promise.resolve(JSON.stringify(body))
    });
  };

  const settle = () => new Promise(resolve => globalThis.setTimeout(resolve, 0));

  beforeEach(() => {
    pending = [];
    vi.clearAllMocks();

    globalThis.fetch = vi.fn((url, options) => new Promise((resolve, reject) => {
      pending.push({ url, signal: options.signal, resolve, reject });

      options.signal.addEventListener('abort', () => {
        reject(new globalThis.DOMException('The operation was aborted.', 'AbortError'));
      });
    }));
  });

  it('aynı kimlikle ikinci istek: ilkinin cevabı uygulanmaz, ikincininki uygulanır', async () => {
    const first = { success: vi.fn(), error: vi.fn() };
    const second = { success: vi.fn(), error: vi.fn() };

    Ajax.send({ route: 'ilce?il=ankara', latestOnly: 'adres', ...first });
    Ajax.send({ route: 'ilce?il=izmir', latestOnly: 'adres', ...second });

    respond(1, { items: ['izmir'] });
    respond(0, { items: ['ankara'] });   // geç gelen eski cevap
    await settle();

    expect(first.success).not.toHaveBeenCalled();
    expect(first.error).not.toHaveBeenCalled();
    expect(second.success).toHaveBeenCalledTimes(1);
    expect(second.success.mock.calls[0][0].responseData).toEqual({ items: ['izmir'] });
  });

  it('eski isteğin ağ bağlantısı kesilir, uyarı ve hata kaydı çıkmaz', async () => {
    Ajax.send({ route: 'a', latestOnly: 'liste' });
    Ajax.send({ route: 'b', latestOnly: 'liste' });

    expect(pending[0].signal.aborted).toBe(true);
    expect(pending[1].signal.aborted).toBe(false);

    respond(1, {});
    await settle();

    expect(Snackbar.insert).not.toHaveBeenCalled();
    expect(LogRelay.capture).not.toHaveBeenCalled();
  });

  it('eskinin temizliği yeninin başlangıcından ÖNCE yapılır', async () => {
    const order = [];
    const button = globalThis.document.createElement('button');

    Ajax.send({
      route: 'a',
      latestOnly: 'pencere',
      button,
      beforeStart: () => order.push('1-başla'),
      afterEnd: () => order.push('1-bitir')
    });

    expect(button.disabled).toBe(true);

    Ajax.send({
      route: 'b',
      latestOnly: 'pencere',
      progressBar: true,
      beforeStart: () => order.push('2-başla'),
      afterEnd: () => order.push('2-bitir')
    });

    // İkinci istek hâlâ yolda: ilkinin düğmesi açılmış, sıra doğru, ikincinin temizliği henüz yok.
    expect(order).toEqual(['1-başla', '1-bitir', '2-başla']);
    expect(button.disabled).toBe(false);
    expect(button.classList.contains('bttn--loading')).toBe(false);

    respond(1, {});
    await settle();

    // Eski isteğin temizliği bir kez yapıldı — iptalin geç gelen hatası ikinci kez çağırmadı.
    expect(order).toEqual(['1-başla', '1-bitir', '2-başla', '2-bitir']);
    expect(ProgressBar.start).toHaveBeenCalledTimes(1);
    expect(ProgressBar.done).toHaveBeenCalledTimes(1);
  });

  it('farklı kimlikler birbirini iptal etmez', async () => {
    const first = vi.fn();
    const second = vi.fn();

    Ajax.send({ route: 'a', latestOnly: 'kart-1', success: first });
    Ajax.send({ route: 'a', latestOnly: 'kart-2', success: second });

    respond(1, {});
    respond(0, {});
    await settle();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('element kimlik olabilir: aynı element iptal eder, başka element etmez', async () => {
    const formA = globalThis.document.createElement('form');
    const formB = globalThis.document.createElement('form');
    const calls = { a1: vi.fn(), a2: vi.fn(), b: vi.fn() };

    Ajax.send({ route: 'x', latestOnly: formA, success: calls.a1 });
    Ajax.send({ route: 'x', latestOnly: formB, success: calls.b });
    Ajax.send({ route: 'x', latestOnly: formA, success: calls.a2 });

    respond(0, {});
    respond(1, {});
    respond(2, {});
    await settle();

    expect(calls.a1).not.toHaveBeenCalled();
    expect(calls.a2).toHaveBeenCalledTimes(1);
    expect(calls.b).toHaveBeenCalledTimes(1);
  });

  it('seçenek yazılmayınca davranış değişmez: iki cevap da uygulanır', async () => {
    const first = vi.fn();
    const second = vi.fn();

    Ajax.send({ route: 'a', success: first });
    Ajax.send({ route: 'a', success: second });

    respond(1, {});
    respond(0, {});
    await settle();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(pending[0].signal.aborted).toBe(false);
  });

  it('cancel(kimlik): yoldaki istek iptal edilir, temizliği yapılır, cevabı uygulanmaz', async () => {
    const success = vi.fn();
    const error = vi.fn();
    const afterEnd = vi.fn();

    Ajax.send({ route: 'a', latestOnly: 'il', success, error, afterEnd });
    Ajax.cancel('il');

    expect(pending[0].signal.aborted).toBe(true);
    expect(afterEnd).toHaveBeenCalledTimes(1);

    respond(0, {});
    await settle();

    expect(success).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(afterEnd).toHaveBeenCalledTimes(1);
    expect(Snackbar.insert).not.toHaveBeenCalled();
  });

  it('cancel(kimlik): yolda istek yoksa hiçbir şey yapmaz', () => {
    expect(() => Ajax.cancel('yok')).not.toThrow();
  });

  it('biten istek defterden silinir: sonraki istek ve cancel ona dokunmaz', async () => {
    const afterEnd = vi.fn();

    Ajax.send({ route: 'a', latestOnly: 'liste', afterEnd });
    respond(0, {});
    await settle();

    expect(afterEnd).toHaveBeenCalledTimes(1);

    Ajax.cancel('liste');
    Ajax.send({ route: 'b', latestOnly: 'liste' });

    expect(afterEnd).toHaveBeenCalledTimes(1);
    expect(pending[0].signal.aborted).toBe(false);
  });

  it('success içinden aynı kimlikle zincir istek: biten isteği iptal etmez', async () => {
    const afterEnd = vi.fn();

    Ajax.send({
      route: 'a',
      latestOnly: 'liste',
      afterEnd,
      success: () => Ajax.send({ route: 'b', latestOnly: 'liste' })
    });

    respond(0, {});
    await settle();

    expect(pending).toHaveLength(2);
    expect(afterEnd).toHaveBeenCalledTimes(1);
    expect(pending[0].signal.aborted).toBe(false);   // biten istek kesilmedi
    expect(pending[1].signal.aborted).toBe(false);
  });

  it('boş kimlik (bulunamayan element): uyarır, istekler birbirini iptal etmez', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = vi.fn();
    const second = vi.fn();

    const third = vi.fn();

    Ajax.send({ route: 'a', latestOnly: undefined, success: first });
    Ajax.send({ route: 'b', latestOnly: undefined, success: second });   // iki `undefined` ortak kimlik OLMAMALI
    Ajax.send({ route: 'c', latestOnly: null, success: third });

    respond(0, {});
    respond(1, {});
    respond(2, {});
    await settle();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(third).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(3);

    warn.mockRestore();
  });

  it('bağlantı kesilemese de (cevap ulaştı) eski cevap uygulanmaz', async () => {
    // Sinyali yok sayan `fetch`: iptal edilen isteğin cevabı Ajax'a yine ULAŞIR.
    const deaf = [];

    globalThis.fetch = vi.fn(() => new Promise(resolve => deaf.push(resolve)));

    const answer = (body) => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: () => Promise.resolve(JSON.stringify(body))
    });
    const first = { success: vi.fn(), error: vi.fn(), afterEnd: vi.fn() };
    const second = vi.fn();

    Ajax.send({ route: 'a', latestOnly: 'liste', ...first });
    Ajax.send({ route: 'b', latestOnly: 'liste', success: second });

    deaf[0](answer({ eski: true }));
    deaf[1](answer({ yeni: true }));
    await settle();

    expect(first.success).not.toHaveBeenCalled();
    expect(first.error).not.toHaveBeenCalled();
    expect(first.afterEnd).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(Snackbar.insert).not.toHaveBeenCalled();
  });

  it('ilerleme çubuğu: yerine yenisi giden istekte çubuk kapanıp yeniden açılmaz', async () => {
    const order = [];

    ProgressBar.start.mockImplementation(() => order.push('başla'));
    ProgressBar.done.mockImplementation(() => order.push('bitir'));

    Ajax.send({ route: 'a', latestOnly: 'liste', progressBar: true });
    Ajax.send({ route: 'b', latestOnly: 'liste', progressBar: true });

    // Yeni istek kendi payını ALDIKTAN sonra eskisi bıraktı: sayaç hiç sıfıra inmedi.
    expect(order).toEqual(['başla', 'başla', 'bitir']);

    respond(1, {});
    await settle();

    expect(order).toEqual(['başla', 'başla', 'bitir', 'bitir']);
  });

  it('request(): iptal edilen istek AbortError ile düşer', async () => {
    const first = Ajax.request({ route: 'a', latestOnly: 'liste' });
    const second = Ajax.request({ route: 'b', latestOnly: 'liste' });

    respond(1, { ok: true });

    await expect(first).rejects.toMatchObject({ name: 'AbortError', discarded: true });
    await expect(second).resolves.toEqual({ ok: true });
  });

  it('zaman aşımı iptal sayılmaz: uyarı ve error yine çalışır', async () => {
    vi.useFakeTimers();

    const error = vi.fn();
    const promise = Ajax.request({ route: 'a', latestOnly: 'liste', timeout: 1000, error });
    const caught = promise.catch(e => e);

    await vi.advanceTimersByTimeAsync(1000);

    expect((await caught).name).toBe('AbortError');
    expect((await caught).discarded).toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    expect(Snackbar.insert).toHaveBeenCalledWith({ error: ['[errorTimeout]'] });

    vi.useRealTimers();
  });
});
