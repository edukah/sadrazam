import ProgressBar from '../modules/progress-bar.js';
import Snackbar from '../modules/snackbar.js';
import Language from '../language/core/language.js';
import LogRelay from './log-relay.js';

/**
 * @summary Promise-based AJAX manager using the Fetch API.
 */
class Ajax {
  // --- Static Config ---
  static DEFAULTS = {
    button: null,
    success: () => {},
    error: () => {},
    beforeStart: () => {},
    afterEnd: () => {},
    complete: () => {},
    progressBar: false,
    data: {},
    route: '',
    type: 'post',
    timeout: 15000,
    latestOnly: null
  };

  /**
   * `latestOnly` registry: identity → the request currently IN FLIGHT with that identity.
   *
   * The identity is what the response will be written to (an element or a name). A newer request with the same
   * identity discards the older one, so when two requests overlap the screen shows the answer of the last request
   * SENT, not of the last one to ARRIVE. The entry is removed whichever way the request ends — no finished
   * request and no detached element piles up here.
   */
  static #latest = new Map();

  /**
   * Prints available configuration and API methods to the console.
   */
  static help () {
    const availableConfigs = new Map([
      ['button', 'Button element to disable during the request. Gets `bttn--loading` class and `disabled`. Default: `null`.'],
      ['route', 'Request endpoint. Required.'],
      ['data', 'Data to send. Object or FormData. Default: `{}`.'],
      ['type', 'Request method. `get` or `post`. Default: `post`.'],
      ['progressBar', 'Shows progress bar during request. Ignored when `button` is provided. Default: `false`.'],
      ['success', 'Callback on successful response (HTTP 2xx).'],
      ['error', 'Callback on error (network error, timeout, HTTP 4xx/5xx).'],
      ['beforeStart', 'Callback fired just before the request starts.'],
      ['afterEnd', 'Callback fired last, after the request finishes (success or error).'],
      ['complete', 'Callback fired when a response is received from the server.'],
      ['timeout', 'Request timeout in ms. Default: `15000`.'],
      ['latestOnly', 'Identity of what the response will be written to: an element or a string. A newer request with the same identity discards this one: no `success` / `error`, `afterEnd` and the button lock are released at once, and `Ajax.request()` rejects with an `AbortError` carrying `discarded: true` (ignore it). For READ requests only — the server still processes a discarded request. Default: `null`.']
    ]);
    const availableMethods = new Map([
      ['Ajax.request(options)', 'Async AJAX request returning a Promise. Use with await: `const data = await Ajax.request({ route })`.'],
      ['Ajax.send(options)', 'Fire-and-forget AJAX request. Callback-based (success/error). Errors are reported to LogRelay.'],
      ['Ajax.cancel(key)', 'Discards the in-flight request sent with `latestOnly: key`, without sending a new one. No-op when there is none.']
    ]);
    console.info('%cAjax', 'font-size: 20px; font-weight: bold; color: red');
    console.info('%cConfig:', 'font-size: 14px; font-weight: bold; color: blue');
    availableConfigs.forEach((value, key) => {
      console.info(`%c${key}: %c${value}`, 'font-weight: bold; color: red', 'font-weight: normal; color: unset');
    });
    console.info('%cAPI:', 'font-size: 14px; font-weight: bold; color: blue');
    availableMethods.forEach((value, key) => {
      console.info(`%c${key}: %c${value}`, 'font-weight: bold; color: red', 'font-weight: normal; color: unset');
    });
  }

