import { Transaction, TransactionType } from '../types';

const STORAGE_KEY = 'inventory_transactions';

const normalizeString = (v: any): string => (v === null || v === undefined ? '' : String(v)).trim();

const isValidType = (t: any): t is TransactionType => t === 'IN' || t === 'OUT' || t === 'RETURN_IN';

const sanitizeTransactions = (data: any): Transaction[] => {
  if (!Array.isArray(data)) return [];

  return data
    .map((t) => {
      const id = normalizeString(t.id) || crypto.randomUUID();
      const date = normalizeString(t.date);
      const type = t.type;
      const itemId = normalizeString(t.itemId);
      const size = normalizeString(t.size);
      const note = normalizeString(t.note);
      const quantity = Number(t.quantity);

      return { id, date, type, itemId, size, note, quantity };
    })
    .filter((t) => t.date && isValidType(t.type) && t.itemId && t.size && Number.isFinite(t.quantity) && t.quantity > 0)
    .map((t) => ({ ...t, type: t.type as TransactionType }));
};

export const saveTransactions = (transactions: Transaction[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (error) {
    console.error('Failed to save transactions', error);
  }
};

export const loadTransactions = (): Transaction[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeTransactions(parsed);
  } catch (error) {
    console.error('Failed to load transactions', error);
    return [];
  }
};
