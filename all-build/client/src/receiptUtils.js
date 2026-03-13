export const EXPENSE_TYPE_MAP = [
  { business: 'Travel', helios: 'Travel', keywords: ['差旅', '机票', '火车', '酒店', '住宿', '宾馆', '旅馆', '民宿', 'hotel', 'flight', 'train', 'airfare', 'lodging'] },
  { business: 'Meals & Entertainment', helios: 'Meals & Entertainment', keywords: ['餐饮', '请客', '招待', '吃饭', '宴请', '餐费', '餐', '食品', 'restaurant', 'meal', 'food', 'dining', 'cafe', 'coffee'] },
  { business: 'Office Supplies', helios: 'Office Supplies', keywords: ['办公', '文具', '耗材', '打印', '设备', 'office', 'stationery', 'printer', 'supplies'] },
  { business: 'Transportation', helios: 'Transportation', keywords: ['出租车', '滴滴', '地铁', '公交', '加油', '出租汽车', '的士', '网约车', 'taxi', 'uber', 'lyft', 'subway', 'bus', 'gas', 'fuel', 'parking'] },
  { business: 'Communication', helios: 'Communication', keywords: ['话费', '手机', '通讯', 'phone', 'telecom', 'internet'] },
  { business: 'Training', helios: 'Training', keywords: ['培训', '课程', '学习', 'training', 'course', 'conference', 'seminar'] },
  { business: 'Accommodation', helios: 'Accommodation', keywords: ['住宿', '酒店', '宾馆', 'hotel', 'airbnb', 'motel', 'hostel', 'room'] },
  { business: 'Software & Subscriptions', helios: 'Software & Subscriptions', keywords: ['software', 'subscription', 'license', 'saas'] },
  { business: 'Equipment', helios: 'Equipment', keywords: ['equipment', 'hardware', 'laptop', 'monitor', 'keyboard'] },
  { business: 'Client Entertainment', helios: 'Client Entertainment', keywords: ['client', 'entertainment', 'business dinner'] },
  { business: 'Miscellaneous', helios: 'Miscellaneous', keywords: [] }
];

const INVOICE_TYPE_RULES = [
  { patterns: ['出租汽车专用发票', '出租车专用发票', '的士发票', '出租汽车', 'taxi receipt'], business: 'Transportation', helios: 'Transportation' },
  { patterns: ['酒店', '住宿', '宾馆', '旅馆', '民宿', '客房', 'hotel', 'lodging'], business: 'Accommodation', helios: 'Accommodation' },
  { patterns: ['餐饮服务', '餐费', '餐饮费', '食品', 'restaurant', 'cafe', 'food service'], business: 'Meals & Entertainment', helios: 'Meals & Entertainment' },
  { patterns: ['差旅', '机票', '火车票', '高铁', '航空', 'flight', 'airline', 'train ticket'], business: 'Travel', helios: 'Travel' },
  { patterns: ['办公', '文具', '耗材', '打印', 'office supply', 'stationery'], business: 'Office Supplies', helios: 'Office Supplies' },
  { patterns: ['通讯', '话费', '手机费', 'telecom', 'phone bill'], business: 'Communication', helios: 'Communication' },
  { patterns: ['培训', '课程', '学习', 'training', 'workshop'], business: 'Training', helios: 'Training' }
];

