const width = 800;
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

function createView(viewport, scene) {
  let height = 870;
  let scale = 1;
  let x = 0;
  let y = 0;
  let fitted = true;
  let dragging = false;
  let suppressClick = false;
  const pointers = new Map();
  const toolbar = document.querySelector('.map-tools');

  function clamp(offset, size, available) {
    return size <= available ? (available - size) / 2 : Math.max(available - size, Math.min(0, offset));
  }

  function paint() {
    x = clamp(x, width * scale, viewport.clientWidth);
    y = clamp(y, height * scale, viewport.clientHeight);
    scene.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    toolbar.querySelector('output').textContent = `${Math.round(scale * 100)}%`;
  }

  function fit() {
    fitted = true;
    scale = Math.min(viewport.clientWidth / width, viewport.clientHeight / height, 1.2);
    x = 0;
    y = 0;
    paint();
  }

  function zoom(factor, cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2, dx = 0, dy = 0) {
    fitted = false;
    const next = Math.min(3, Math.max(Math.min(.25, viewport.clientWidth / width, viewport.clientHeight / height), scale * factor));
    x = cx - (cx - x) * next / scale + dx;
    y = cy - (cy - y) * next / scale + dy;
    scale = next;
    paint();
  }

  function pan(dx, dy) {
    fitted = false;
    x += dx;
    y += dy;
    paint();
  }

  toolbar.addEventListener('click', (event) => {
    const action = event.target.closest('button')?.dataset.view;
    if (action === 'fit') fit();
    if (action === 'in') zoom(1.28);
    if (action === 'out') zoom(1 / 1.28);
  });

  viewport.addEventListener('keydown', (event) => {
    const deltas = { ArrowLeft: [42, 0], ArrowRight: [-42, 0], ArrowUp: [0, 42], ArrowDown: [0, -42] };
    if (deltas[event.key]) {
      event.preventDefault();
      pan(...deltas[event.key]);
    }
  });

  const pos = (event) => ({ x: event.clientX, y: event.clientY });
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) {
      dragging = false;
      suppressClick = false;
    }
    pointers.set(event.pointerId, pos(event));
    if (pointers.size === 2) dragging = true;
  });

  viewport.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const current = pos(event);
    if (!dragging && distance(previous, current) < 5) return;
    dragging = true;
    suppressClick = true;
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, current);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];

    if (other) {
      const rect = viewport.getBoundingClientRect();
      const cx = (previous.x + other.x) / 2 - rect.left;
      const cy = (previous.y + other.y) / 2 - rect.top;
      zoom(distance(current, other) / Math.max(1, distance(previous, other)), cx, cy,
        (current.x - previous.x) / 2, (current.y - previous.y) / 2);
    } else {
      pan(current.x - previous.x, current.y - previous.y);
    }
  });

  function release(event) {
    pointers.delete(event.pointerId);
  }
  viewport.addEventListener('pointerup', release);
  viewport.addEventListener('pointercancel', release);
  viewport.addEventListener('pointerleave', (event) => {
    if (!viewport.hasPointerCapture(event.pointerId)) release(event);
  });
  viewport.addEventListener('click', (event) => {
    if (!suppressClick || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick = false;
  }, true);

  const resize = new ResizeObserver(() => fitted ? fit() : paint());
  resize.observe(viewport);

  return {
    fit,
    size(nextHeight, keepFit) {
      height = nextHeight;
      if (keepFit && fitted) fit();
      else paint();
    },
    reveal([left, top, w, h]) {
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const dx = left * scale + x < 0 ? -(left * scale + x) :
        Math.min(0, vw - (left + w) * scale - x);
      const dy = top * scale + y < 0 ? -(top * scale + y) :
        Math.min(0, vh - (top + h) * scale - y);
      if (dx || dy) pan(dx, dy);
    },
  };
}

