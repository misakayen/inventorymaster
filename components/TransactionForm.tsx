import React, { useState, useEffect, useMemo } from 'react';
import { Transaction, TransactionType } from '../types';
import { PlusCircle, MinusCircle, RotateCcw, Pencil, X } from 'lucide-react';

interface InventoryItem {
  itemId: string;
  size: string;
  stock: number;
}

interface Props {
  onAdd: (t: Omit<Transaction, 'id'>) => void;
  onUpdate: (t: Transaction) => void;
  onCancelEdit: () => void;
  defaultType?: TransactionType;
  onTypeChange?: (type: TransactionType) => void;
  selectedYear: number;
  selectedMonth: number;
  inventoryStatus?: InventoryItem[];
  editingTransaction?: Transaction | null;
}

const TransactionForm: React.FC<Props> = ({ 
  onAdd, 
  onUpdate,
  onCancelEdit,
  defaultType = 'IN', 
  onTypeChange,
  selectedYear,
  selectedMonth,
  inventoryStatus = [],
  editingTransaction
}) => {
  // Helper to determine initial date
  const getInitialDate = (year: number, month: number) => {
    const today = new Date();
    // If selected filter matches current real-time month/year, use today
    if (year === today.getFullYear() && month === (today.getMonth() + 1)) {
      return today.toISOString().split('T')[0];
    }
    // Otherwise default to the 1st of that month
    const m = month.toString().padStart(2, '0');
    return `${year}-${m}-01`;
  };

  const [formData, setFormData] = useState({
    id: '',
    date: getInitialDate(selectedYear, selectedMonth),
    type: defaultType,
    itemId: '',
    size: '',
    quantity: 1,
    note: ''
  });

  const [showSuggestions, setShowSuggestions] = useState(false);
  const isEditing = !!editingTransaction;
  
  // Sync date when global filter changes (only if not editing)
  useEffect(() => {
    if (!isEditing) {
      setFormData(prev => ({
        ...prev,
        date: getInitialDate(selectedYear, selectedMonth)
      }));
    }
  }, [selectedYear, selectedMonth, isEditing]);

  // Handle Loading Data for Editing
  useEffect(() => {
    if (editingTransaction) {
      setFormData({
        id: editingTransaction.id,
        date: editingTransaction.date,
        type: editingTransaction.type,
        itemId: editingTransaction.itemId,
        size: editingTransaction.size,
        quantity: editingTransaction.quantity,
        note: editingTransaction.note
      });
      // Scroll to form top (optional)
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      // Reset form if editing is cancelled or cleared
      setFormData({
        id: '',
        date: getInitialDate(selectedYear, selectedMonth),
        type: defaultType,
        itemId: '',
        size: '',
        quantity: 1,
        note: ''
      });
    }
  }, [editingTransaction, defaultType]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (isEditing && formData.id) {
      onUpdate({
        id: formData.id,
        date: formData.date,
        type: formData.type as TransactionType,
        itemId: formData.itemId,
        size: formData.size,
        quantity: Number(formData.quantity),
        note: formData.note
      });
    } else {
      onAdd({
        date: formData.date,
        type: formData.type as TransactionType,
        itemId: formData.itemId,
        size: formData.size,
        quantity: Number(formData.quantity),
        note: formData.note
      });
    }

    if (!isEditing) {
      // Reset fields except date and type if adding new
      setFormData(prev => ({ ...prev, itemId: '', size: '', quantity: 1, note: '' }));
    }
    setShowSuggestions(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    setFormData(prev => {
      const updates = { ...prev, [name]: value };
      
      // Reset logic moved here from useEffect to avoid conflict with initial data loading
      if (name === 'type') {
        updates.itemId = '';
        updates.size = '';
        updates.quantity = 1;
        updates.note = '';
      }

      // If ItemId changes in Select Mode, reset Size
      if (name === 'itemId' && (prev.type === 'OUT' || prev.type === 'RETURN_IN')) {
        updates.size = ''; 
      }
      return updates;
    });

    if (name === 'type' && onTypeChange) {
      onTypeChange(value as TransactionType);
    }

    // Show suggestions for IN only (since OUT/RETURN_IN uses dropdowns now)
    if (name === 'itemId' && (formData.type === 'IN') && !isEditing) {
      // In edit mode we might not want to pop suggestions immediately or logic varies
      setShowSuggestions(true);
    } else if (name === 'itemId' && formData.type === 'IN') {
      setShowSuggestions(true);
    }
  };

  // --- Logic for Dropdowns/Autocomplete ---

  // Determine if the current mode requires selecting from existing stock
  const isStockSelectionMode = formData.type === 'OUT' || formData.type === 'RETURN_IN';
  
  // 1. Get unique Item IDs
  const allExistingItemIds = useMemo(() => {
    const ids = new Set(inventoryStatus.map(i => i.itemId));
    // If we are editing, we must ensure the current ItemID is in the list even if stock is 0 (edge case)
    // But stockStatus filters > 0. For editing, we might need to be lenient?
    // For now, assume if you edit a record, you are adjusting it. 
    return Array.from(ids).sort();
  }, [inventoryStatus]);

  // 2. Filter logic for Autocomplete in IN mode
  const filteredSuggestions = useMemo(() => {
    if (formData.type !== 'IN' || !formData.itemId) return [];
    
    const lowerInput = formData.itemId.toLowerCase();
    return allExistingItemIds.filter(id => 
      id.toLowerCase().includes(lowerInput) && 
      id !== formData.itemId
    );
  }, [allExistingItemIds, formData.itemId, formData.type]);

  // 3. Get available sizes
  const availableSizes = useMemo(() => {
    if (!formData.itemId) return [];
    const sizes = inventoryStatus
      .filter(i => i.itemId === formData.itemId)
      .map(i => ({ size: i.size, stock: i.stock }))
      .sort((a, b) => a.size.localeCompare(b.size));
    
    // If editing, and we have a size set that might currently have 0 stock (because this transaction took it?),
    // we should ideally allow it. 
    // However, simplicity: show what's currently in `inventoryStatus`.
    return sizes;
  }, [inventoryStatus, formData.itemId]);

  // 4. Calculate Max Quantity
  const maxQuantity = useMemo(() => {
    if (isStockSelectionMode) {
      const item = inventoryStatus.find(i => i.itemId === formData.itemId && i.size === formData.size);
      let stock = item ? item.stock : 0;
      
      // If editing, we need to "add back" the current transaction's quantity to the available stock
      // so the user can select it again (or increase it up to true limit).
      if (isEditing && editingTransaction) {
        // Only if we haven't changed the item/size from the original yet
        if (editingTransaction.itemId === formData.itemId && editingTransaction.size === formData.size) {
           stock += editingTransaction.quantity;
        }
      }
      return stock > 0 ? stock : 1;
    }
    return 20;
  }, [isStockSelectionMode, inventoryStatus, formData.itemId, formData.size, isEditing, editingTransaction]);

  const quantityOptions = useMemo(() => {
    const safeMax = Math.max(1, maxQuantity);
    return Array.from({ length: safeMax }, (_, i) => i + 1);
  }, [maxQuantity]);

  // Ensure selected quantity is valid when maxQuantity changes
  useEffect(() => {
    if (Number(formData.quantity) > maxQuantity) {
      setFormData(prev => ({ ...prev, quantity: maxQuantity > 0 ? maxQuantity : 1 }));
    }
  }, [maxQuantity, formData.quantity]);

  const selectSuggestion = (id: string) => {
    setFormData(prev => ({ ...prev, itemId: id }));
    setShowSuggestions(false);
  };

  const inputClasses = "w-full px-4 py-3 text-lg border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition h-14 bg-yellow-50 text-blue-600 placeholder-slate-400";
  
  const getButtonColor = () => {
    if (isEditing) return 'bg-blue-600 hover:bg-blue-700';
    switch (formData.type) {
      case 'IN': return 'bg-emerald-600 hover:bg-emerald-700';
      case 'RETURN_IN': return 'bg-amber-600 hover:bg-amber-700';
      case 'OUT': return 'bg-rose-600 hover:bg-rose-700';
      default: return 'bg-blue-600';
    }
  };

  const getButtonText = () => {
    if (isEditing) return '更新資料';
    switch (formData.type) {
      case 'IN': return '確認進貨';
      case 'RETURN_IN': return '確認退貨';
      case 'OUT': return '確認銷貨';
      default: return '確認';
    }
  };

  const getIcon = () => {
    if (isEditing) return <Pencil className="text-blue-600 w-8 h-8" />;
    switch (formData.type) {
      case 'IN': return <PlusCircle className="text-emerald-600 w-8 h-8" />;
      case 'RETURN_IN': return <RotateCcw className="text-amber-600 w-8 h-8" />;
      case 'OUT': return <MinusCircle className="text-rose-600 w-8 h-8" />;
    }
  };

  const getTitle = () => {
    if (isEditing) return '編輯交易記錄';
    switch (formData.type) {
      case 'IN': return '新增進貨記錄 (IN)';
      case 'RETURN_IN': return '新增進貨退貨 (RETURN_IN)';
      case 'OUT': return '新增銷貨記錄 (OUT)';
    }
  };

  return (
    <form onSubmit={handleSubmit} className={`bg-white p-6 rounded-xl shadow-sm border ${isEditing ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'}`}>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          {getIcon()}
          <h2 className="text-2xl font-bold text-slate-800">
            {getTitle()}
          </h2>
        </div>
        {isEditing && (
          <button 
            type="button" 
            onClick={onCancelEdit}
            className="flex items-center gap-2 px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-lg transition"
          >
            <X className="w-5 h-5" /> 取消編輯
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6">
        {/* Date */}
        <div className="lg:col-span-1">
          <label className="block text-xl font-medium text-slate-700 mb-2">日期</label>
          <input
            type="date"
            name="date"
            required
            value={formData.date}
            onChange={handleChange}
            className={inputClasses}
          />
        </div>

        {/* Type */}
        <div className="lg:col-span-1">
          <label className="block text-xl font-medium text-slate-700 mb-2">類型</label>
          <select
            name="type"
            value={formData.type}
            onChange={handleChange}
            className={inputClasses}
            disabled={isEditing} // Lock type during edit to prevent complexity
          >
            <option value="IN">進貨 (IN)</option>
            <option value="RETURN_IN">進貨退貨 (RETURN_IN)</option>
            <option value="OUT">銷貨 (OUT)</option>
          </select>
        </div>

        {/* Item ID */}
        <div className="lg:col-span-1 relative">
          <label className="block text-xl font-medium text-slate-700 mb-2">貨號 / SKU</label>
          {isStockSelectionMode && !isEditing ? (
            // Select Mode (Normal)
            <select
              name="itemId"
              required
              value={formData.itemId}
              onChange={handleChange}
              className={inputClasses}
            >
              <option value="">請選擇貨號</option>
              {allExistingItemIds.length > 0 ? (
                allExistingItemIds.map(id => (
                  <option key={id} value={id}>{id}</option>
                ))
              ) : (
                <option value="" disabled>無庫存</option>
              )}
            </select>
          ) : isStockSelectionMode && isEditing ? (
             // Select Mode (Editing) - Use simple input disabled or select with all options?
             // To simplify editing logic (especially for stock checks), keep it as Select but might need to handle the case where stock is 0 but we are editing it.
             // For simplicity, lets use the Input with ReadOnly for ID/Size when editing stock-based items to prevent selecting invalid combos easily
             <input
               type="text"
               name="itemId"
               value={formData.itemId}
               readOnly
               className={`${inputClasses} bg-slate-100 text-slate-500 cursor-not-allowed`}
             />
          ) : (
             // Input Mode (IN)
             <div className="relative">
              <input
                type="text"
                name="itemId"
                required
                placeholder="例如 A001"
                value={formData.itemId}
                onChange={handleChange}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                autoComplete="off"
                className={inputClasses}
              />
              {showSuggestions && filteredSuggestions.length > 0 && (
                <ul className="absolute z-10 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto mt-1">
                  {filteredSuggestions.map(id => (
                    <li 
                      key={id}
                      onClick={() => selectSuggestion(id)}
                      className="px-4 py-3 text-lg hover:bg-yellow-50 hover:text-blue-600 cursor-pointer text-slate-700 border-b border-slate-100 last:border-0"
                    >
                      {id}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Size */}
        <div className="lg:col-span-1">
          <label className="block text-xl font-medium text-slate-700 mb-2">尺寸</label>
          {isStockSelectionMode && !isEditing ? (
            <select
              name="size"
              required
              value={formData.size}
              onChange={handleChange}
              className={inputClasses}
              disabled={!formData.itemId}
            >
              <option value="">請選擇尺寸</option>
              {availableSizes.map(({ size, stock }) => (
                <option key={size} value={size}>
                  {size} (庫存: {stock})
                </option>
              ))}
            </select>
          ) : isStockSelectionMode && isEditing ? (
             <input
               type="text"
               name="size"
               value={formData.size}
               readOnly
               className={`${inputClasses} bg-slate-100 text-slate-500 cursor-not-allowed`}
             />
          ) : (
            <input
              type="text"
              name="size"
              required
              placeholder="M, 42"
              value={formData.size}
              onChange={handleChange}
              className={inputClasses}
            />
          )}
        </div>

        {/* Quantity */}
        <div className="lg:col-span-1">
          <label className="block text-xl font-medium text-slate-700 mb-2">數量</label>
          <select
            name="quantity"
            required
            value={formData.quantity}
            onChange={handleChange}
            className={inputClasses}
          >
            {quantityOptions.map((num) => (
              <option key={num} value={num}>
                {num}
              </option>
            ))}
          </select>
        </div>

        {/* Note */}
        <div className="lg:col-span-1">
          <label className="block text-xl font-medium text-slate-700 mb-2">
            {formData.type === 'OUT' ? '客戶 / 備註' : (formData.type === 'RETURN_IN' ? '原因 / 備註' : '供應商 / 備註')}
          </label>
          <input
            type="text"
            name="note"
            placeholder="選填備註"
            value={formData.note}
            onChange={handleChange}
            className={inputClasses}
          />
        </div>
      </div>

      <div className="mt-8 flex justify-end gap-3">
        {isEditing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="w-full md:w-auto px-8 py-4 rounded-lg text-xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
          >
            取消
          </button>
        )}
        <button
          type="submit"
          className={`w-full md:w-auto px-8 py-4 rounded-lg text-xl font-bold text-white transition shadow-sm ${getButtonColor()}`}
        >
          {getButtonText()}
        </button>
      </div>
    </form>
  );
};

export default TransactionForm;