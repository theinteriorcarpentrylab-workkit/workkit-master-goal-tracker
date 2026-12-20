export const stageNames = [
  'Planning & Architecture', 'UI / UX Design', 'Core Development', 'Feature Development',
  'Database & Security', 'Testing & Debugging', 'Final Build', 'Website Live',
  'Google Play Store Live', 'PhonePe Indus Appstore Live',
];

export const publicSoftwareIds = [
  'billing', 'design', 'communication', 'labour', 'cutting', 'purchase',
];

export const softwareIds = [...publicSoftwareIds, 'website-studio', 'billing-studio'];
export const publicStageNames = [
  ...stageNames.slice(0, 2), 'Core Development & Feature Integration',
  ...stageNames.slice(4), 'First 100 Users',
];
export const userTarget = 100;
export const usersVersion = 'public-users-v2';
export const usesUserStages = (record) => record.stageVersion === usersVersion;
export const stageNamesFor = (record) => usesUserStages(record) ? publicStageNames : stageNames;
export const round = (value, digits = 2) => {
  const scale = 10 ** digits;
  return Math.round((value + Number.EPSILON) * scale) / scale;
};

export function stageValueForUsers(uniqueUsers) {
  return uniqueUsers === null ? null : Math.min(uniqueUsers, userTarget);
}

export function mapLegacyPublicStages(stages) {
  const [planning, design, core, features, ...rest] = stages;
  const bothAssessed = Number.isFinite(core.value) && Number.isFinite(features.value);
  const merged = {
    kind: bothAssessed ? (core.kind === 'estimated' || features.kind === 'estimated' ? 'estimated' : 'assessed') : 'unassessed',
    value: bothAssessed ? round((core.value + features.value) / 2) : null,
    basis: `${bothAssessed ? 'Average of the two original assessments.' : 'Both original stages must be assessed to calculate an average.'} Core: ${core.basis} Features: ${features.basis}`,
  };
  return [planning, design, merged, ...rest, {
    kind: 'unassessed',
    value: null,
    basis: 'The previous framework did not record a verified unique-user count.',
  }];
}

export function alignProgress(first, last) {
  const frameworkChanged = usesUserStages(first) !== usesUserStages(last);
  const names = frameworkChanged ? publicStageNames : stageNamesFor(last);
  const align = (record) => frameworkChanged && !usesUserStages(record)
    ? mapLegacyPublicStages(record.stages) : record.stages;
  return { frameworkChanged, names, before: align(first), after: align(last) };
}

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function indiaDay(time = new Date()) {
  const parts = Object.fromEntries(dayFormat.formatToParts(time).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function historyFor(snapshots, softwareId) {
  return snapshots.filter((record) => record.softwareId === softwareId)
    .sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
}

export const snapshotDay = (snapshot) => snapshot.assessedAt.slice(0, 10);
export const exactDay = (history, day) => history.find((snapshot) => snapshotDay(snapshot) === day);

export function latestOnOrBefore(history, requestedDay) {
  return history.find((snapshot) => snapshotDay(snapshot) <= requestedDay);
}

export function earlierForPreset(history, start, end) {
  return latestOnOrBefore(history, start) ??
    [...history].reverse().find((snapshot) => snapshotDay(snapshot) >= start && snapshotDay(snapshot) <= end);
}

export function summarize(stages) {
  const included = stages.filter(({ kind }) => kind !== 'not-applicable');
  const assessed = included.filter(({ value }) => Number.isFinite(value));
  const assessedPoints = round(assessed.reduce((total, { value }) => total + value / 10, 0));
  const availablePoints = included.length * 10;
  return {
    assessedPoints,
    availablePoints,
    assessedStages: assessed.length,
    completion: availablePoints && assessed.length === included.length
      ? round(100 * assessedPoints / availablePoints)
      : null,
  };
}

export function compareStage(previous, current) {
  if (previous.kind === 'not-applicable' || current.kind === 'not-applicable' ||
      !Number.isFinite(previous.value) || !Number.isFinite(current.value)) return null;

  const before = previous.value / 10;
  const after = current.value / 10;
  return {
    retained: round(Math.min(before, after), 3),
    gain: round(Math.max(0, after - before), 3),
    loss: round(Math.max(0, before - after), 3),
    remaining: round(10 - Math.max(before, after), 3),
    difference: round(after - before, 3),
  };
}

export function compareOverall(previous, current) {
  const sameScope = previous.every(({ kind }, i) =>
    (kind === 'not-applicable') === (current[i].kind === 'not-applicable'));
  const rows = previous.map((stage, i) => compareStage(stage, current[i]));
  const paired = rows.filter(Boolean);
  const totals = ['retained', 'gain', 'loss', 'remaining'].reduce((result, key) => ({
    ...result, [key]: round(paired.reduce((sum, row) => sum + row[key], 0), 3),
  }), {});
  const oldOverall = summarize(previous);
  const newOverall = summarize(current);
  const eligible = newOverall.availablePoints / 10;
  const comparable = sameScope && eligible > 0 && paired.length === eligible;
  return {
    rows, totals, sameScope, comparable, paired: paired.length, eligible,
    before: oldOverall.completion, after: newOverall.completion,
    net: comparable ? round(100 * (totals.gain - totals.loss) / newOverall.availablePoints) : null,
    actualRemaining: newOverall.completion === null ? null : round(100 - newOverall.completion),
    denominator: newOverall.availablePoints,
  };
}
