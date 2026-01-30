import { GoogleGenAI } from '@google/genai';
import { StockSummary, FilterState } from '../types';
import { MONTH_NAMES } from '../constants';

const STORAGE_KEY = 'GEMINI_API_KEY';

const getApiKeyFromUser = (): string | null => {
  const hint =
    '請輸入您的 Google Gemini API Key（只會儲存在此裝置的瀏覽器 LocalStorage）。\n' +
    '若不想使用 AI 功能，直接按取消即可。';
  const apiKey = window.prompt(hint) || '';
  const trimmed = apiKey.trim();
  return trimmed ? trimmed : null;
};

const getClient = (): GoogleGenAI => {
  let apiKey = localStorage.getItem(STORAGE_KEY)?.trim();

  if (!apiKey) {
    const provided = getApiKeyFromUser();
    if (provided) {
      apiKey = provided;
      localStorage.setItem(STORAGE_KEY, apiKey);
    }
  }

  if (!apiKey) {
    throw new Error('API Key not provided');
  }

  return new GoogleGenAI({ apiKey });
};

export const clearGeminiApiKey = (): void => {
  localStorage.removeItem(STORAGE_KEY);
};

export const generateInventoryAnalysis = async (
  summary: StockSummary[],
  filter: FilterState
): Promise<string> => {
  try {
    const client = getClient();

    // Limit payload size
    const dataContext = JSON.stringify(summary.slice(0, 50));
    const monthName = MONTH_NAMES[filter.month - 1];

    const prompt = `
作為一位專業的庫存分析師，請分析 ${filter.year} 年 ${monthName} 的庫存摘要數據。

數據格式: JSON 陣列包含 { itemId (貨號), size (尺寸), totalIn (本月進貨), totalOut (本月銷貨), currentStock (目前庫存) }。
數據內容: ${dataContext}

請以 Markdown 格式提供一份繁體中文的簡明報告，包含以下幾點：
1. **熱銷商品**: 哪些貨號/尺寸的銷貨量 (totalOut) 最高？
2. **庫存警示**: 找出低庫存 (例如 < 5) 但高銷量的商品，或是滯銷商品 (高庫存但 0 銷量)。
3. **行動建議**: 針對補貨或促銷活動的具體建議。

語氣請保持專業且有幫助。
    `.trim();

    const response = await client.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text || '目前無法產生分析報告。';
  } catch (error: any) {
    console.error('Gemini API Error:', error);

    const message = String(error?.message || '');

    // Common cases: no key / invalid key / permission
    if (message.includes('API Key not provided')) {
      return '你尚未設定 Gemini API Key，因此無法產生報告。\n\n你可以：\n- 重新按一次「產生報告」並輸入 API Key\n- 或先不用 AI 功能（其餘進銷存功能不受影響）';
    }

    if (message.includes('403') || message.toLowerCase().includes('permission') || message.toLowerCase().includes('unauthorized')) {
      // Clear key to allow re-entry
      clearGeminiApiKey();
      return 'Gemini API Key 可能無效或權限不足（已清除本機 Key）。\n請再按一次「產生報告」並重新輸入。';
    }

    return '錯誤：無法產生分析。請稍後再試，或檢查你的 API Key 是否有效。';
  }
};
