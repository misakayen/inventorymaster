import * as XLSX from 'xlsx';
import { Transaction, TransactionType } from '../types';

const normalizeString = (v: any): string => (v === null || v === undefined ? '' : String(v)).trim();

const isValidType = (t: any): t is TransactionType => t === 'IN' || t === 'OUT' || t === 'RETURN_IN';

export const exportToExcel = (transactions: Transaction[], filename: string) => {
  const ws = XLSX.utils.json_to_sheet(transactions);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
  XLSX.writeFile(wb, `${filename}.xlsx`);
};

export const importFromExcel = (file: File): Promise<Transaction[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<any>(sheet);

        // Normalize + validate
        const processed = jsonData
          .map((row) => {
            const date = normalizeString(row.date);
            const type = normalizeString(row.type);
            const itemId = normalizeString(row.itemId);
            const size = normalizeString(row.size);
            const note = normalizeString(row.note);
            const quantity = Number(row.quantity);
            const id = normalizeString(row.id) || crypto.randomUUID();

            return {
              id,
              date,
              type,
              itemId,
              size,
              quantity,
              note,
            };
          })
          .filter((t) => t.date && isValidType(t.type) && t.itemId && t.size && Number.isFinite(t.quantity) && t.quantity > 0)
          .map((t) => ({
            ...t,
            type: t.type as TransactionType,
          })) as Transaction[];

        resolve(processed);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsBinaryString(file);
  });
};
