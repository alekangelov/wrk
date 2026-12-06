export interface QueueState {
  order: string[];
  pointer: number;
}

export function current(q: QueueState): string | undefined {
  if (q.order.length === 0) return undefined;
  return q.order[q.pointer % q.order.length];
}

export function advance(q: QueueState): QueueState {
  if (q.order.length === 0) return q;
  return { ...q, pointer: (q.pointer + 1) % q.order.length };
}

export function completed(q: QueueState, templateId: string): QueueState {
  return current(q) === templateId ? advance(q) : q;
}

export function setNext(q: QueueState, templateId: string): QueueState {
  const i = q.order.indexOf(templateId);
  return i < 0 ? q : { ...q, pointer: i };
}
