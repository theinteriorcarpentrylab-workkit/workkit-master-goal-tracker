import {
  stageNamesFor, softwareIds, alignProgress, usesUserStages, userTarget, indiaDay, shiftDay, historyFor, snapshotDay, exactDay,
  latestOnOrBefore, earlierForPreset, compareOverall, round,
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
  return stage.value === null ? 'Unassessed' : `${stage.kind === 'estimated' ? '≈' : ''}${round(stage.value / 10, 3)}/10 pts`;
}

function userSummary(record) {
  if (!usesUserStages(record) || record.uniqueUsers === null) {
    return `Unique users: Unassessed · Target: ${userTarget} · Remaining users: Unassessed`;
  }
  return `Unique users: ${record.uniqueUsers} · Target: ${userTarget} · Remaining users: ${Math.max(0, userTarget - record.uniqueUsers)}`;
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

  const stages = stageList();
  const names = stageNamesFor(record);
  record.stages.forEach((stage, i) => {
    const pieces = stage.kind === 'not-applicable' ? {}
      : stage.value === null ? { unknown: 10 }
      : { gain: round(stage.value / 10, 3), remaining: round(10 - stage.value / 10, 3) };
    const basis = [el('p', stage.basis)];
    if (stage.approval) basis.push(el('p', `Approved exclusion: ${stage.approval}`));
    const metadata = usesUserStages(record) && i === 9 ? [userSummary(record)] : [];
    stages.add(names[i], stageText(stage), bar(stageText(stage), pieces, 10), basis, metadata);
  });
  target.append(stages.container);
  recordDetails(target, record);
}

function stageList() {
  const container = el('div', undefined, 'progress-stages');
  let open;
  let count = 0;

  function setExpanded(stage, expanded) {
    stage.description.hidden = !expanded;
    stage.button.textContent = expanded ? '−' : '+';
    stage.button.setAttribute('aria-expanded', String(expanded));
    stage.button.setAttribute('aria-label', `${expanded ? 'Hide' : 'Show'} ${stage.name} description`);
  }

  return {
    container,
    add(name, score, track, basis, metadata = []) {
      const row = el('section', undefined, 'stage-row');
      const heading = el('div', undefined, 'stage-heading');
      const button = el('button', undefined, 'stage-toggle');
      const description = el('div', undefined, 'stage-description');
      button.type = 'button';
      description.id = `stage-description-${++count}`;
      button.setAttribute('aria-controls', description.id);
      const stage = { name, button, description };
      setExpanded(stage, false);
      button.addEventListener('click', () => {
        const next = open !== stage;
        if (open) setExpanded(open, false);
        open = next ? stage : undefined;
        if (open) setExpanded(open, true);
      });

      heading.append(el('h4', name), el('strong', score), button);
      description.append(...basis);
      row.append(heading, track, ...metadata.map((text) => el('p', text, 'stage-metadata')), description);
      container.append(row);
    },
  };
}