  /**
   * Initiates an AJAX request.
   * @param {object} options - AJAX settings.
   * @returns {Promise<any>} A Promise containing the response data.
   */
  static async request (options = {}) {
    const config = { ...Ajax.DEFAULTS, ...options };

    // A missing element was passed as the identity (`querySelector` → null): do not drop the protection silently,
    // and do not let `undefined` act as a shared identity that makes unrelated requests discard each other.
    if ('latestOnly' in options && (options.latestOnly === null || options.latestOnly === undefined)) {
      console.warn('[Sadrazam|Ajax] `latestOnly` is empty — the request is sent without it.', { route: config.route });
      config.latestOnly = null;
    }

    const controller = new globalThis.AbortController();

    // This request takes its progress-bar reference BEFORE the older one gives its own back: the bar is reference
    // counted, and releasing first would complete and remove it while this request is still in flight.
    if (config.progressBar && !config.button) ProgressBar.start();

    // The in-flight request with the same identity is closed FIRST, so its cleanup (button lock, `afterEnd`) ends
    // before this request's `beforeStart`. Done later, the older cleanup would wipe the newer "loading" state.
    if (config.latestOnly !== null) this.cancel(config.latestOnly);

    const timeoutId = globalThis.setTimeout(() => controller.abort(), config.timeout);

    const standardError = { error: [Language.get('errorUnexpected')] };

    // This request's entry. `discarded`: a newer request replaced it, or `cancel` was called — its answer is not
    // applied. `finish`: the cleanup. A discarded request is finished by `cancel`; the two `discarded` checks below
    // stop its late error / answer from reaching the normal paths, so cleanup never runs twice.
    const entry = { controller, discarded: false, finish: null };

    entry.finish = () => {
      this.#forget(config.latestOnly, entry);
      this.#cleanup(config, timeoutId);
    };

    if (config.latestOnly !== null) Ajax.#latest.set(config.latestOnly, entry);

    if (config.button) this.#lockButton(config.button);

    try {
      config.beforeStart();
    } catch (callbackError) {
      console.error('[Sadrazam|Ajax] Runtime error in beforeStart callback:', callbackError);
      LogRelay.capture(callbackError, { component: 'Ajax.beforeStart', route: config.route });
    }

    let url = config.route;

    if (config.type.toUpperCase() === 'GET' && Object.keys(config.data).length > 0) {
      const queryParams = new globalThis.URLSearchParams(config.data).toString();
      url += (url.includes('?') ? '&' : '?') + queryParams;
    }

    const fetchOptions = this.#prepareFetchOptions(config, controller.signal);

    // Network ve timeout hataları sadece fetch()'ten gelir
    let response, responseText;
    try {
      response = await globalThis.fetch(url, fetchOptions);
      responseText = await response.text();
    } catch (error) {
      // Replaced by a newer request: not an error. No message, no `error`; cleanup ran when it was discarded.
      if (entry.discarded) throw Ajax.#discardedError();

      if (error.name === 'TypeError') {
        console.error('[Sadrazam|Ajax] Network error:', { error: error });
        Snackbar.insert({ error: [Language.get('errorNetwork')] });
      } else if (error.name === 'AbortError') {
        console.error('[Sadrazam|Ajax] Timeout error:', { error: error });
        Snackbar.insert({ error: [Language.get('errorTimeout')] });
      }

      try { config.error(error); } catch (callbackError) {
        console.error('[Sadrazam|Ajax] Runtime error in error callback:', callbackError);
        LogRelay.capture(callbackError, { component: 'Ajax.error', route: config.route });
      }

      entry.finish();

      throw error;
    }

    // The answer may have arrived before the connection was cut — it is still not applied.
    if (entry.discarded) throw Ajax.#discardedError();

    // Answered: this request is no longer "in flight". If a callback below starts a chained request with the same
    // identity (list refreshed → refresh again), it must not try to discard the request that has just finished.
    this.#forget(config.latestOnly, entry);

    // Content-Type check
    const contentType = response.headers.get('Content-Type') || '';
    const isJsonResponse = contentType.includes('application/json');

    // JSON parse only when Content-Type is JSON
    let responseData = null;
    let parseError = false;

    if (isJsonResponse) {
      try {
        responseData = JSON.parse(responseText);
      } catch (e) {
        parseError = true;
      }
    }

    const mockXhttp = {
      responseText: responseText,
      responseData: responseData,
      status: response.status,
      ok: response.ok,
      headers: response.headers
    };

    try {
      config.complete(mockXhttp);
    } catch (callbackError) {
      console.error('[Sadrazam|Ajax] Runtime error in complete callback:', callbackError);
      LogRelay.capture(callbackError, { component: 'Ajax.complete', route: config.route });
    }

    // Error: HTTP error OR (expected JSON but parse failed)
    if (!response.ok || (isJsonResponse && parseError)) {
      const uiMessageObject = responseData?.message ||
        (parseError ? { error: ['Invalid server response (JSON parse error).'] } : standardError);

      console.error('[Sadrazam|Ajax] Error:', {
        status: response.status,
        url: url,
        contentType: contentType,
        parseError: parseError,
        body: responseText
      });

      Snackbar.insert(uiMessageObject);

      const errorText = uiMessageObject.error?.[0] || uiMessageObject.warning?.[0] || standardError.error[0];
      const errorObj = new Error(errorText);

      try { config.error(errorObj); } catch (callbackError) {
        console.error('[Sadrazam|Ajax] Runtime error in error callback:', callbackError);
        LogRelay.capture(callbackError, { component: 'Ajax.error', route: config.route });
      }

      entry.finish();

      throw errorObj;
    }

    // Success
    try {
      config.success(mockXhttp);
    } catch (callbackError) {
      console.error('[Sadrazam|Ajax] Runtime error in success callback:', callbackError);
      LogRelay.capture(callbackError, { component: 'Ajax.success', route: config.route });
    }

    entry.finish();

    return responseData ?? responseText;
  }

