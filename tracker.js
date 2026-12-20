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
const connectionsPanel = document.querySelector('#relationships');
const message = document.querySelector('#message');
const mobileLayout = matchMedia('(max-width: 67.99rem)');
const nodeButtons = new Map();
const branches = new Map();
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

function setExpanded(branch, expanded) {
  branch.tree.hidden = !expanded;
  branch.toggle.setAttribute('aria-expanded', String(expanded));
  branch.toggle.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Expand'} ${branch.title}`);
}

function calendarDate(date) {
  return dateFormat.format(new Date(date + 'T00:00:00Z'));
}

function render(data) {
  document.querySelector('#organization').textContent = data.organization;
  document.querySelector('#updated').textContent = `Last updated ${calendarDate(data.updatedOn)}`;
  document.querySelector('#market').textContent = `First target market · ${data.firstTargetMarket}`;

  const byId = new Map(data.goals.map((goal) => [goal.id, goal]));
  const byParent = Map.groupBy(data.goals.toSorted((a, b) => a.order - b.order), (goal) => goal.parentId);
  const roots = byParent.get(null);
  let selectedId;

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
    for (let parent = goal.parentId; parent !== null; parent = byId.get(parent).parentId) {
      const branch = branches.get(parent);
      setExpanded(branch, true);
    }
    nodeButtons.get(selectedId)?.setAttribute('aria-pressed', 'false');
    nodeButtons.get(id).setAttribute('aria-pressed', 'true');
    selectedId = id;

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
    detailsPanel.scrollTop = 0;
    if (navigate && mobileLayout.matches) {
      heading.focus({ preventScroll: true });
      detailsPanel.scrollIntoView({ block: 'start' });
    }
  }

  function treeItem(goal) {
    const li = element('li');
    const row = element('div', undefined, 'node-row');
    const button = makeButton(undefined, 'node');
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => select(goal.id, true));
    const progress = goal.progress === null ? '' : ` · ${goal.progress}%`;
    const state = element('span', statusLabels[goal.status] + progress, 'node-status');
    state.dataset.status = goal.status;
    button.append(element('span', goal.title, 'node-title'), state);
    nodeButtons.set(goal.id, button);
    li.append(row);
    row.append(button);

    const children = byParent.get(goal.id);
    if (children?.length) {
      const tree = element('ul', undefined, 'branch');
      tree.id = `branch-${goal.id}`;
      const toggle = makeButton(undefined, 'toggle');
      const icon = element('span', '⌄');
      icon.setAttribute('aria-hidden', 'true');
      toggle.append(icon);
      toggle.setAttribute('aria-controls', tree.id);
      const branch = { tree, toggle, title: goal.title };
      branches.set(goal.id, branch);
      setExpanded(branch, true);
      toggle.addEventListener('click', () => setExpanded(branch, tree.hidden));
      row.append(toggle);
      tree.append(...children.map(treeItem));
      li.append(tree);
    }
    return li;
  }

  for (const root of roots) {
    const ul = element('ul', undefined, 'tree');
    ul.append(treeItem(root));
    graph.append(ul);
  }
  select(roots[0].id);
  if (data.connections.length) {
    document.querySelector('#connections').append(connectionList(data.connections));
    connectionsPanel.hidden = false;
  }
  document.querySelector('.jump-link').hidden = false;
  message.hidden = true;
}

try {
  const response = await fetch('./data/goals.json');
  if (!response.ok) throw new Error('Unable to load goal data');
  render(await response.json());
} catch {
  message.textContent = 'The goal map could not load. Reload the page or contact the tracker owner.';
}
