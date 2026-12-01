#!/usr/bin/env node
/*
 * Test logs without what changes from run to run (times, dates, random ids, durations), so two runs can be compared
 * line by line and only real differences show. Used by tests/check-all.sh.
 *   node tools/normalize-log.js < run.log > run.norm
 */
'use strict';
const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
const RULES = [
  [/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, '<iso>'],
  [/\d{4}-\d{2}-\d{2}(?:-\d{2}-\d{2}-\d{2})?/g, '<date>'],
  [/\d{1,2}\/\d{1,2}\/\d{4}/g, '<date>'], // (also stuck to text before it)
  [new RegExp(`\\b${MON} \\d{1,2}(?:, \\d{4})?`, 'g'), '<date>'],
  [new RegExp(`\\b${DAY}\\b`, 'g'), '<day>'],
  [/\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?/g, '<time>'],
  [/\b\d+(?:\.\d+)?\s?ms\b/g, '<n> ms'],
  [/\b\d+(?:\.\d+)? s\b/g, '<n> s'],
  [/(Guild code: )\w+/g, '$1<code>'],
  [/("id":")[a-z0-9]{8,}(")/g, '$1<id>$2'],
  [/(watcher log size )\d+/g, '$1<n>'], // (the log holds times)
  [/\b(?:in )?about \d+ (?:hours?|minutes?)\b/g, 'about <n> <unit>'],
];
let text = require('fs').readFileSync(0, 'utf8');
text = text.split('\n').map((l) => RULES.reduce((s, [re, to]) => s.replace(re, to), l)).join('\n');
process.stdout.write(text);