  /**
   * Closes the in-flight request sent with `latestOnly: key` — without sending a new one.
   *
   * For the places where no new request goes out but the pending answer is no longer wanted: the select was
   * emptied, "cancel" was pressed. The answer is not applied even if it arrives (no `success` / `error`); cleanup
   * (`afterEnd`, button lock, progress bar) runs at once. Does nothing when no request is in flight.
   *
   * ⚠ The request is discarded in the browser only: the server still processes it. This does not protect
   * requests that save or delete.
   *
   * @param {Element|string} key - The request's `latestOnly` identity.
   */
  static cancel (key) {
    const entry = Ajax.#latest.get(key);

    if (!entry) return;

    entry.discarded = true;
    entry.controller.abort();
    entry.finish();
  }

  /**
   * Fire-and-forget AJAX request for callback-based usage.
   * Errors are automatically reported to LogRelay.
   * @param {AjaxConfig} options - AJAX settings.
   */
  static send (options) {
    this.request(options).catch((error) => {
      if (error?.name !== 'AbortError') {
        LogRelay.capture(error, {
          component: 'Ajax.send',
          route: options?.route || null
        });
      }
    });
  }

  // --- Private Helper Methods ---

  static #forget = (key, entry) => {
    if (key !== null && Ajax.#latest.get(key) === entry) Ajax.#latest.delete(key);
  };

  // `send` does not treat this name as an error (nothing goes to LogRelay). A caller awaiting `request` tells it
  // apart from a timeout — also an `AbortError` — by `discarded`.
  static #discardedError = () => {
    const error = new globalThis.DOMException('Request discarded by a newer one.', 'AbortError');

    error.discarded = true;

    return error;
  };

  /**
   * Button loading lock — Reference Counting
   *
   * Problem: A success callback may start a second Ajax request with the same button
   * (nested/chained requests). The outer request's finally block would remove
   * bttn--loading before the inner request finishes, making the button clickable again.
   *
   * Example: submitForm(button) -> success -> reloadView(button)
   *   t0: Outer request -> lock (refCount=1, loading+disabled)
   *   t1: success callback -> inner request -> lock (refCount=2)
   *   t2: Outer finally -> unlock (refCount=1, button STAYS LOCKED)
   *   t3: Inner finally -> unlock (refCount=0, loading removed)
   *
   * Solution: Same pattern as jQuery ajaxStart/ajaxStop and NProgress — track active
   * request count on the button, only unlock when it reaches zero.
   *
   * NOTE: This mechanism becomes unnecessary once all callers migrate from callbacks
   * to await. With await, the outer request won't reach finally until the inner completes:
   *   const data = await Ajax.request({ button, route: '...' });
   *   await Ajax.request({ button, route: '...reload' });  // Sequential
   *   // finally -> both requests done, no refCount needed
   */
  static #lockButton = (button) => {
    button.__ajaxRefCount = (button.__ajaxRefCount || 0) + 1;
    button.classList.add('bttn--loading');
    button.disabled = true;

    // Ayni scope'taki diger butonlari disable et
    const scope = button.dataset.scope;
    if (scope) {
      const siblings = globalThis.document.querySelectorAll(`[data-scope="${scope}"]`);

      for (const sibling of siblings) {
        if (sibling !== button && !sibling.disabled) {
          sibling.disabled = true;
          sibling.setAttribute('data-scope-locked', '');
        }
      }
    }
  };

  static #unlockButton = (button) => {
    button.__ajaxRefCount--;

    if (button.__ajaxRefCount <= 0) {
      button.classList.remove('bttn--loading');
      button.disabled = false;
      button.__ajaxRefCount = 0;

      // Scope ile kilitlenmis butonlari geri ac
      const scope = button.dataset.scope;
      if (scope) {
        const locked = globalThis.document.querySelectorAll(`[data-scope="${scope}"][data-scope-locked]`);

        for (const el of locked) {
          el.disabled = false;
          el.removeAttribute('data-scope-locked');
        }
      }
    }
  };

  static #cleanup = (config, timeoutId) => {
    globalThis.clearTimeout(timeoutId);

    try { config.afterEnd(); } catch (callbackError) {
      console.error('[Sadrazam|Ajax] Runtime error in afterEnd callback:', callbackError);
      LogRelay.capture(callbackError, { component: 'Ajax.afterEnd', route: config.route });
    }

    if (config.progressBar && !config.button) ProgressBar.done();
    if (config.button) this.#unlockButton(config.button);
  };

  static #prepareFetchOptions = (config, signal) => {
    const options = {
      method: config.type.toUpperCase(),
      signal: signal,
      headers: {
        'X-Requested-With': 'XMLHttpRequest'
      }
    };

    if (options.method === 'POST') {
      if (config.data instanceof globalThis.FormData) {
        options.body = config.data;
      } else if (Object.keys(config.data).length > 0){
        options.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=utf-8';
        options.body = new globalThis.URLSearchParams(Object.entries(config.data)).toString();
      }
    }

    return options;
  };
}

export default Ajax;