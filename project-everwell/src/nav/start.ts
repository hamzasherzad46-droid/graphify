import { routineById } from '../content/routines';
import type { PlanItem } from '../state/types';
import { go } from './nav';

/** An area routine always goes through its safety check first, wherever it was started from. */
export const startRoutine = (id: string): void => {
  const area = routineById(id)?.area;
  if (area) go('Check', { area });
  else go('Ready', { routine: id });
};

export const startItem = (item: PlanItem): void => {
  if (item.kind === 'move') startRoutine(item.id);
  else if (item.kind === 'game') go('Game', { id: item.id as 'pairs' });
  else go('Guide', { id: item.id });
};
