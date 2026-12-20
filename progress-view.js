import {
  stageNames, softwareIds, indiaDay, shiftDay, historyFor, snapshotDay, exactDay,
  latestOnOrBefore, earlierForPreset, summarize, compareOverall, round,
} from './progress-model.js';

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
});
const timestamp = (record) => `${time.format(new Date(record.assessedAt))} IST`;
const signed = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`;
const approximate = (record) => record.stages.some(({ kind }) => kind === 'estimated');
const mark = (record) => approximate(record) ? '≈' : '';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function appendList(parent, title, items) {
  if (!items?.length) return;
  const list = el('ul');
  list.append(...items.map((text) => el('li', text)));
  const section = el('section', undefined, 'assessment-list');
  section.append(el('h4', title), list);
  parent.append(section);
}

function bar(label, pieces, maximum) {
  const track = el('div', undefined, 'progress-track');
  track.setAttribute('role', 'img');
  track.setAttribute('aria-label', label);
  for (const [name, units] of Object.entries(pieces)) {
    if (units <= 0) continue;
    const segment = el('span', undefined, `segment ${name}`);
    segment.style.width = `${units * 100 / maximum}%`;
    track.append(segment);
  }
  return track;
}

function legend(compare) {
  const list = el('ul', undefined, 'progress-legend');
  const entries = compare
    ? [['retained', 'Retained'], ['gain', 'Gained'], ['loss', 'Lost'], ['remaining', 'Remaining beyond both assessments'], ['unknown', 'Unassessed']]
    : [['gain', 'Completed'], ['remaining', 'Remaining'], ['unknown', 'Unassessed']];
  for (const [color, label] of entries) {
    const item = el('li');
    item.append(el('span', undefined, `segment ${color}`), label);
    list.append(item);
  }
  return list;
}

function overallText(record) {
  const summary = record.overall;
  return summary.completion === null
    ? (summary.assessedStages ? `${mark(record)}${summary.assessedPoints}/${summary.availablePoints} pts recorded · overall unassessed` : 'Overall unassessed')
    : `${mark(record)}${summary.completion}%`;
}

function stageText(stage) {
  if (stage.kind === 'not-applicable') return 'Not applicable';
  return stage.value === null ? 'Unassessed' : `${stage.kind === 'estimated' ? '≈' : ''}${round(stage.value / 10)}/10 pts`;
}

function scopeText(record) {
  const { availablePoints, assessedStages } = record.overall;
  const applicable = availablePoints / 10;
  return availablePoints === 100
    ? `${assessedStages}/10 stages assessed · 10 points per stage`
    : `${assessedStages}/${applicable} applicable stages assessed · adjusted denominator ${availablePoints}/100 points after ${10 - applicable} approved exclusions · each included stage stays worth 10 points`;
}

function recordDetails(container, record) {
  const grid = el('div', undefined, 'assessment-notes');
  appendList(grid, 'Assessment evidence', record.evidence);
  appendList(grid, 'Completed work', record.completedWork);
  appendList(grid, 'Remaining work', record.remainingWork);
  appendList(grid, 'Next actions', record.nextActions);
  appendList(grid, 'Blockers', record.blockers);
  appendList(grid, 'Assessment notes', record.notes);
  container.append(grid);
}

function singleResult(target, record) {
  const { assessedPoints, availablePoints, completion } = record.overall;
  const assessed = record.stages.filter(({ value }) => Number.isFinite(value)).length * 10;
  const overview = el('section', undefined, 'overall-progress');
  overview.append(
    el('h3', overallText(record)),
    el('p', `Assessment ${timestamp(record)}`),
    el('p', scopeText(record)),
  );
  if (availablePoints) overview.append(bar(
    completion === null ? `${assessedPoints} of ${availablePoints} points recorded; assessment incomplete` : `${completion}% complete`,
    { gain: assessedPoints, remaining: round(assessed - assessedPoints), unknown: availablePoints - assessed }, availablePoints,
  ));
  target.append(overview, legend(false));

  const stages = el('div', undefined, 'progress-stages');
  record.stages.forEach((stage, i) => {
    const row = el('section', undefined, 'stage-row');
    row.append(stageHeading(i, stageText(stage)));
    if (stage.kind !== 'not-applicable') {
      row.append(bar(stageText(stage), stage.value === null ? { unknown: 10 } :
        { gain: round(stage.value / 10), remaining: round(10 - stage.value / 10) }, 10));
    }
    row.append(el('p', stage.basis));
    if (stage.approval) row.append(el('p', `Approved exclusion: ${stage.approval}`));
    stages.append(row);
  });
  target.append(stages);
  recordDetails(target, record);
}

function stageHeading(i, summary) {
  const head = el('div', undefined, 'stage-heading');
  head.append(el('h4', stageNames[i]), el('strong', summary));
  return head;
}

function comparisonResult(target, first, last, resolution, duplicate) {
  const compare = compareOverall(first.stages, last.stages);
  const { totals, paired, eligible, comparable, actualRemaining, sameScope, denominator, net } = compare;
  const scale = denominator ? 100 / denominator : 0;
  const tag = approximate(first) || approximate(last) ? '≈' : '';
  const delta = (value) => tag + signed(value);
  const overview = el('section', undefined, 'overall-progress');
  overview.append(el('h3', 'Overall comparison'),
    el('p', `Previous: ${overallText(first)} · ${timestamp(first)}`),
    el('p', `Final: ${overallText(last)} · ${timestamp(last)}`),
    el('p', `Previous scope: ${scopeText(first)}.`),
    el('p', `Final scope: ${scopeText(last)}.`));
  if (resolution) overview.append(el('p', resolution, 'assessment-notice'));
  if (duplicate) overview.append(el('p', 'Both boundaries resolved to one assessment. A change cannot be established.', 'assessment-notice'));
  if (!sameScope) overview.append(el('p', 'Stage applicability changed. The two overall values use different scopes, so an overall change is unavailable.', 'assessment-notice'));
  if (sameScope && denominator) {
    overview.append(bar('Overall comparison: retained, gained, lost, remaining beyond both, and unassessed',
      { ...totals, unknown: (eligible - paired) * 10 }, denominator));
  }
  if (comparable && !duplicate) {
    overview.append(el('p', `Net change: ${delta(net)} pp · Stage gains: ${delta(round(totals.gain * scale))} pp · Stage losses: ${delta(-round(totals.loss * scale))} pp`));
  } else if (paired && !duplicate) {
    overview.append(el('p', `Comparable stages (${paired}): ${delta(totals.gain)} pts gained, ${delta(-totals.loss)} pts lost. Overall net change unassessed.`));
  } else if (!duplicate) {
    overview.append(el('p', 'Overall net change unassessed.'));
  }
  overview.append(el('p', actualRemaining === null ? 'Final remaining percentage unassessed.'
    : `Final remaining: ${mark(last)}${actualRemaining}% (includes lost work).`));
  target.append(overview, legend(true));

  const stages = el('div', undefined, 'progress-stages');
  last.stages.forEach((current, i) => {
    const previous = first.stages[i];
    const parts = compare.rows[i];
    const estimate = previous.kind === 'estimated' || current.kind === 'estimated' ? '≈' : '';
    const row = el('section', undefined, 'stage-row');
    row.append(stageHeading(i, parts && !duplicate ? `${estimate}${signed(parts.difference)} pp` : '—'));
    row.append(el('p', `${stageText(previous)} → ${stageText(current)}`));
    if (previous.kind !== 'not-applicable' || current.kind !== 'not-applicable') {
      row.append(bar(parts
        ? `${parts.retained} retained, ${parts.gain} gained, ${parts.loss} lost, ${parts.remaining} remaining of 10 points`
        : 'Stage change unassessed',
        parts ? { retained: parts.retained, gain: parts.gain, loss: parts.loss, remaining: parts.remaining } : { unknown: 10 }, 10));
    }
    row.append(el('p', `Previous basis: ${previous.basis}`), el('p', `Final basis: ${current.basis}`));
    if (previous.approval || current.approval) {
      row.append(el('p', [previous.approval, current.approval].filter(Boolean).join(' · ')));
    }
    stages.append(row);
  });
  target.append(stages);
  recordDetails(target, last);
}

export function mountProgress(panel, data, goals, onSelect) {
  const $ = (selector) => panel.querySelector(selector);
  const software = $('[data-progress-software]');
  const mode = $('[data-progress-mode]');
  const single = $('[data-single-date]');
  const dates = $('[data-historical-dates]');
  const day = $('[data-picked-date]');
  const moments = $('[data-assessment-time]');
  const compare = $('[data-compare-dates]');
  const from = $('[data-from-date]');
  const to = $('[data-to-date]');
  const target = $('[data-progress-result]');
  let history = [];
  let preset = false;

  function option(value, title) {
    const item = el('option', title);
    item.value = value;
    return item;
  }

  function render() {
    target.replaceChildren();
    const comparing = mode.value === 'compare';
    single.hidden = comparing;
    compare.hidden = !comparing;

    if (!comparing) {
      const recorded = history.filter((snapshot) => snapshotDay(snapshot) === day.value);
      const selected = recorded.find(({ assessedAt }) => assessedAt === moments.value) ?? exactDay(history, day.value);
      dates.value = recorded.length ? day.value : '';
      moments.replaceChildren(...recorded.map((record) => option(record.assessedAt, timestamp(record))));
      moments.parentElement.hidden = recorded.length < 2;
      if (!selected) {
        target.append(el('p', 'No Assessment Recorded', 'assessment-notice'));
        return;
      }
      moments.value = selected.assessedAt;
      singleResult(target, selected);
      return;
    }

    if (!from.value || !to.value || from.value > to.value) {
      target.append(el('p', 'Choose a From Date on or before the To Date.', 'assessment-notice'));
      return;
    }
    const first = preset ? earlierForPreset(history, from.value, to.value) : exactDay(history, from.value);
    const last = preset ? latestOnOrBefore(history, to.value) : exactDay(history, to.value);
    if (!first || !last || first.assessedAt > last.assessedAt) {
      target.append(el('p', 'No Assessment Recorded for one or both comparison boundaries.', 'assessment-notice'));
      return;
    }
    const fallback = snapshotDay(first) !== from.value || snapshotDay(last) !== to.value;
    const note = fallback ? `Requested ${from.value} to ${to.value}. The nearest applicable recorded assessments are shown above.` : '';
    comparisonResult(target, first, last, note, first.assessedAt === last.assessedAt);
  }

  software.append(...softwareIds.map((id) => option(id, goals.get(id).title)));
  software.addEventListener('change', () => onSelect(software.value));
  mode.addEventListener('change', render);
  dates.addEventListener('change', () => { if (dates.value) day.value = dates.value; render(); });
  day.addEventListener('change', render);
  moments.addEventListener('change', render);
  for (const input of [from, to]) input.addEventListener('change', () => { preset = false; render(); });

  panel.addEventListener('click', (event) => {
    const action = event.target.closest('button')?.dataset;
    if (action?.recent !== undefined) {
      day.value = shiftDay(indiaDay(), Number(action.recent));
      render();
    }
    if (action?.range !== undefined) {
      to.value = indiaDay();
      from.value = shiftDay(to.value, 1 - Number(action.range));
      preset = true;
      render();
    }
  });

  return {
    select(id, navigate) {
      panel.hidden = !softwareIds.includes(id);
      if (panel.hidden) return;
      software.value = id;
      $('[data-progress-heading]').textContent = `${goals.get(id).title} progress`;
      history = historyFor(data.snapshots, id);
      const days = [...new Set(history.map(snapshotDay))];
      dates.replaceChildren(option('', 'Choose a recorded date'), ...days.map((date) => option(date, date)));
      day.value = days[0] ?? indiaDay();
      from.value = days.at(-1) ?? day.value;
      to.value = day.value;
      mode.value = 'single';
      preset = false;
      render();
      if (navigate) {
        $('[data-progress-heading]').focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start' });
      }
    },
  };
}
