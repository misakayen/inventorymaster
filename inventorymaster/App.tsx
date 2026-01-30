import React, { useState, useEffect, useMemo } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { 
  LayoutDashboard, ShoppingCart, Truck, Database, FileSpreadsheet, Download, Upload, Search, FileJson, Calendar
} from 'lucide-react';
import { Transaction, FilterState, StockSummary } from './types';
import { INITIAL_FILTER, MONTH_NAMES, AVAILABLE_YEARS } from './constants';
import { saveTransactions, loadTransactions } from './services/storageService';
import { exportToExcel, importFromExcel } from './services/excelService';

import TransactionForm from './components/TransactionForm';
import TransactionList from './components/TransactionList';
import SummaryTable from './components/SummaryTable';
import AIReport from './components/AIReport';

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filter, setFilter] = useState<FilterState>(INITIAL_FILTER);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'dashboard' | 'in' | 'out' | 'stock'>('dashboard');
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  // Load data on mount
  useEffect(() => {
    const loaded = loadTransactions();
    setTransactions(loaded);
  }, []);

  // Save data on change
  useEffect(() => {
    saveTransactions(transactions);
  }, [transactions]);

  // Handlers
  const handleAddTransaction = (t: Omit<Transaction, 'id'>) => {
    const newTransaction: Transaction = {
      ...t,
      id: crypto.randomUUID()
    };
    setTransactions(prev => [...prev, newTransaction]);
  };

  const handleUpdateTransaction = (updated: Transaction) => {
    setTransactions(prev => prev.map(t => t.id === updated.id ? updated : t));
    setEditingTransaction(null);
  };

  const handleCancelEdit = () => {
    setEditingTransaction(null);
  };

  const handleEditRequest = (t: Transaction) => {
    setEditingTransaction(t);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteTransaction = (id: string) => {
    if (confirm('確定要刪除這筆記錄嗎？')) {
      setTransactions(prev => prev.filter(t => t.id !== id));
      if (editingTransaction?.id === id) {
        setEditingTransaction(null);
      }
    }
  };

  const handleExport = () => {
    exportToExcel(transactions, `inventory_${filter.year}_${filter.month}`);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      try {
        const imported = await importFromExcel(e.target.files[0]);
        setTransactions(prev => [...prev, ...imported]);
        alert(`成功匯入 ${imported.length} 筆記錄。`);
      } catch (error) {
        alert("匯入失敗，請確認檔案格式正確。");
        console.error(error);
      }
    }
  };

  // JSON Backup Handlers
  const handleJsonExport = () => {
    const dataStr = JSON.stringify(transactions, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inventory_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target?.result as string);
          if (Array.isArray(json)) {
            if (confirm(`確定要還原備份嗎？這將會覆蓋目前的 ${transactions.length} 筆資料，並載入 ${json.length} 筆備份資料。`)) {
              setTransactions(json);
              alert("系統還原成功！");
            }
          } else {
            alert("無效的備份檔案格式。");
          }
        } catch (error) {
          console.error(error);
          alert("讀取備份檔失敗。");
        }
      };
      reader.readAsText(file);
    }
  };

  // derived state: Filtered transactions for current view (Month/Year + Search)
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      const d = new Date(t.date);
      const matchDate = d.getFullYear() === filter.year && (d.getMonth() + 1) === filter.month;
      
      const searchLower = searchTerm.toLowerCase();
      const matchSearch = 
        t.itemId.toLowerCase().includes(searchLower) ||
        t.size.toLowerCase().includes(searchLower) ||
        t.note.toLowerCase().includes(searchLower);

      return matchDate && matchSearch;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, filter, searchTerm]);

  // Derived state: Daily Statistics for the current filter
  const dailyStats = useMemo(() => {
    const stats = { in: {} as Record<string, number>, out: {} as Record<string, number> };
    filteredTransactions.forEach(t => {
      if (t.type === 'IN') {
         stats.in[t.date] = (stats.in[t.date] || 0) + t.quantity;
      } else if (t.type === 'OUT') {
         stats.out[t.date] = (stats.out[t.date] || 0) + t.quantity;
      }
    });
    return {
      in: Object.entries(stats.in).sort((a,b) => b[0].localeCompare(a[0])), // Descending Date
      out: Object.entries(stats.out).sort((a,b) => b[0].localeCompare(a[0]))
    };
  }, [filteredTransactions]);

  // derived state: Stock Summary (Filtered by Search and Current Month for IN/OUT stats)
  const stockSummary = useMemo(() => {
    const summaryMap = new Map<string, StockSummary>();
    
    // Numeric representation of the selected filter month for easy comparison (e.g., 202310)
    const filterYm = filter.year * 100 + filter.month;

    transactions.forEach(t => {
      const key = `${t.itemId}-${t.size}`;
      if (!summaryMap.has(key)) {
        summaryMap.set(key, {
          itemId: t.itemId,
          size: t.size,
          totalIn: 0,
          totalReturn: 0,
          totalOut: 0,
          currentStock: 0
        });
      }
      
      const entry = summaryMap.get(key)!;
      const d = new Date(t.date);
      const tYm = d.getFullYear() * 100 + (d.getMonth() + 1);

      // Historical Stock Calculation: 
      // Include transaction in "Current Stock" only if it happened ON or BEFORE the selected month.
      if (tYm <= filterYm) {
        if (t.type === 'IN') {
          entry.currentStock += t.quantity;
        } else if (t.type === 'RETURN_IN') {
          entry.currentStock -= t.quantity;
        } else {
          entry.currentStock -= t.quantity;
        }
      }

      // Monthly Stats Calculation:
      // Only include in In/Out/Return columns if it happened IN the selected month.
      if (tYm === filterYm) {
        if (t.type === 'IN') {
          entry.totalIn += t.quantity;
        } else if (t.type === 'RETURN_IN') {
          entry.totalReturn += t.quantity;
        } else {
          entry.totalOut += t.quantity;
        }
      }
    });

    let results = Array.from(summaryMap.values());

    // Apply search filter to summary
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      results = results.filter(item => 
        item.itemId.toLowerCase().includes(searchLower) ||
        item.size.toLowerCase().includes(searchLower)
      );
    }

    results = results.filter(item => 
      item.currentStock !== 0 || item.totalIn !== 0 || item.totalOut !== 0 || item.totalReturn !== 0
    );

    return results;
  }, [transactions, filter, searchTerm]);

  // Derived state: Global Inventory Status
  const globalInventoryStatus = useMemo(() => {
    const map = new Map<string, number>(); 
    transactions.forEach(t => {
      const key = `${t.itemId}::${t.size}`;
      const qty = t.quantity;
      const current = map.get(key) || 0;
      if (t.type === 'IN') {
        map.set(key, current + qty);
      } else if (t.type === 'RETURN_IN') {
        map.set(key, current - qty);
      } else {
        map.set(key, current - qty);
      }
    });

    return Array.from(map.entries())
      .map(([key, stock]) => {
        const [itemId, size] = key.split('::');
        return { itemId, size, stock };
      })
      .filter(item => item.stock > 0);
  }, [transactions]);


  // Chart Data Preparation
  const chartData = useMemo(() => {
    return stockSummary.slice(0, 10).map(item => ({
      name: `${item.itemId} (${item.size})`,
      "進貨": item.totalIn,
      "退貨": item.totalReturn,
      "銷貨": item.totalOut,
      "庫存": item.currentStock
    }));
  }, [stockSummary]);

  // Helper for Daily Stats UI
  const DailyStatsCard = ({ title, stats, colorClass }: { title: string, stats: [string, number][], colorClass: string }) => (
    <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 h-fit sticky top-24">
      <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-2">
        <Calendar className={`w-5 h-5 ${colorClass}`} />
        <h3 className="font-bold text-slate-700">{title}</h3>
      </div>
      {stats.length > 0 ? (
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
          {stats.map(([date, count]) => (
            <div key={date} className="flex justify-between items-center text-sm">
              <span className="text-slate-600 bg-slate-100 px-2 py-1 rounded">{date}</span>
              <span className={`font-bold ${colorClass}`}>{count} 件</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-slate-400 text-sm italic text-center py-4">本月尚無記錄</p>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row justify-between items-center py-4 gap-4">
            
            {/* Title */}
            <div className="flex items-center gap-3 w-full lg:w-auto">
              <div className="bg-blue-600 p-2 rounded-lg shrink-0">
                <Database className="w-8 h-8 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-800">進銷存大師</h1>
            </div>

            {/* Controls */}
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
              
              {/* Search Bar */}
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input 
                  type="text" 
                  placeholder="搜尋貨號、尺寸、備註..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-4 py-3 rounded-lg bg-slate-100 text-lg focus:ring-2 focus:ring-blue-500 w-full sm:w-64 placeholder-slate-400 outline-none transition"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end flex-wrap lg:flex-nowrap">
                {/* Filters */}
                <select
                  value={filter.year}
                  onChange={(e) => setFilter(prev => ({ ...prev, year: Number(e.target.value) }))}
                  className="bg-slate-100 border-none rounded-lg text-lg font-medium py-3 pl-4 pr-8 focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {AVAILABLE_YEARS.map(y => <option key={y} value={y}>{y} 年</option>)}
                </select>
                
                <select
                  value={filter.month}
                  onChange={(e) => setFilter(prev => ({ ...prev, month: Number(e.target.value) }))}
                  className="bg-slate-100 border-none rounded-lg text-lg font-medium py-3 pl-4 pr-8 focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {MONTH_NAMES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                </select>

                <div className="h-8 w-px bg-slate-200 mx-1 hidden sm:block"></div>

                {/* Actions Group */}
                <div className="flex gap-2">
                   {/* Excel Group */}
                   <div className="flex items-center bg-white rounded-lg border border-slate-200 p-1 shadow-sm">
                      <div className="px-2 text-xs font-semibold text-slate-500 border-r border-slate-100 mr-1 hidden md:block">Excel</div>
                      <label className="p-2 text-slate-500 hover:text-green-600 hover:bg-green-50 rounded cursor-pointer transition relative group" title="匯入 Excel">
                          <Upload className="w-5 h-5" />
                          <input type="file" onChange={handleImport} accept=".xlsx, .xls" className="hidden" />
                      </label>
                      <button onClick={handleExport} className="p-2 text-slate-500 hover:text-green-600 hover:bg-green-50 rounded transition relative group" title="匯出 Excel">
                          <FileSpreadsheet className="w-5 h-5" />
                      </button>
                   </div>

                   {/* Backup Group */}
                   <div className="flex items-center bg-white rounded-lg border border-slate-200 p-1 shadow-sm">
                      <div className="px-2 text-xs font-semibold text-slate-500 border-r border-slate-100 mr-1 hidden md:block">備份</div>
                      <label className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer transition relative group" title="還原系統備份">
                          <Upload className="w-5 h-5 rotate-180" />
                          <input type="file" onChange={handleJsonImport} accept=".json" className="hidden" />
                      </label>
                      <button onClick={handleJsonExport} className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition relative group" title="下載系統備份">
                          <FileJson className="w-5 h-5" />
                      </button>
                   </div>
                </div>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex space-x-2 -mb-px overflow-x-auto pb-1 hide-scrollbar">
            {[
              { id: 'dashboard', label: '儀表板', icon: LayoutDashboard },
              { id: 'in', label: '進貨管理', icon: Truck },
              { id: 'out', label: '銷貨管理', icon: ShoppingCart },
              { id: 'stock', label: '庫存表', icon: FileSpreadsheet },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id as any);
                  setEditingTransaction(null);
                }}
                className={`
                  flex items-center gap-2 py-4 px-4 text-xl font-bold whitespace-nowrap transition border-b-4
                  ${activeTab === item.id 
                    ? 'border-blue-500 text-blue-600' 
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'}
                `}
              >
                <item.icon className="w-6 h-6" />
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Dashboard Tab */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              <div className="bg-blue-50 border border-blue-100 p-4 rounded-lg flex items-center justify-between">
                 <h2 className="text-lg font-medium text-blue-900">
                    目前檢視: <span className="font-bold">{filter.year} 年 {filter.month} 月</span> 的數據
                 </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <p className="text-xl font-medium text-slate-500">本月總進貨</p>
                  <p className="text-4xl font-bold text-emerald-600 mt-2">
                    {stockSummary.reduce((acc, curr) => acc + curr.totalIn, 0)} <span className="text-xl text-slate-400 font-normal">件</span>
                  </p>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <p className="text-xl font-medium text-slate-500">本月總退貨</p>
                  <p className="text-4xl font-bold text-amber-600 mt-2">
                    {stockSummary.reduce((acc, curr) => acc + curr.totalReturn, 0)} <span className="text-xl text-slate-400 font-normal">件</span>
                  </p>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <p className="text-xl font-medium text-slate-500">本月總銷貨</p>
                  <p className="text-4xl font-bold text-rose-600 mt-2">
                    {stockSummary.reduce((acc, curr) => acc + curr.totalOut, 0)} <span className="text-xl text-slate-400 font-normal">件</span>
                  </p>
                </div>
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
                  <p className="text-xl font-medium text-slate-500">低庫存品項 ( &lt; 5 )</p>
                  <p className="text-4xl font-bold text-slate-700 mt-2">
                    {stockSummary.filter(i => i.currentStock < 5).length} <span className="text-xl text-slate-400 font-normal">項</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 min-h-[450px]">
                  <h3 className="text-2xl font-bold text-slate-800 mb-6">熱門品項 Top 10</h3>
                  {chartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={350}>
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{fontSize: 14}} interval={0} angle={-45} textAnchor="end" height={80} />
                        <YAxis tick={{fontSize: 14}} />
                        <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', fontSize: '16px' }} />
                        <Legend wrapperStyle={{fontSize: '16px', paddingTop: '10px'}} />
                        <Bar dataKey="進貨" fill="#10B981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="退貨" fill="#D97706" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="銷貨" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-slate-400 text-xl">
                      無數據顯示
                    </div>
                  )}
                </div>

                <div className="space-y-8">
                  <AIReport summary={stockSummary} filter={filter} />
                </div>
              </div>
            </div>
          )}

          {/* Purchases Tab (Includes RETURN_IN) */}
          {activeTab === 'in' && (
            <div className="space-y-8">
              <TransactionForm 
                onAdd={handleAddTransaction} 
                onUpdate={handleUpdateTransaction}
                onCancelEdit={handleCancelEdit}
                defaultType="IN" 
                onTypeChange={(type) => { if (type === 'OUT') setActiveTab('out'); }}
                selectedYear={filter.year}
                selectedMonth={filter.month}
                inventoryStatus={globalInventoryStatus}
                editingTransaction={editingTransaction}
              />
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                <div className="lg:col-span-3">
                  <TransactionList 
                    transactions={filteredTransactions.filter(t => t.type === 'IN' || t.type === 'RETURN_IN')} 
                    onDelete={handleDeleteTransaction}
                    onEdit={handleEditRequest}
                  />
                </div>
                <div className="lg:col-span-1">
                  <DailyStatsCard 
                    title={`${filter.month}月 進貨日報`} 
                    stats={dailyStats.in} 
                    colorClass="text-emerald-600" 
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sales Tab */}
          {activeTab === 'out' && (
            <div className="space-y-8">
              <TransactionForm 
                onAdd={handleAddTransaction} 
                onUpdate={handleUpdateTransaction}
                onCancelEdit={handleCancelEdit}
                defaultType="OUT" 
                onTypeChange={(type) => { if (type === 'IN' || type === 'RETURN_IN') setActiveTab('in'); }}
                selectedYear={filter.year}
                selectedMonth={filter.month}
                inventoryStatus={globalInventoryStatus}
                editingTransaction={editingTransaction}
              />
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                <div className="lg:col-span-3">
                  <TransactionList 
                    transactions={filteredTransactions.filter(t => t.type === 'OUT')} 
                    onDelete={handleDeleteTransaction}
                    onEdit={handleEditRequest}
                  />
                </div>
                <div className="lg:col-span-1">
                  <DailyStatsCard 
                    title={`${filter.month}月 銷貨日報`} 
                    stats={dailyStats.out} 
                    colorClass="text-rose-600" 
                  />
                </div>
              </div>
            </div>
          )}

          {/* Stock Tab */}
          {activeTab === 'stock' && (
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold text-slate-800">月度庫存統計表 (統計至 {filter.year}年{filter.month}月)</h2>
              </div>
              <SummaryTable data={stockSummary} />
            </div>
          )}

        </div>
      </main>
    </div>
  );
}

export default App;