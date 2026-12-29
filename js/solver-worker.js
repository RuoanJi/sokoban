import { parseLevel } from './engine.js';
import { solveState } from './solver.js';

onmessage = ({ data }) => {
  const level = parseLevel(data.rows);
  const result = solveState(level, data.boxes, data.player, { weight: 3, maxNodes: 600_000 });
  postMessage({ id: data.id, status: result.status, moves: result.moves });
};
