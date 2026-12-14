/**
 * Declares each Raster Analysis tool: its form fields, defaults, and plain-language method note.
 * Field types: raster, rasters, layer, criterion, expression, select, number, checks, rules, bool.
 */
const STAT = { mean: 'Mean', median: 'Median', sum: 'Sum', min: 'Minimum', max: 'Maximum', majority: 'Majority', minority: 'Minority', variety: 'Variety', range: 'Range', std: 'Standard deviation' };
const stats = (...keys) => keys.map((value) => ({ value, label: STAT[value] }));
export const statLabel = (k) => STAT[k] ?? k;
const ODD = [3, 5, 7, 9, 11].map((n) => ({ value: n, label: `${n} cells` }));

export const CRITERIA = [
  { value: 'nonzero', label: 'is not 0' }, { value: 'gt', label: 'is greater than' }, { value: 'gte', label: 'is at least' }, { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' }, { value: 'eq', label: 'equals' }, { value: 'neq', label: 'does not equal' },
];

/** Widely used NDVI breakpoints; a starting point that should be adapted to the study area. */
const NDVI_RULES = [
  { min: '', max: 0, value: 1, label: 'Water or no vegetation' }, { min: 0, max: 0.2, value: 2, label: 'Bare or very sparse' }, { min: 0.2, max: 0.4, value: 3, label: 'Sparse vegetation' },
  { min: 0.4, max: 0.6, value: 4, label: 'Moderate vegetation' }, { min: 0.6, max: '', value: 5, label: 'Dense vegetation' },
];

export const OPERATIONS = [
  {
    id: 'logical', letter: 'A', group: 'Map Algebra', label: 'AND, OR, XOR, AND NOT',
    about: 'Turns each raster into true or false with the condition you set, then combines them cell by cell. The result is 1 (true) or 0 (false). NoData in either raster gives NoData.',
    fields: [
      { key: 'a', type: 'raster', label: 'Raster A' }, { key: 'critA', type: 'criterion', label: 'Condition for A' },
      { key: 'op', type: 'select', label: 'Operator', options: [{ value: 'and', label: 'A AND B' }, { value: 'or', label: 'A OR B' }, { value: 'xor', label: 'A XOR B (one but not both)' }, { value: 'andnot', label: 'A AND NOT B' }], initial: 'and' },
      { key: 'b', type: 'raster', label: 'Raster B' }, { key: 'critB', type: 'criterion', label: 'Condition for B' },
    ],
  },
  {
    id: 'calculator', letter: 'A', group: 'Map Algebra', label: 'Raster Calculator',
    about: 'Evaluates an expression for every cell. Comparisons return 1 or 0. Division by zero and NoData give NoData. Use con(condition, a, b) for if/else.',
    fields: [{ key: 'rasters', type: 'rasters', label: 'Rasters', min: 1, lettered: true }, { key: 'expression', type: 'expression', label: 'Expression', initial: '' }],
  },
  {
    id: 'cell', letter: 'B', group: 'Statistics', label: 'Cell Statistics',
    about: 'Compares the same cell across several rasters, for example NDVI of several years. Majority and minority return NoData when there is a tie.',
    fields: [{ key: 'rasters', type: 'rasters', label: 'Rasters', min: 2 }, { key: 'stat', type: 'select', label: 'Statistic', options: stats('mean', 'median', 'sum', 'min', 'max', 'majority', 'minority', 'variety'), initial: 'mean' }, { key: 'ignoreNoData', type: 'bool', label: 'Ignore NoData where other rasters have values', initial: true }],
  },
  {
    id: 'focal', letter: 'C', group: 'Statistics', label: 'Focal Statistics',
    about: 'Replaces each cell with a statistic of the window around it. At the raster edge, only cells inside the raster are used.',
    fields: [{ key: 'raster', type: 'raster', label: 'Input raster' }, { key: 'stat', type: 'select', label: 'Statistic', options: stats('mean', 'sum', 'max', 'min'), initial: 'mean' }, { key: 'width', type: 'select', number: true, label: 'Window width', options: ODD, initial: 3 }, { key: 'height', type: 'select', number: true, label: 'Window height', options: ODD, initial: 3 }, { key: 'ignoreNoData', type: 'bool', label: 'Ignore NoData inside the window', initial: true }],
  },
  {
    id: 'zonal', letter: 'D', group: 'Statistics', label: 'Zonal Statistics',
    about: 'Summarises raster values inside each zone, such as NDVI per regency. A cell belongs to the zone that contains its centre. Standard deviation is the population form.',
    fields: [{ key: 'raster', type: 'raster', label: 'Value raster' }, { key: 'zones', type: 'layer', label: 'Zones (polygons or classified raster)', geometry: 'polygon' }, { key: 'stat', type: 'select', label: 'Statistic shown on the map', options: stats('mean', 'sum', 'min', 'max', 'range', 'std'), initial: 'mean' }],
  },
  {
    id: 'distance', letter: 'E', group: 'Distance', label: 'Euclidean Distance',
    about: 'Measures the straight-line distance in metres from every cell to the nearest cell of the target layer. Raster targets use cells above 0.',
    fields: [{ key: 'target', type: 'layer', label: 'Measure distance from', prefer: ['mining_footprint', 'mining_osm'] }, { key: 'reference', type: 'raster', label: 'Output grid', optional: 'Make a new grid over the study area' }, { key: 'cellSize', type: 'number', label: 'Cell size of a new grid (m)', initial: 250, min: 10, when: (v) => !v.reference?.id }, { key: 'maxDistance', type: 'number', label: 'Maximum distance (m)', initial: '', min: 1, optional: true, hint: 'Leave empty for no limit' }],
  },
  {
    id: 'reclass', letter: 'F', group: 'Reclassify', label: 'Reclassification',
    about: 'Assigns a new value to each range. A minimum is included and a maximum is not, except for the highest one. Values outside every range become NoData. The starting classes are common NDVI breakpoints: adjust them to your study area.',
    fields: [{ key: 'raster', type: 'raster', label: 'Input raster', prefer: ['ndvi'] }, { key: 'rules', type: 'rules', label: 'Classes', initial: NDVI_RULES }],
  },
  {
    id: 'point', letter: 'G', group: 'Statistics', label: 'Point Statistics',
    about: 'Summarises raster cells whose centre lies within the chosen radius of each point. The result is a table and a point layer.',
    fields: [{ key: 'raster', type: 'raster', label: 'Value raster' }, { key: 'points', type: 'layer', label: 'Point layer', geometry: 'point', vectorOnly: true }, { key: 'radius', type: 'number', label: 'Radius (m)', initial: 500, min: 1 }, { key: 'stats', type: 'checks', label: 'Statistics', options: stats('mean', 'sum', 'min', 'max', 'median', 'std', 'variety'), initial: ['mean', 'min', 'max'] }],
  },
  {
    id: 'block', letter: 'H', group: 'Statistics', label: 'Block Statistics',
    about: 'Divides the raster into blocks that do not overlap and gives every cell in a block the same statistic. Blocks start at the top-left corner, so the last ones may be smaller.',
    fields: [{ key: 'raster', type: 'raster', label: 'Input raster' }, { key: 'stat', type: 'select', label: 'Statistic', options: stats('mean', 'median', 'sum', 'min', 'max', 'range', 'std', 'majority', 'minority', 'variety'), initial: 'mean' }, { key: 'width', type: 'number', label: 'Block width (cells)', initial: 3, min: 1, integer: true }, { key: 'height', type: 'number', label: 'Block height (cells)', initial: 3, min: 1, integer: true }],
  },
  {
    id: 'cost', letter: 'I', group: 'Distance', label: 'Cost Distance and Backlink',
    about: 'Finds the cheapest accumulated cost from each cell to a source. A step costs its length in metres times the mean cost of the two cells, diagonals included. Cells with cost 0 or below, and NoData, cannot be crossed. The backlink raster gives the direction of the next step towards the source.',
    fields: [{ key: 'raster', type: 'raster', label: 'Cost surface (cost per metre)' }, { key: 'sources', type: 'layer', label: 'Source locations' }, { key: 'maxCost', type: 'number', label: 'Maximum accumulated cost', initial: '', min: 0, optional: true, hint: 'Leave empty for no limit' }],
  },
];
