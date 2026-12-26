// Funzioni assenti nei browser dei TV LG meno recenti (webOS 5 usa Chromium 68).
if (!Array.prototype.flat) {
  Object.defineProperty(Array.prototype, 'flat', { value() { return this.reduce((r, x) => r.concat(x), []); } });
}
if (!Array.prototype.flatMap) {
  Object.defineProperty(Array.prototype, 'flatMap', { value(f) { return this.map((x, i) => f(x, i, this)).flat(); } });
}
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function replaceChildren(...nuovi) {
    while (this.lastChild) this.lastChild.remove();
    this.append(...nuovi);
  };
}
if (!HTMLFormElement.prototype.requestSubmit) {
  HTMLFormElement.prototype.requestSubmit = function requestSubmit() {
    this.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
}
if (!String.prototype.matchAll) {
  Object.defineProperty(String.prototype, 'matchAll', { value(regola) {
    const trovati = [];
    this.replace(regola, (...a) => { trovati.push(a.slice(0, a.findIndex((x) => typeof x === 'number'))); });
    return trovati;
  } });
}
if (!AbortSignal.timeout) {
  AbortSignal.timeout = (ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  };
}
