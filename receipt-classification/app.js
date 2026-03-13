/**
 * 收据自动分类 - Helios AI 助手
 * 流程：上传图片 → OCR 识别（Tesseract.js + 发票解析）→ 费用类型推荐 → 用户确认/修改 → 写入 Helios 或生成预填清单
 * 支持多张图片批量识别。
 */

(function () {
  'use strict';

  const TESSERACT_LANGS = 'chi_sim+eng';
  const OCR_TIMEOUT_MS = 10000; // 单张图片 OCR 超时时间（毫秒）

  // 业务语言 → Helios 费用类型 映射表（与 PRD FR-08 一致）
  const EXPENSE_TYPE_MAP = [
    { business: '出差', helios: '差旅费', keywords: ['差旅', '机票', '火车', '酒店', '住宿', '宾馆', '旅馆', '民宿'] },
    { business: '招待', helios: '业务招待费', keywords: ['餐饮', '请客', '招待', '吃饭', '宴请', '餐费', '餐', '食品', '餐费'] },
    { business: '办公用品', helios: '办公费', keywords: ['办公', '文具', '耗材', '打印', '清洁电器', '设备'] },
    { business: '交通', helios: '市内交通费', keywords: ['出租车', '滴滴', '地铁', '公交', '加油', '出租汽车', '的士', '网约车'] },
    { business: '通讯', helios: '通讯费', keywords: ['话费', '手机', '通讯'] },
    { business: '培训', helios: '培训费', keywords: ['培训', '课程', '学习'] },
    { business: '其他', helios: '其他费用', keywords: [] }
  ];

  /**
   * 发票类型/内容 → 费用类型（优先匹配）
   * 规则：出租车专用发票→交通，内容含酒店/住宿→差旅，餐饮服务→招待，以此类推。
   */
  const INVOICE_TYPE_RULES = [
    { patterns: ['出租汽车专用发票', '出租车专用发票', '的士发票', '出租汽车'], business: '交通', helios: '市内交通费' },
    { patterns: ['酒店', '住宿', '宾馆', '旅馆', '民宿', '客房'], business: '出差', helios: '差旅费' },
    { patterns: ['餐饮服务', '餐费', '餐饮费', '食品'], business: '招待', helios: '业务招待费' },
    { patterns: ['差旅', '机票', '火车票', '高铁', '航空'], business: '出差', helios: '差旅费' },
    { patterns: ['办公', '文具', '耗材', '打印'], business: '办公用品', helios: '办公费' },
    { patterns: ['通讯', '话费', '手机费'], business: '通讯', helios: '通讯费' },
    { patterns: ['培训', '课程', '学习'], business: '培训', helios: '培训费' }
  ];

  /**
   * 从 OCR 全文或按行数据解析发票/收据字段，并对应填到 金额、日期、商户、品名/事由。
   * 支持：增值税发票、普通收据、小票、多种日期与金额写法。
   * @param {string} text - 识别全文
   * @param {string[]} [lines] - 按行数组（百度 OCR lines），用于更精确的标签-值匹配
   */
  function parseInvoiceFromOcrText(text, lines) {
    if (!text || !text.trim()) return null;
    const t = text.replace(/\r\n/g, '\n').trim();
    const lineArr = Array.isArray(lines) && lines.length ? lines : t.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const out = { amount: '', date: '', merchant: '', item: '', invoiceNo: '' };

    // ---------- 金额：多种写法，取最可能的总价（通常最大或带“合计/小写”的） ----------
    const amountCandidates = [];
    const reYuan = /[¥￥]\s*([\d,]+\.?\d*)/g;
    let m;
    while ((m = reYuan.exec(t)) !== null) amountCandidates.push(m[1].replace(/,/g, ''));
    const amountLabelPatterns = [
      /(?:价税合计|小写|合计|总价|金额|实付|应付)[^¥￥\d]*[¥￥]?\s*([\d,]+\.?\d*)/,
      /(?:合计|总价|金额)[：:\s]+([\d,]+\.?\d*)\s*元?/,
      /[\d,]+\.?\d*\s*元/g
    ];
    amountLabelPatterns.forEach(re => {
      m = t.match(re);
      if (m) amountCandidates.push(String(m[1] || m[0]).replace(/[^\d.]/g, ''));
    });
    // 按行匹配 "金额：xxx" 或 "合计 xxx元"
    for (let i = 0; i < lineArr.length; i++) {
      const line = lineArr[i];
      const labelVal = line.match(/(?:金额|合计|总价|实付|价税合计|小写)[：:\s]*[¥￥]?\s*([\d,]+\.?\d*)/);
      if (labelVal) amountCandidates.push(labelVal[1].replace(/,/g, ''));
      const numOnly = line.match(/^[\d,]+\.?\d{0,2}$/);
      if (numOnly && i > 0 && /(?:金额|合计|总价|实付)/.test(lineArr[i - 1])) amountCandidates.push(numOnly[0].replace(/,/g, ''));
    }
    if (amountCandidates.length) {
      const nums = amountCandidates.map(s => parseFloat(String(s).replace(/[^\d.]/g, ''))).filter(n => !isNaN(n) && n > 0);
      if (nums.length) out.amount = Math.max(...nums).toFixed(2);
    }

    // ---------- 日期：开票日期即日期，优先识别并填入 ----------
    function setDateFromMatch(dateMatch, isYYMM) {
      if (!dateMatch || dateMatch.length < 4) return false;
      let y, mo, d;
      if (isYYMM) {
        y = '20' + dateMatch[1];
        mo = dateMatch[3];
        d = dateMatch[4];
      } else {
        [, y, mo, d] = dateMatch;
      }
      if (y && mo && d) {
        out.date = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        return true;
      }
      return false;
    }
    // 优先：开票日期（发票上“开票日期”即对应“日期”字段）
    const datePatterns = [
      { re: /开票日期\s*[：:]?\s*(\d{4})年?(\d{1,2})月?(\d{1,2})日?/, isYYMM: false },
      { re: /(?:日期|消费日期|开票日)[：:\s]*(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/, isYYMM: false },
      { re: /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/, isYYMM: false },
      { re: /(\d{4})\/(\d{1,2})\/(\d{1,2})/, isYYMM: false },
      { re: /(\d{2})(\d{2})[-/](\d{1,2})[-/](\d{1,2})/, isYYMM: true }
    ];
    for (const { re, isYYMM } of datePatterns) {
      const dateMatch = t.match(re);
      if (setDateFromMatch(dateMatch, isYYMM)) break;
    }
    for (let i = 0; i < lineArr.length && !out.date; i++) {
      const line = lineArr[i];
      const labelVal = line.match(/(?:开票日期|日期|消费日期)[：:\s]*(\d{4})[-/年]?(\d{1,2})[-/月]?(\d{1,2})/);
      if (labelVal) {
        const [, y, mo, d] = labelVal;
        out.date = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        break;
      }
    }

    // ---------- 发票号码 ----------
    const invoiceNoPatterns = [
      /发票号码\s*[：:]?\s*(\d[\d\s]*\d|\d+)/,
      /(?:发票号|号码)\s*[：:]?\s*(\d[\d\s]*\d|\d+)/,
      /No\.?\s*[：:]?\s*(\d[\d\s]*\d|\d+)/i,
      /数电票号码\s*[：:]?\s*(\d+)/,
      /发票代码\s*[：:]?\s*(\d+)/,
      /(?:代码|Code)\s*[：:]?\s*(\d{10,})/
    ];
    for (const re of invoiceNoPatterns) {
      const noMatch = t.match(re);
      if (noMatch && noMatch[1]) {
        const no = String(noMatch[1]).replace(/\s/g, '').trim();
        if (no.length >= 6 && no.length <= 30) { out.invoiceNo = no; break; }
      }
    }
    for (let i = 0; i < lineArr.length && !out.invoiceNo; i++) {
      const line = lineArr[i];
      const labelVal = line.match(/(?:发票号码?|发票号|号码|No\.?)[：:\s]*([\d\s]{6,})/i);
      if (labelVal) {
        const no = labelVal[1].replace(/\s/g, '').trim();
        if (no.length >= 6) { out.invoiceNo = no; break; }
      }
      if (/^\d{6,30}$/.test(line.replace(/\s/g, '')) && i > 0 && /发票|号码|No/i.test(lineArr[i - 1]))
        out.invoiceNo = line.replace(/\s/g, '');
    }

    // ---------- 商户：销售方/收款方/商户/单位名称 ----------
    const merchantPatterns = [
      /销售方[\s\S]*?名称\s*[：:]?\s*([^\n]+?)(?:\s{2,}|纳税人|$)/,
      /销售方\s*[：:]?\s*([^\n]+)/,
      /收款方[：:\s]*([^\n]+)/,
      /商户[名称]?[：:\s]*([^\n]+)/,
      /(?:卖方|开票方|销售单位)[：:\s]*([^\n]+)/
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
      if (firstLine.length > 2 && !/^\d+/.test(firstLine) && !/^(日期|金额|合计|总价)/.test(firstLine))
        out.merchant = firstLine.slice(0, 50);
    }
    for (let i = 0; i < lineArr.length && !out.merchant; i++) {
      const line = lineArr[i];
      const labelVal = line.match(/(?:销售方|收款方|商户)[：:\s]+(.+)/);
      if (labelVal) { out.merchant = labelVal[1].trim().slice(0, 50); break; }
    }

    // ---------- 品名/事由：货物名称、项目、摘要、事由 ----------
    const itemPatterns = [
      /货物或应税劳务[、\s]*服务名称\s*[：:]?\s*([^\n]+)/,
      /(?:项目|品名|摘要|事由|商品名称)[：:\s]*([^\n]+)/,
      /\*([^*]+)\*[^*]*/,
      /(?:餐品|商品)[：:\s]*([^\n]+)/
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
      if (secondLine.length > 1 && !/^\d+/.test(secondLine) && secondLine !== out.merchant)
        out.item = secondLine.slice(0, 80);
    }
    for (let i = 0; i < lineArr.length && !out.item; i++) {
      const line = lineArr[i];
      const labelVal = line.match(/(?:品名|项目|摘要|事由|商品)[：:\s]+(.+)/);
      if (labelVal) { out.item = labelVal[1].trim().slice(0, 80); break; }
    }
    if (!out.item && t.length > 0 && t.length <= 200) out.item = t.replace(/\s+/g, ' ').trim().slice(0, 80);

    return out;
  }

  /** 将图片压缩到较小尺寸并转为 base64（不含 data URL 前缀） */
  function fileToBase64(file) {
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

  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ocr-timeout')), ms);
      promise.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (err) => { clearTimeout(timer); reject(err); }
      );
    });
  }

  /** 请求本地代理的百度 OCR（仅当页面与代理同源或已配置 OCR_API_BASE 时可用） */
  function getOcrApiUrl() {
    if (typeof window !== 'undefined' && window.OCR_API_BASE) return window.OCR_API_BASE + '/api/ocr';
    if (typeof location !== 'undefined' && location.origin && location.origin !== 'file://') return location.origin + '/api/ocr';
    return '';
  }

  /** 使用 Tesseract 对单张图片做 OCR，解析后推荐费用类型；优先尝试百度 OCR 代理 */
  function runOcrOnImage(file, index) {
    return new Promise((resolve) => {
      const ocrApiUrl = getOcrApiUrl();
      const tryBaidu = ocrApiUrl && typeof fetch !== 'undefined';

      /** 应用百度 OCR 识别结果：支持纯文本或完整 JSON（full_text / text, lines），并对应填入各字段 */
      function applyOcrResult(ocrData) {
        const text = (ocrData.full_text != null ? ocrData.full_text : ocrData.text) || '';
        const lines = Array.isArray(ocrData.lines) ? ocrData.lines : [];
        const parsed = parseInvoiceFromOcrText(text, lines);
        const hasParsed = parsed && (parsed.amount || parsed.merchant || parsed.item || parsed.date);
        // 传入全文，便于按发票类型推荐：出租车专用发票→交通，酒店/住宿→差旅，餐饮→招待 等
        const recommended = recommendExpenseType(
          parsed && parsed.item ? parsed.item : text.slice(0, 200),
          parsed && parsed.merchant ? parsed.merchant : '',
          '',
          text
        );
        resolve({
          id: 'r-' + Date.now() + '-' + index,
          file,
          amount: (parsed && parsed.amount) || '',
          date: (parsed && parsed.date) || '',
          merchant: (parsed && parsed.merchant) || '',
          item: (parsed && parsed.item) ? parsed.item : (text ? text.trim().slice(0, 500) : ''),
          invoiceNo: (parsed && parsed.invoiceNo) ? parsed.invoiceNo : '',
          recommendedBusiness: recommended.business,
          recommendedHelios: recommended.helios,
          ocrRawText: text ? text.trim() : '',
          ocrLines: lines,
          loading: false
        });
      }

      function fallbackTesseract() {
        const hasTesseract = typeof Tesseract !== 'undefined' && Tesseract.recognize;
        if (!hasTesseract) { resolve(mockOcrResult(file, index)); return; }
        const url = URL.createObjectURL(file);
        withTimeout(
          Tesseract.recognize(url, TESSERACT_LANGS, { logger: () => {} }),
          OCR_TIMEOUT_MS
        )
          .then(({ data: { text } }) => {
            URL.revokeObjectURL(url);
            applyOcrResult({ text: text || '' });
          })
          .catch(() => {
            URL.revokeObjectURL(url);
            resolve(mockOcrResult(file, index));
          });
      }

      if (tryBaidu) {
        withTimeout(
          fileToBase64(file)
            .then((base64) =>
              fetch(ocrApiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: base64 })
              })
            )
            .then((res) => {
              if (!res.ok) throw new Error(res.statusText);
              return res.json();
            })
            .then((data) => {
              if (data.error) throw new Error(data.error);
              if (data.success === false) throw new Error(data.error_msg || '识别失败');
              // 接收百度 OCR 完整 JSON：full_text / text, lines, words_result
              const hasResult = data.full_text != null || data.text != null;
              if (hasResult) {
                applyOcrResult(data);
                return;
              }
              throw new Error('无识别结果');
            }),
          OCR_TIMEOUT_MS
        ).catch((err) => {
          const msg = err && err.message ? err.message : '百度识别失败';
          console.warn('百度 OCR 失败:', msg);
          fallbackTesseract();
        });
      } else {
        fallbackTesseract();
      }
    });
  }

  // 模拟 OCR 结果（Tesseract 不可用或识别失败时回退）
  function mockOcrResult(file, index) {
    const samples = [
      { amount: '268.00', date: '2025-03-10', merchant: '星巴克咖啡', item: '咖啡、简餐', hint: '餐饮' },
      { amount: '89.50', date: '2025-03-09', merchant: '某某文具店', item: '笔记本、签字笔', hint: '办公' },
      { amount: '156.00', date: '2025-03-08', merchant: '滴滴出行', item: '出租车费', hint: '交通' },
      { amount: '520.00', date: '2025-03-07', merchant: '某某酒楼', item: '招待客户用餐', hint: '招待' },
      { amount: '1280.00', date: '2025-03-06', merchant: '某某酒店', item: '住宿费', hint: '出差' }
    ];
    const s = samples[index % samples.length];
    const recommended = recommendExpenseType(s.item, s.merchant, s.hint);
    return {
      id: 'r-' + Date.now() + '-' + index,
      file,
      amount: s.amount,
      date: s.date,
      merchant: s.merchant,
      item: s.item,
      recommendedBusiness: recommended.business,
      recommendedHelios: recommended.helios,
      ocrRawText: '',
      ocrLines: [],
      invoiceNo: '',
      loading: false
    };
  }

  /**
   * 根据发票类型与内容推荐费用类型。
   * 优先按发票类型（如出租车专用发票→交通、内容酒店→差旅），再按品名/商户关键词匹配。
   * @param {string} item - 品名/事由
   * @param {string} merchant - 商户
   * @param {string} hint - 额外提示
   * @param {string} fullOcrText - 可选，OCR 全文，用于匹配发票类型（如「深圳市出租汽车专用发票」「餐饮服务*餐费」）
   */
  function recommendExpenseType(item, merchant, hint, fullOcrText) {
    const searchText = (fullOcrText || '') + ' ' + (item || '') + ' ' + (merchant || '') + ' ' + (hint || '');
    const lower = searchText.toLowerCase();

    // 1. 先按发票类型/内容规则匹配（出租车专用发票→交通，酒店→差旅，餐饮→招待 等）
    for (const rule of INVOICE_TYPE_RULES) {
      for (const p of rule.patterns) {
        if (lower.includes(p)) return { business: rule.business, helios: rule.helios };
      }
    }

    // 2. 再按品名、商户、提示的关键词匹配
    const text = (item + ' ' + merchant + ' ' + (hint || '')).toLowerCase();
    for (const row of EXPENSE_TYPE_MAP) {
      for (const kw of row.keywords) {
        if (text.includes(kw)) return { business: row.business, helios: row.helios };
      }
    }
    return { business: '其他', helios: '其他费用' };
  }

  let state = {
    files: [],
    results: []
  };

  const uploadZone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('fileInput');
  const uploadPlaceholder = document.getElementById('uploadPlaceholder');
  const previewList = document.getElementById('previewList');
  const resultSection = document.getElementById('resultSection');
  const resultCards = document.getElementById('resultCards');
  const btnConfirm = document.getElementById('btnConfirm');
  const btnExport = document.getElementById('btnExport');
  const exportSection = document.getElementById('exportSection');
  const exportContent = document.getElementById('exportContent');
  const btnCopy = document.getElementById('btnCopy');
  const uploadCountEl = document.getElementById('uploadCount');
  const resultCountEl = document.getElementById('resultCount');
  const ocrStatusEl = document.getElementById('ocrStatus');

  function updateOcrStatus() {
    if (!ocrStatusEl) return;
    const apiUrl = getOcrApiUrl();
    if (apiUrl) {
      ocrStatusEl.textContent = '已接入百度 OCR：放入图片即可自动识别';
      ocrStatusEl.classList.remove('ocr-status-offline');
    } else {
      ocrStatusEl.textContent = '请通过 http://localhost:3000 打开本页并确保已运行 run.bat，即可使用百度 OCR 识别';
      ocrStatusEl.classList.add('ocr-status-offline');
    }
  }

  function updateUploadCount() {
    const n = state.files.length;
    if (!uploadCountEl) return;
    if (n === 0) {
      uploadCountEl.classList.add('hidden');
      uploadCountEl.textContent = '';
    } else {
      uploadCountEl.classList.remove('hidden');
      uploadCountEl.textContent = '已上传 ' + n + ' 张图片，支持批量识别';
    }
  }

  function updateResultCount() {
    const n = state.results.length;
    if (!resultCountEl) return;
    if (n === 0) {
      resultCountEl.classList.add('hidden');
      resultCountEl.textContent = '';
    } else {
      resultCountEl.classList.remove('hidden');
      resultCountEl.textContent = '（共 ' + n + ' 张）';
    }
  }

  function addFiles(files) {
    const list = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (!list.length) return;
    state.files = state.files.concat(list);
    renderPreviews();
    runOcr();
  }

  function removeFile(index) {
    state.files.splice(index, 1);
    state.results.splice(index, 1);
    renderPreviews();
    updateUploadCount();
    if (state.results.length) {
      renderResults();
      updateResultCount();
    } else {
      resultSection.classList.add('hidden');
    }
  }

  function renderPreviews() {
    previewList.innerHTML = '';
    state.files.forEach((file, i) => {
      const div = document.createElement('div');
      div.className = 'preview-item';
      const img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', '移除');
      remove.onclick = () => removeFile(i);
      div.appendChild(img);
      div.appendChild(remove);
      previewList.appendChild(div);
    });
    updateUploadCount();
  }

  function runOcr() {
    const n = state.files.length;
    // 先为新增的图片占位（loading），并立即渲染
    for (let i = state.results.length; i < n; i++) {
      state.results[i] = {
        id: 'r-loading-' + i,
        file: state.files[i],
        amount: '',
        date: '',
        merchant: '',
        item: '',
        invoiceNo: '',
        recommendedBusiness: '其他',
        recommendedHelios: '其他费用',
        ocrRawText: '',
        ocrLines: [],
        loading: true
      };
    }
    renderResults();
    resultSection.classList.remove('hidden');
    updateUploadCount();
    // 异步对每张新图执行 OCR，完成后再渲染
    for (let i = 0; i < n; i++) {
      if (state.results[i].loading) {
        runOcrOnImage(state.files[i], i).then((result) => {
          state.results[i] = result;
          renderResults();
          updateResultCount();
        });
      }
    }
  }

  function renderResults() {
    resultCards.innerHTML = '';
    const options = EXPENSE_TYPE_MAP.map(r => `<option value="${r.helios}" data-business="${r.business}">${r.business} → ${r.helios}</option>`).join('');

    state.results.forEach((r, i) => {
      const card = document.createElement('div');
      card.className = 'result-card' + (r.loading ? ' ocr-loading' : '');
      card.dataset.index = i;
      const selectedOpt = EXPENSE_TYPE_MAP.find(x => x.helios === r.recommendedHelios);
      const currentBusiness = selectedOpt ? selectedOpt.business : r.recommendedBusiness;
      const loadingHint = r.loading ? '<p class="ocr-loading-label">正在识别该张图片…</p>' : '';
      const lineHint = (r.ocrLines && r.ocrLines.length) ? ` <span class="ocr-line-count">（共 ${r.ocrLines.length} 行）</span>` : '';
      const ocrRawHtml = r.loading
        ? ''
        : `<div class="ocr-raw-block">
            <label>OCR 识别原文${lineHint}</label>
            <textarea class="ocr-raw-text" data-field="ocrRawText" rows="4" placeholder="百度 OCR 识别结果将显示在此处">${escapeHtml(r.ocrRawText || '')}</textarea>
          </div>`;
      card.innerHTML = `
        <h3>收据 ${i + 1} ${r.file && r.file.name ? ' · ' + r.file.name : ''}</h3>
        ${loadingHint}
        <div class="fields">
          <div class="field">
            <label>发票号码</label>
            <input type="text" data-field="invoiceNo" value="${escapeHtml(r.invoiceNo || '')}" placeholder="识别后自动填入" ${r.loading ? 'readonly' : ''} />
          </div>
          <div class="field">
            <label>金额</label>
            <input type="text" data-field="amount" value="${escapeHtml(r.amount)}" ${r.loading ? 'readonly' : ''} />
          </div>
          <div class="field">
            <label>日期（开票日期）</label>
            <input type="text" data-field="date" value="${escapeHtml(r.date)}" ${r.loading ? 'readonly' : ''} />
          </div>
          <div class="field">
            <label>商户</label>
            <input type="text" data-field="merchant" value="${escapeHtml(r.merchant)}" ${r.loading ? 'readonly' : ''} />
          </div>
          <div class="field">
            <label>品名/事由</label>
            <input type="text" data-field="item" value="${escapeHtml(r.item)}" ${r.loading ? 'readonly' : ''} />
          </div>
        </div>
        ${ocrRawHtml}
        <div class="expense-type-row">
          <div class="field">
            <label>费用类型（业务语言 → Helios）</label>
            <select data-field="heliosType">${options}</select>
            <span class="recommend-tag">推荐</span>
          </div>
        </div>
      `;
      const select = card.querySelector('select[data-field="heliosType"]');
      select.value = r.recommendedHelios;
      if (!r.loading) {
        card.querySelectorAll('input, select, textarea').forEach(el => {
          el.addEventListener('change', () => syncResultFromCard(card));
          el.addEventListener('input', () => syncResultFromCard(card));
        });
      }
      resultCards.appendChild(card);
    });
    updateResultCount();
  }

  function syncResultFromCard(card) {
    const i = parseInt(card.dataset.index, 10);
    const r = state.results[i];
    if (!r) return;
    card.querySelectorAll('[data-field]').forEach(el => {
      const field = el.dataset.field;
      if (el.tagName === 'SELECT') r.recommendedHelios = el.value;
      else r[field] = el.value;
    });
  }

  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function gatherConfirmedData() {
    resultCards.querySelectorAll('.result-card').forEach(card => syncResultFromCard(card));
    return state.results.map(r => ({
      发票号码: r.invoiceNo || '',
      金额: r.amount,
      日期: r.date,
      商户: r.merchant,
      品名事由: r.item,
      Helios费用类型: r.recommendedHelios
    }));
  }

  function buildPreFillText(data) {
    const header = ['发票号码', '日期', '商户', '品名事由', '金额', 'Helios费用类型'].join('\t');
    const rows = data.map(row => [row.发票号码, row.日期, row.商户, row.品名事由, row.金额, row.Helios费用类型].join('\t'));
    return [header].concat(rows).join('\n');
  }

  btnConfirm.addEventListener('click', () => {
    const data = gatherConfirmedData();
    const text = buildPreFillText(data);
    exportContent.textContent = '【已确认，可写入 Helios】\n\n' + text;
    exportSection.classList.remove('hidden');
    exportSection.scrollIntoView({ behavior: 'smooth' });
    alert('已确认。实际环境中将调用 Helios API 写入；本演示仅展示预填数据。');
  });

  btnExport.addEventListener('click', () => {
    const data = gatherConfirmedData();
    exportContent.textContent = buildPreFillText(data);
    exportSection.classList.remove('hidden');
    exportSection.scrollIntoView({ behavior: 'smooth' });
  });

  btnCopy.addEventListener('click', () => {
    const text = exportContent.textContent;
    navigator.clipboard.writeText(text).then(() => {
      btnCopy.textContent = '已复制';
      setTimeout(() => { btnCopy.textContent = '复制到剪贴板'; }, 2000);
    }).catch(() => alert('复制失败，请手动选择复制。'));
  });

  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('dragover'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    addFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener('change', () => {
    addFiles(fileInput.files);
    fileInput.value = '';
  });

  // 粘贴图片：放入图片即可识别（百度 OCR）
  document.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    const files = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  });

  updateOcrStatus();
})();
