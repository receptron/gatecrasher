export type CellRef = { role: string; entity: string; action: string };

export const cellKey = (cell: CellRef): string => `${cell.role}/${cell.entity}/${cell.action}`;