export function parseInvoiceFromOcrText(text, lines) {
  if (!text || !text.trim()) return null;
  const t = text.replace(/\r\n/g, '\n').trim();
  const lineArr = Array.isArray(lines) && lines.length ? lines : t.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const out = { amount: '', date: '', merchant: '', item: '', invoiceNo: '' };

  const amountCandidates = [];
  const reYuan = /[¥￥$€£]\s*([\d,]+\.?\d*)/g;
  let m;
  while ((m = reYuan.exec(t)) !== null) amountCandidates.push(m[1].replace(/,/g, ''));

  const amountLabelPatterns = [
    /(?:价税合计|小写|合计|总价|金额|实付|应付|total|amount|subtotal)[^¥￥$\d]*[¥￥$]?\s*([\d,]+\.?\d*)/i,
    /(?:合计|总价|金额|total)[：:\s]+([\d,]+\.?\d*)\s*元?/i,
  ];
  amountLabelPatterns.forEach(re => {
    m = t.match(re);
    if (m) amountCandidates.push(String(m[1] || m[0]).replace(/[^\d.]/g, ''));
  });

  for (let i = 0; i < lineArr.length; i++) {
    const line = lineArr[i];
    const labelVal = line.match(/(?:金额|合计|总价|实付|价税合计|小写|total|amount|subtotal)[：:\s]*[¥￥$]?\s*([\d,]+\.?\d*)/i);
    if (labelVal) amountCandidates.push(labelVal[1].replace(/,/g, ''));
    const numOnly = line.match(/^[\d,]+\.?\d{0,2}$/);
    if (numOnly && i > 0 && /(?:金额|合计|总价|实付|total|amount)/i.test(lineArr[i - 1])) {
      amountCandidates.push(numOnly[0].replace(/,/g, ''));
    }
  }
  if (amountCandidates.length) {
    const nums = amountCandidates.map(s => parseFloat(String(s).replace(/[^\d.]/g, ''))).filter(n => !isNaN(n) && n > 0);
    if (nums.length) out.amount = Math.max(...nums).toFixed(2);
  }

  const datePatterns = [
    { re: /开票日期\s*[：:]?\s*(\d{4})年?(\d{1,2})月?(\d{1,2})日?/, isYYMM: false },
    { re: /(?:日期|消费日期|开票日|date)[：:\s]*(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/i, isYYMM: false },
    { re: /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/, isYYMM: false },
    { re: /(\d{1,2})[-/](\d{1,2})[-/](\d{4})/, isYYMM: 'mdy' },
  ];
  for (const { re, isYYMM } of datePatterns) {
    const dateMatch = t.match(re);
    if (dateMatch) {
      let y, mo, d;
      if (isYYMM === 'mdy') {
        [, mo, d, y] = dateMatch;
      } else {
        [, y, mo, d] = dateMatch;
      }
      if (y && mo && d) {
        out.date = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        break;
      }
    }
  }

  const invoiceNoPatterns = [
    /发票号码\s*[：:]?\s*(\d[\d\s]*\d|\d+)/,
    /(?:发票号|号码|invoice\s*(?:no|number|#))\s*[：:]?\s*(\d[\d\s]*\d|\d+)/i,
    /No\.?\s*[：:]?\s*(\d[\d\s]*\d|\d+)/i,
  ];
  for (const re of invoiceNoPatterns) {
    const noMatch = t.match(re);
    if (noMatch && noMatch[1]) {
      const no = String(noMatch[1]).replace(/\s/g, '').trim();
      if (no.length >= 6 && no.length <= 30) { out.invoiceNo = no; break; }
    }
  }

  const merchantPatterns = [
    /销售方[\s\S]*?名称\s*[：:]?\s*([^\n]+?)(?:\s{2,}|纳税人|$)/,
    /销售方\s*[：:]?\s*([^\n]+)/,
    /收款方[：:\s]*([^\n]+)/,
    /商户[名称]?[：:\s]*([^\n]+)/,
    /(?:卖方|开票方|销售单位|vendor|merchant|seller)[：:\s]*([^\n]+)/i,
  ];
  for (const re of merchantPatterns) {
    const sellerMatch = t.match(re);
    if (sellerMatch && sellerMatch[1]) {
      const name = sellerMatch[1].replace(/\s+/g, ' ').trim().replace(/纳税人识别号.*$/i, '').slice(0, 50);
      if (name.length > 1) { out.merchant = name; break; }
    }
  }
  if (!out.merchant && lineArr.length > 0) {
    const firstLine = lineArr[0].trim();
    if (firstLine.length > 2 && !/^\d+/.test(firstLine) && !/^(日期|金额|合计|总价|date|amount|total)/i.test(firstLine)) {
      out.merchant = firstLine.slice(0, 50);
    }
  }

  const itemPatterns = [
    /货物或应税劳务[、\s]*服务名称\s*[：:]?\s*([^\n]+)/,
    /(?:项目|品名|摘要|事由|商品名称|description|item)[：:\s]*([^\n]+)/i,
    /\*([^*]+)\*[^*]*/,
  ];
  for (const re of itemPatterns) {
    const itemMatch = t.match(re);
    if (itemMatch && (itemMatch[1] || itemMatch[0])) {
      const item = (itemMatch[1] || itemMatch[0]).replace(/\s+/g, ' ').trim().slice(0, 80);
      if (item.length > 0) { out.item = item; break; }
    }
  }
  if (!out.item && lineArr.length > 1) {
    const secondLine = lineArr[1].trim();
    if (secondLine.length > 1 && !/^\d+/.test(secondLine) && secondLine !== out.merchant) {
      out.item = secondLine.slice(0, 80);
    }
  }
  if (!out.item && t.length > 0 && t.length <= 200) {
    out.item = t.replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  return out;
}

export function recommendExpenseType(item, merchant, hint, fullOcrText) {
  const searchText = (fullOcrText || '') + ' ' + (item || '') + ' ' + (merchant || '') + ' ' + (hint || '');
  const lower = searchText.toLowerCase();

  for (const rule of INVOICE_TYPE_RULES) {
    for (const p of rule.patterns) {
      if (lower.includes(p.toLowerCase())) return { business: rule.business, helios: rule.helios };
    }
  }

  const text = (item + ' ' + merchant + ' ' + (hint || '')).toLowerCase();
  for (const row of EXPENSE_TYPE_MAP) {
    for (const kw of row.keywords) {
      if (text.includes(kw.toLowerCase())) return { business: row.business, helios: row.helios };
    }
  }
  return { business: 'Miscellaneous', helios: 'Miscellaneous' };
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = () => {
      img.onload = () => {
        try {
          const maxSide = 1600;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            const scale = Math.min(maxSide / width, maxSide / height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          const base64 = dataUrl.indexOf(',') >= 0 ? dataUrl.split(',')[1] : dataUrl;
          resolve(base64);
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
