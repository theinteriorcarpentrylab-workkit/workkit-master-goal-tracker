import { mountGraph } from './graph.js';
import { mountProgress } from './progress-view.js';
import { historyFor, round, softwareIds } from './progress-model.js';

const statusLabels = {
  unassessed: 'Unassessed',
  pending: 'Pending',
  ongoing: 'Ongoing',
  completed: 'Completed',
  blocked: 'Blocked',
};
const detailFields = [
  ['objectives', 'Objectives'],
  ['strategy', 'Strategy'],
  ['completedWork', 'Completed work'],
  ['pendingWork', 'Pending work'],
  ['milestones', 'Milestones'],
  ['blockers', 'Blockers'],
];

const graph = document.querySelector('#graph');
const detailsPanel = document.querySelector('#goal-details');
const details = document.querySelector('#details');
const message = document.querySelector('#message');
const stickyMap = document.querySelector('#sticky-map');
const nextActions = document.querySelector('.jump-link');

function navigateTo(target) {
  target.focus({ preventScroll: true });
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
  const top = target.getBoundingClientRect().top + window.scrollY - margin;
  window.scrollTo({ top, behavior });
}

stickyMap.addEventListener('click', () => navigateTo(document.querySelector('#organization')));
document.querySelector('#open-annual-plan').addEventListener('click', () => {
  navigateTo(document.querySelector('#annual-plan-heading'));
});
nextActions.addEventListener('click', (event) => {
  event.preventDefault();
  const target = document.querySelector('#next-actions h3');
  if (!target) return;
  target.tabIndex = -1;
  navigateTo(target);
});

const mapObserver = new IntersectionObserver(([entry]) => {
  stickyMap.hidden = entry.isIntersecting || entry.boundingClientRect.bottom > 0;
});
mapObserver.observe(graph);
const dateFormat = new Intl.DateTimeFormat('en', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function makeButton(text, className) {
  const button = element('button', text, className);
  button.type = 'button';
  return button;
}

function addSection(title, content, className) {
  const section = element('section', undefined, `detail-section ${className ?? ''}`.trim());
  if (className === 'next-actions') section.id = 'next-actions';
  section.append(element('h3', title), content);
  details.append(section);
}

function list(items, render = (item) => item) {
  const ul = element('ul');
  for (const item of items) {
    const li = element('li');
    li.append(render(item));
    ul.append(li);
  }
  return ul;
}

function calendarDate(date) {
  return dateFormat.format(new Date(date + 'T00:00:00Z'));
}

function render(data, progressData) {
  const organization = document.querySelector('#organization');
  const [brand, suffix] = data.organization.split(/ (?=Consultancy Services$)/);
  organization.replaceChildren(element('span', brand));
  if (suffix) organization.append(element('span', suffix, 'organization-suffix'));
  document.querySelector('#updated').textContent = `Last updated ${calendarDate(data.updatedOn)}`;
  document.querySelector('#market').textContent = `First target market · ${data.firstTargetMarket}`;

  const byId = new Map(data.goals.map((goal) => [goal.id, goal]));
  const captions = new Map(softwareIds.map((id) => {
    const latest = historyFor(progressData.snapshots, id)[0];
    if (!latest || !latest.overall.assessedStages) return [id, 'Unassessed'];
    const prefix = latest.stages.some(({ kind }) => kind === 'estimated') ? '≈' : '';
    const { completion, assessedPoints, availablePoints } = latest.overall;
    const value = completion ?? round(100 * assessedPoints / availablePoints);
    return [id, `${prefix}${value}%${completion === null ? ' recorded' : ''}`];
  }));
  const diagram = mountGraph(graph, data, (id) => select(id, true), captions);
  const progress = mountProgress(document.querySelector('#software-progress'), progressData, byId, (id) => select(id, true));

  function goalButton(id) {
    const button = makeButton(byId.get(id).title, 'connection-node');
    button.addEventListener('click', () => select(id, true));
    return button;
  }

  function connectionRow({ from, to, label }) {
    const row = element('li', undefined, 'connection');
    const labelText = element('span', `→ ${label} →`, 'connection-arrow');
    row.append(goalButton(from), labelText, goalButton(to));
    return row;
  }

  function connectionList(connections) {
    const ul = element('ul', undefined, 'connections-list');
    ul.append(...connections.map(connectionRow));
    return ul;
  }

  function select(id, navigate = false) {
    const goal = byId.get(id);
    diagram.select(id);

    const heading = element('h2', goal.title);
    heading.id = 'detail-heading';
    heading.tabIndex = -1;
    const badge = element('span', statusLabels[goal.status], 'status-chip');
    badge.dataset.status = goal.status;
    const progressLabel = goal.progress === null ? 'Progress unassessed' : `${goal.progress}% complete`;
    const status = element('div', undefined, 'detail-status');
    status.append(badge, element('span', progressLabel, 'progress-label'));
    details.replaceChildren(heading, element('p', goal.description, 'detail-summary'), status);
    if (goal.progress !== null) {
      const meter = element('progress');
      meter.max = 100;
      meter.value = goal.progress;
      meter.setAttribute('aria-label', progressLabel);
      details.append(meter);
    }
    details.append(element('p', `Last updated ${calendarDate(goal.updatedOn)}`, 'detail-date'));
    addSection('Next Actions', goal.nextActions?.length
      ? list(goal.nextActions)
      : element('p', 'No next actions recorded.'), 'next-actions');
    for (const [key, title] of [['target', 'Target'], ['currentAchievement', 'Current achievement']]) {
      if (goal[key] !== undefined && goal[key] !== null) addSection(title, element('p', String(goal[key])));
    }
    for (const [key, title] of detailFields) {
      if (goal[key]?.length) addSection(title, list(goal[key]));
    }
    if (goal.dependencies?.length) addSection('Dependencies', list(goal.dependencies, goalButton));
    if (goal.references?.length) {
      addSection('References', list(goal.references, ({ title, url }) => {
        const anchor = element('a', title);
        anchor.href = url;
        return anchor;
      }));
    }
    if (goal.history?.length) addSection('Update history', list(goal.history, ({ date, note }) => `${calendarDate(date)} — ${note}`));
    const related = data.connections.filter(({ from, to }) => from === id || to === id);
    if (related.length) addSection('Business connections', connectionList(related));

    detailsPanel.hidden = false;
    const progressHeading = progress.select(id);
    nextActions.hidden = Boolean(progressHeading);
    if (navigate) navigateTo(progressHeading ?? heading);
  }

  select(data.goals.find((goal) => goal.id === 'factory')?.id ?? data.goals[0].id);
  message.hidden = true;
}

try {
  const responses = await Promise.all(['./data/goals.json', './data/progress.json'].map((url) => fetch(url)));
  if (responses.some((response) => !response.ok)) throw new Error('Unable to load tracker data');
  render(...await Promise.all(responses.map((response) => response.json())));
} catch {
  message.textContent = 'The goal map could not load. Reload the page or contact the tracker owner.';
}
