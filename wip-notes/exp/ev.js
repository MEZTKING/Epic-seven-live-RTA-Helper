// evaluation helper: scores[iconIdx] = Map code→score ; prints summary with a confidence rule
const L = require('./lib');
module.exports = function report(label, perIcon, sure, verbose) {
  const files = [...new Set(L.meta.icons.map((x) => x.file))];
  for (const f of files) { let n = 0, right = 0, sureN = 0, sw = 0; const lines = [];
    L.meta.icons.forEach((ic, i) => { if (ic.file !== f || !ic.right) return; n++; const rk = [...perIcon[i].entries()].sort((a, b) => b[1] - a[1]); const ok = rk[0][0] === ic.right; const s = sure(rk); if (ok) right++; if (s && ok) sureN++; if (s && !ok) sw++;
      if (!ok || !s) { const pos = rk.findIndex((r) => r[0] === ic.right); lines.push(`  r${ic.ri + 1}#${ic.i + 1} ${L.names[ic.right]} rank=${pos} ${pos >= 0 ? rk[pos][1].toFixed(3) : ''} | ${rk.slice(0, 3).map(([c, s]) => `${L.names[c]} ${s.toFixed(3)}`).join(' | ')}`); } });
    console.log(`${label} ${f}: n=${n} right=${right} sure&right=${sureN} sure&wrong=${sw}`); if (verbose) console.log(lines.join('\n')); }
};