function comparisonResult(target, first, last, resolution, duplicate) {
  const { frameworkChanged, names, before, after } = alignProgress(first, last);
  const compare = compareOverall(before, after);
  const { totals, paired, eligible, comparable, sameScope, denominator, net } = compare;
  const scale = denominator ? 100 / denominator : 0;
  const actualRemaining = last.overall.completion === null ? null : round(100 - last.overall.completion);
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
  if (frameworkChanged) overview.append(el('p', 'The stage weights changed. This view compares shared stages and the average of the original core and feature scores. An overall net change across the two frameworks is unavailable.', 'assessment-notice'));
  if (!sameScope && !frameworkChanged) overview.append(el('p', 'Stage applicability changed. The two overall values use different scopes, so an overall change is unavailable.', 'assessment-notice'));
  if (sameScope && !frameworkChanged && denominator) {
    overview.append(bar('Overall comparison: retained, gained, lost, remaining beyond both, and unassessed',
      { ...totals, unknown: (eligible - paired) * 10 }, denominator));
  }
  if (comparable && !frameworkChanged && !duplicate) {
    overview.append(el('p', `Net change: ${delta(net)} pp · Stage gains: ${delta(round(totals.gain * scale))} pp · Stage losses: ${delta(-round(totals.loss * scale))} pp`));
  } else if (paired && !duplicate) {
    overview.append(el('p', `Comparable stages (${paired}): ${delta(totals.gain)} pts gained, ${delta(-totals.loss)} pts lost. Overall net change unassessed.`));
  } else if (!duplicate) {
    overview.append(el('p', 'Overall net change unassessed.'));
  }
  overview.append(el('p', actualRemaining === null ? 'Final remaining percentage unassessed.'
    : `Final remaining: ${mark(last)}${actualRemaining}% (includes lost work).`));
  target.append(overview, legend(true));

  const stages = stageList();
  after.forEach((current, i) => {
    const previous = before[i];
    const parts = compare.rows[i];
    const estimate = previous.kind === 'estimated' || current.kind === 'estimated' ? '≈' : '';
    const difference = parts && !duplicate ? ` · ${estimate}${signed(parts.difference)} pp` : '';
    const excluded = previous.kind === 'not-applicable' && current.kind === 'not-applicable';
    const label = parts
      ? `${parts.retained} retained, ${parts.gain} gained, ${parts.loss} lost, ${parts.remaining} remaining of 10 points`
      : excluded ? 'Not applicable' : 'Stage change unassessed';
    const track = bar(label, parts ? {
      retained: parts.retained, gain: parts.gain, loss: parts.loss, remaining: parts.remaining,
    } : excluded ? {} : { unknown: 10 }, 10);
    const metadata = [];
    if (i === 9 && usesUserStages(last)) {
      if (usesUserStages(first)) metadata.push(`Previous · ${userSummary(first)}`);
      metadata.push(`Final · ${userSummary(last)}`);
    }
    const basis = [el('p', `Previous basis: ${previous.basis}`), el('p', `Final basis: ${current.basis}`)];
    if (previous.approval || current.approval) {
      basis.push(el('p', [previous.approval, current.approval].filter(Boolean).join(' · ')));
    }
    stages.add(names[i], `${stageText(previous)} → ${stageText(current)}${difference}`, track, basis, metadata);
  });
  target.append(stages.container);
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
  const fromTime = $('[data-from-time]');
  const toTime = $('[data-to-time]');
  const target = $('[data-progress-result]');
  let history = [];
  let preset = false;

  function option(value, title) {
    const item = el('option', title);
    item.value = value;
    return item;
  }

  function selectBoundary(control, date) {
    const records = preset ? [] : history.filter((snapshot) => snapshotDay(snapshot) === date);
    const selection = records.find((record) => record.assessedAt === control.value) ?? records[0];
    control.replaceChildren(...records.map((record) => option(record.assessedAt, timestamp(record))));
    control.parentElement.hidden = records.length < 2;
    if (selection) control.value = selection.assessedAt;
    return selection;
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

    const customFirst = selectBoundary(fromTime, from.value);
    const customLast = selectBoundary(toTime, to.value);

    if (!from.value || !to.value || from.value > to.value) {
      target.append(el('p', 'Choose a From Date on or before the To Date.', 'assessment-notice'));
      return;
    }
    const first = preset ? earlierForPreset(history, from.value, to.value) : customFirst;
    const last = preset ? latestOnOrBefore(history, to.value) : customLast;
    if (first && last && first.assessedAt > last.assessedAt) {
      target.append(el('p', 'Choose a From assessment at or before the To assessment.', 'assessment-notice'));
      return;
    }
    if (!first || !last) {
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
  for (const control of [fromTime, toTime]) control.addEventListener('change', render);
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
    select(id) {
      panel.hidden = !softwareIds.includes(id);
      if (panel.hidden) return null;
      software.value = id;
      const heading = $('[data-progress-heading]');
      heading.textContent = `${goals.get(id).title} progress`;
      history = historyFor(data.snapshots, id);
      const days = [...new Set(history.map(snapshotDay))];
      dates.replaceChildren(option('', 'Choose a recorded date'), ...days.map((date) => option(date, date)));
      day.value = days[0] ?? indiaDay();
      fromTime.replaceChildren();
      toTime.replaceChildren();
      from.value = days.at(-1) ?? day.value;
      to.value = day.value;
      mode.value = 'single';
      preset = false;
      render();
      return heading;
    },
  };
}
