// Test helper (DEVLOG #117): the pages fold rarely used tools away and the Gear page has tabs. Before a test acts
// on an element, show it the way a person would: switch to its Gear tab and open the folded sections around it.
module.exports = function reveal(p) {
  const show = (sel) => {
    let el;
    try { el = document.querySelector(sel); } catch (e) { return; }
    if (!el) return;
    const tab = el.closest('.gtab');
    if (tab && !tab.classList.contains('active')) document.querySelector(`#gear-tabs [data-gtab="${tab.dataset.gtab}"]`).click();
    for (let d = el.parentElement && el.parentElement.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  };
  for (const m of ['click', 'fill', 'selectOption', 'check', 'uncheck', 'type', 'press', 'hover', 'setInputFiles', 'dblclick']) {
    const orig = p[m].bind(p);
    p[m] = async (sel, ...rest) => {
      if (typeof sel === 'string') await p.evaluate(show, sel).catch(() => {});
      return orig(sel, ...rest);
    };
  }
  return p;
};
