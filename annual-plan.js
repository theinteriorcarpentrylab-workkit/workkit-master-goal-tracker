const chart = document.querySelector('#annual-plan-chart');
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function monthName(year, month) {
  return monthFormat.format(Date.UTC(year, month - 1, 1));
}

function metric(task, value, isActual = false) {
  const label = isActual ? 'Actual' : 'Target';
  const display = task.unit === 'percent' ? `${numberFormat.format(value)}%` : numberFormat.format(value);
  const text = value === null ? (isActual ? 'Not Assessed' : '—') : display;
  const group = element('div', isActual ? 'plan-metric plan-metric-actual' : 'plan-metric');
  const amount = element('span', 'plan-metric-value', text);
  amount.prepend(element('span', 'plan-sr-only', value === null && !isActual ? 'Target unassigned ' : `${label} `));
  group.append(amount);

  const scale = task.unit === 'percent' ? 100 : task.annualTarget;
  if (value !== null && scale > 0) {
    const track = element('div', 'plan-track');
    const fill = element('div', 'plan-fill');
    fill.style.width = `${Math.min(value / scale, 1) * 100}%`;
    track.setAttribute('aria-hidden', 'true');
    track.append(fill);
    group.append(track);
  }
  return group;
}

function buildTable({ year, phases, tasks }) {
  const table = element('table', 'plan-table');
  table.style.setProperty('--task-count', tasks.length);
  const caption = element('caption', 'plan-sr-only', `${year} monthly targets and verified achievements`);
  const columns = element('colgroup');
  columns.append(element('col', 'plan-month-column'));
  const taskColumns = element('col', 'plan-task-column');
  taskColumns.span = tasks.length;
  columns.append(taskColumns);
  const head = table.createTHead().insertRow();
  const monthHead = element('th', 'plan-month', 'Month');
  monthHead.scope = 'col';
  head.append(monthHead);
  for (const task of tasks) {
    const heading = element('th', 'plan-task', task.name);
    heading.scope = 'col';
    heading.title = task.description;
    head.append(heading);
  }

  const body = table.createTBody();
  for (const [phaseIndex, phase] of phases.entries()) {
    for (let month = phase.startMonth; month <= phase.endMonth; month += 1) {
      const row = body.insertRow();
      row.dataset.phase = String(phaseIndex + 1);
      const heading = element('th', 'plan-month', monthName(year, month));
      heading.scope = 'row';
      row.append(heading);
      for (const task of tasks) {
        const cell = row.insertCell();
        cell.append(metric(task, task.monthlyTargets[month - 1]), metric(task, task.verifiedActuals[month - 1], true));
      }
    }
  }
  table.prepend(caption, columns);
  return table;
}

function mountCarousel(viewport, table, count, previous, next, range) {
  const month = table.querySelector('.plan-month');
  const task = table.querySelector('.plan-task');
  function dimensions() {
    return {
      step: task.getBoundingClientRect().width,
      available: viewport.clientWidth - month.getBoundingClientRect().width,
    };
  }
  function update() {
    const { step, available } = dimensions();
    if (!step || available <= 0) return;
    const offset = viewport.scrollLeft;
    const first = Math.min(count, Math.floor((offset + 1) / step) + 1);
    const last = Math.max(first, Math.min(count, Math.ceil((offset + available - 1) / step)));
    const text = `Tasks ${first}–${last} of ${count}`;
    if (range.textContent !== text) range.textContent = text;
    previous.disabled = offset <= 1;
    next.disabled = offset >= viewport.scrollWidth - viewport.clientWidth - 1;
  }
  function move(direction) {
    const { step, available } = dimensions();
    const visibleCount = Math.max(1, Math.floor((available + 1) / step));
    const current = Math.round(viewport.scrollLeft / step);
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    viewport.scrollTo({ left: (current + direction * visibleCount) * step, behavior });
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  viewport.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(viewport);
  update();
}

function render(plan) {
  const phases = element('ul', 'plan-phases');
  for (const [index, phase] of plan.phases.entries()) {
    const card = element('li', 'plan-phase');
    const label = `Phase ${String(index + 1).padStart(2, '0')} · ${monthName(plan.year, phase.startMonth)}–${monthName(plan.year, phase.endMonth)}`;
    card.append(element('span', 'plan-phase-label', label), element('strong', '', phase.title));
    phases.append(card);
  }

  const legend = element('ul', 'plan-legend');
  for (const [label, style] of [['Planned target', 'plan-key-target'], ['Verified actual', 'plan-key-actual']]) {
    const item = element('li', '');
    item.append(element('span', style), document.createTextNode(label));
    legend.append(item);
  }

  const controls = element('div', 'plan-controls');
  const previous = element('button', '', '‹ Previous');
  const next = element('button', '', 'Next ›');
  for (const button of [previous, next]) {
    button.type = 'button';
    button.setAttribute('aria-controls', 'plan-carousel');
  }
  const range = element('span', 'plan-range');
  range.setAttribute('aria-live', 'polite');
  controls.append(previous, range, next);

  const viewport = element('div', 'plan-carousel');
  viewport.id = 'plan-carousel';
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'Monthly plan. Swipe or use the arrow keys to view tasks.');
  const table = buildTable(plan);
  viewport.append(table);
  chart.replaceChildren(phases, legend, controls, viewport);
  mountCarousel(viewport, table, plan.tasks.length, previous, next, range);
}

try {
  const response = await fetch('./data/annual-plan-2027.json');
  if (!response.ok) throw new Error('Annual plan unavailable');
  render(await response.json());
} catch {
  const message = element('p', '', 'The annual plan could not load. Reload the page to try again.');
  message.setAttribute('role', 'status');
  chart.replaceChildren(message);
} finally {
  chart.setAttribute('aria-busy', 'false');
}
