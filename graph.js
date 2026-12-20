const width = 800;
const height = 846;
const fixed = {
  factory: [58, 28, 684, 92],
  financial: [26, 174, 300, 69],
  marketing: [388, 174, 375, 69],
  b2b: [359, 306, 193, 92],
  b2c: [565, 306, 193, 92],
  workkit: [44, 624, 712, 92],
  public: [22, 778, 342, 68],
  company: [436, 778, 342, 68],
};

function svg(tag, attrs = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}

function path(d, className) {
  return svg('path', { d, class: className });
}

export function mountGraph(scene, data, onSelect, captions) {
  const diagram = document.createElement('div');
  diagram.className = 'diagram-overview';
  const drawing = svg('svg', {
    class: 'diagram-lines', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true',
  });
  drawing.append(
    svg('rect', { x: 8, y: 8, width: 784, height: 402, rx: 32, class: 'factory-field' }),
    path(`M8 ${height} V641 Q8 609 40 609 H760 Q792 609 792 641 V${height} Z`, 'workkit-field'),
  );
  diagram.append(drawing);
  scene.append(diagram);

  const goals = new Map(data.goals.map((goal) => [goal.id, goal]));
  const children = new Map();
  const buttons = new Map();
  let selected;
  for (const goal of data.goals.toSorted((a, b) => a.order - b.order)) {
    if (!children.has(goal.parentId)) children.set(goal.parentId, []);
    children.get(goal.parentId).push(goal);
  }

  function node(goal) {
    const wrapper = document.createElement('div');
    wrapper.className = 'diagram-node';
    wrapper.dataset.goal = goal.id;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'diagram-goal';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', goal.title);
    const label = document.createElement('strong');
    const caption = document.createElement('span');
    label.textContent = goal.title;

    if (goal.id === 'factory') {
      caption.textContent = 'Master Goal';
      button.append(caption, label);
    } else if (goal.id === 'workkit') {
      label.textContent = 'WORKKIT';
      caption.textContent = 'Digital platform';
      button.append(label, caption);
    } else if (['b2b', 'b2c', 'company'].includes(goal.id)) {
      [label.textContent, caption.textContent] = goal.title.split(' — ');
      button.append(label, caption);
    } else {
      button.append(label);
      if (captions.has(goal.id)) {
        const progress = document.createElement('small');
        progress.className = 'software-progress-chip';
        progress.textContent = captions.get(goal.id);
        button.append(progress);
        button.setAttribute('aria-label', `${goal.title}, ${progress.textContent}`);
      }
    }

    button.addEventListener('click', () => onSelect(goal.id));
    wrapper.append(button);
    buttons.set(goal.id, button);
    return wrapper;
  }

  for (const [id, [left, top, w, h]] of Object.entries(fixed)) {
    const goal = goals.get(id);
    if (!goal) continue;
    const wrapper = node(goal);
    Object.assign(wrapper.style, {
      left: `${left / width * 100}%`, top: `${top / height * 100}%`,
      width: `${w / width * 100}%`, height: `${h / height * 100}%`,
    });
    diagram.append(wrapper);
    const parent = fixed[goal.parentId];
    if (!parent || !goals.has(goal.parentId)) continue;
    const [px, py, pw, ph] = parent;
    const color = top < 500 ? 'blue' : 'purple';
    const start = px + pw / 2;
    const end = left + w / 2;
    const middle = (top + py + ph) / 2;
    drawing.append(path(`M${start} ${py + ph} V${middle} H${end} V${top - 10}`, `edge ${color}`),
      path(`M${end - 9} ${top - 14} H${end + 9} L${end} ${top} Z`, `arrow ${color}`));
  }

  const lead = data.connections.find(({ from, to }) => from === 'workkit' && to === 'b2b');
  if (lead && ['workkit', 'b2b', 'b2c'].every((id) => goals.has(id)) &&
      data.connections.some(({ from, to }) => from === 'workkit' && to === 'b2c')) {
    drawing.append(path('M235 624 V482 Q235 462 255 462 H425.5 V435 H401.5 L455.5 398 L509.5 435 H485.5 V462 H631.5 V435 H607.5 L661.5 398 L715.5 435 H691.5 V479 Q691.5 510 660.5 510 H565 V624 Z', 'lead-connection'));
    const label = svg('text', { x: 400, y: 538, class: 'lead-label' });
    const breakAt = lead.label.indexOf('& ');
    const lines = breakAt < 0 ? [lead.label] : [lead.label.slice(0, breakAt + 1), lead.label.slice(breakAt + 2)];
    for (const [index, line] of lines.entries()) {
      const span = svg('tspan', { x: 400, dy: index ? 39 : 0 });
      span.textContent = line;
      label.append(span);
    }
    drawing.append(label);
  }

  function branch(id) {
    const list = document.createElement('ul');
    list.className = 'diagram-branch';
    for (const child of children.get(id) ?? []) {
      if (fixed[child.id]) continue;
      const item = document.createElement('li');
      item.append(node(child));
      const nested = branch(child.id);
      if (nested.childElementCount) item.append(nested);
      list.append(item);
    }
    return list;
  }

  const modules = document.createElement('div');
  modules.className = 'diagram-modules';
  for (const id of ['public', 'company']) {
    const list = branch(id);
    const goal = goals.get(id);
    if (goal) list.setAttribute('aria-label', goal.title);
    modules.append(list);
  }
  scene.append(modules);

  // Preserve a render path for additional goal branches in the JSON.
  for (const id of [null, ...Object.keys(fixed)]) {
    if (id === 'public' || id === 'company') continue;
    const list = branch(id);
    if (!list.childElementCount) continue;
    const group = document.createElement('div');
    group.className = 'diagram-extra';
    if (id && goals.has(id)) {
      const title = document.createElement('p');
      title.textContent = goals.get(id).title;
      group.append(title);
    }
    group.append(list);
    scene.append(group);
  }

  return {
    select(id) {
      buttons.get(selected)?.setAttribute('aria-pressed', 'false');
      buttons.get(id)?.setAttribute('aria-pressed', 'true');
      selected = id;
    },
  };
}