export function mountGraph(viewport, scene, data, onSelect, captions) {
  const drawing = svg('svg', { class: 'diagram-lines', width, 'aria-hidden': 'true' });
  const nodeLayer = document.createElement('div');
  scene.append(drawing, nodeLayer);
  const view = createView(viewport, scene);
  const expanded = new Set();
  const children = new Map();
  const nodes = new Map();
  const position = new Map();
  let selected;

  for (const goal of data.goals.toSorted((a, b) => a.order - b.order)) {
    if (!children.has(goal.parentId)) children.set(goal.parentId, []);
    children.get(goal.parentId).push(goal);
  }

  for (const goal of data.goals) {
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
    } else if (goal.id === 'b2b' || goal.id === 'b2c') {
      [label.textContent, caption.textContent] = goal.title.split(' — ');
      button.append(label, caption);
    } else {
      if (goal.id === 'company') {
        [label.textContent, caption.textContent] = goal.title.split(' — ');
      }
      if (captions.has(goal.id)) {
        const line = document.createElement('span');
        line.className = 'software-node-line';
        const progress = document.createElement('small');
        progress.textContent = captions.get(goal.id);
        line.append(label, progress);
        button.append(line);
        button.setAttribute('aria-label', `${goal.title}, ${progress.textContent}`);
      } else {
        button.append(label);
        if (caption.textContent) button.append(caption);
      }
    }
    button.addEventListener('click', () => onSelect(goal.id));
    wrapper.append(button);
    wrapper.addEventListener('focusin', (event) => {
      if (event.target.matches(':focus-visible') && position.has(goal.id)) {
        view.reveal(position.get(goal.id));
      }
    });

    let toggle;
    if (children.get(goal.id)?.some((child) => !fixed[child.id])) {
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'diagram-toggle';
      toggle.addEventListener('click', () => {
        if (expanded.has(goal.id)) expanded.delete(goal.id);
        else expanded.add(goal.id);
        layout(false);
        const first = children.get(goal.id).find((child) => !fixed[child.id]);
        if (expanded.has(goal.id) && position.has(first.id)) view.reveal(position.get(first.id));
      });
      wrapper.append(toggle);
    }
    nodes.set(goal.id, { goal, wrapper, button, toggle });
    nodeLayer.append(wrapper);
  }

  function layout(keepFit = true) {
    position.clear();
    for (const [id, box] of Object.entries(fixed)) if (nodes.has(id)) position.set(id, box);

    function placeChildren(id, left, top, w) {
      for (const child of children.get(id) ?? []) {
        if (fixed[child.id]) continue;
        position.set(child.id, [left, top, w, 54]);
        top += 74;
        if (expanded.has(child.id)) top = placeChildren(child.id, left + 18, top, w - 18);
      }
      return top;
    }

    let bottom = 870;
    for (const id of ['public', 'company']) {
      if (expanded.has(id)) bottom = Math.max(bottom, placeChildren(id, fixed[id][0] + 22, 875, 320));
    }
    // Later JSON additions retain a place and their parent link.
    for (const id of expanded) {
      if (fixed[id] && !['public', 'company'].includes(id)) {
        bottom = placeChildren(id, 44, bottom + 12, 712);
      }
    }
    for (const goal of children.get(null) ?? []) {
      if (!fixed[goal.id]) {
        position.set(goal.id, [44, bottom + 12, 712, 54]);
        bottom += 86;
        if (expanded.has(goal.id)) bottom = placeChildren(goal.id, 66, bottom, 690);
      }
    }

    scene.style.height = `${bottom}px`;
    drawing.setAttribute('height', bottom);
    drawing.replaceChildren(
      svg('rect', { x: 8, y: 8, width: 784, height: 402, rx: 32, class: 'factory-field' }),
      svg('rect', { x: 8, y: 609, width: 784, height: bottom - 617, rx: 32, class: 'workkit-field' }),
    );

    for (const { goal, wrapper, toggle } of nodes.values()) {
      const box = position.get(goal.id);
      wrapper.hidden = !box;
      if (!box) continue;
      const [left, top, w, h] = box;
      Object.assign(wrapper.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
      if (toggle) {
        const open = expanded.has(goal.id);
        toggle.textContent = open ? '−' : '+';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${goal.title}`);
      }

      const parent = position.get(goal.parentId);
      if (!parent) continue;
      const [px, py, pw, ph] = parent;
      const color = top < 500 ? 'blue' : 'purple';
      const start = px + pw / 2;
      const end = left + w / 2;
      if (fixed[goal.id]) {
        const middle = (top + py + ph) / 2;
        drawing.append(path(`M${start} ${py + ph} V${middle} H${end} V${top - 10}`, `edge ${color}`),
          path(`M${end - 9} ${top - 14} H${end + 9} L${end} ${top} Z`, `arrow ${color}`));
      } else {
        drawing.append(path(`M${px + 10} ${py + ph} V${top + h / 2} H${left}`, 'edge purple'));
      }
    }

    const lead = data.connections.find(({ from, to }) => from === 'workkit' && to === 'b2b');
    if (lead && position.has('workkit') && position.has('b2b') &&
        data.connections.some(({ from, to }) => from === 'workkit' && to === 'b2c') && position.has('b2c')) {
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
    view.size(bottom, keepFit);
  }

  layout();
  return {
    select(id) {
      const state = nodes.get(id);
      if (!state) return;
      if (state.wrapper.hidden) {
        for (let parent = state.goal.parentId; parent; parent = nodes.get(parent)?.goal.parentId) expanded.add(parent);
        layout(false);
      }
      nodes.get(selected)?.button.setAttribute('aria-pressed', 'false');
      state.button.setAttribute('aria-pressed', 'true');
      selected = id;
    },
  };
}
