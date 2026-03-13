import React, { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ocrReceipt } from '../api';
import {
  EXPENSE_TYPE_MAP,
  parseInvoiceFromOcrText,
  recommendExpenseType,
  fileToBase64
} from '../receiptUtils';

function ReceiptCard({ result, index, onUpdate, onRemove }) {
  const categories = EXPENSE_TYPE_MAP.map(r => r.helios);

  const handleFieldChange = (field, value) => {
    onUpdate(index, { ...result, [field]: value });
  };

  return (
    <div className={`card receipt-card ${result.loading ? 'receipt-loading' : ''}`}>
      <div className="receipt-card-header">
        <h3>Receipt {index + 1} {result.fileName ? ` — ${result.fileName}` : ''}</h3>
        <button className="btn btn-sm btn-outline" onClick={() => onRemove(index)}>Remove</button>
      </div>

      {result.loading && (
        <div className="ocr-progress">
          <div className="ocr-spinner" />
          <span>Recognizing receipt...</span>
        </div>
      )}

      <div className="form-row">
        <div className="form-group">
          <label className="form-label">Amount</label>
          <input
            type="text"
            className="form-input"
            value={result.amount}
            onChange={e => handleFieldChange('amount', e.target.value)}
            placeholder="0.00"
            readOnly={result.loading}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Date</label>
          <input
            type="text"
            className="form-input"
            value={result.date}
            onChange={e => handleFieldChange('date', e.target.value)}
            placeholder="YYYY-MM-DD"
            readOnly={result.loading}
          />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label className="form-label">Merchant</label>
          <input
            type="text"
            className="form-input"
            value={result.merchant}
            onChange={e => handleFieldChange('merchant', e.target.value)}
            placeholder="Merchant name"
            readOnly={result.loading}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Item / Description</label>
          <input
            type="text"
            className="form-input"
            value={result.item}
            onChange={e => handleFieldChange('item', e.target.value)}
            placeholder="Item or reason"
            readOnly={result.loading}
          />
        </div>
      </div>

      {result.invoiceNo && (
        <div className="form-group">
          <label className="form-label">Invoice No.</label>
          <input
            type="text"
            className="form-input"
            value={result.invoiceNo}
            onChange={e => handleFieldChange('invoiceNo', e.target.value)}
            readOnly={result.loading}
          />
        </div>
      )}

      <div className="form-group">
        <label className="form-label">
          Expense Category
          {result.recommended && <span className="recommend-badge">AI Recommended</span>}
        </label>
        <select
          className="form-select"
          value={result.category}
          onChange={e => handleFieldChange('category', e.target.value)}
          disabled={result.loading}
        >
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {result.ocrRawText && (
        <details className="ocr-raw-details">
          <summary>OCR Raw Text ({result.ocrLines?.length || 0} lines)</summary>
          <pre className="ocr-raw-pre">{result.ocrRawText}</pre>
        </details>
      )}
    </div>
  );
}

export default function ReceiptScanPage({ user }) {
  const [results, setResults] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [exportText, setExportText] = useState('');
  const fileRef = useRef(null);
  const navigate = useNavigate();

  const processFile = useCallback(async (file, index) => {
    const placeholder = {
      id: `r-${Date.now()}-${index}`,
      fileName: file.name,
      file,
      amount: '',
      date: '',
      merchant: '',
      item: '',
      invoiceNo: '',
      category: 'Miscellaneous',
      recommended: false,
      ocrRawText: '',
      ocrLines: [],
      loading: true
    };

    setResults(prev => [...prev, placeholder]);
    const resultIndex = index;

    try {
      const base64 = await fileToBase64(file);
      const ocrData = await ocrReceipt(base64);

      const text = ocrData.full_text || ocrData.text || '';
      const lines = Array.isArray(ocrData.lines) ? ocrData.lines : [];
      const parsed = parseInvoiceFromOcrText(text, lines);
      const hasParsed = parsed && (parsed.amount || parsed.merchant || parsed.item || parsed.date);

      const rec = recommendExpenseType(
        parsed?.item || text.slice(0, 200),
        parsed?.merchant || '',
        '',
        text
      );

      setResults(prev => {
        const updated = [...prev];
        const idx = updated.findIndex(r => r.id === placeholder.id);
        if (idx >= 0) {
          updated[idx] = {
            ...updated[idx],
            amount: parsed?.amount || '',
            date: parsed?.date || '',
            merchant: parsed?.merchant || '',
            item: parsed?.item || (text ? text.trim().slice(0, 200) : ''),
            invoiceNo: parsed?.invoiceNo || '',
            category: rec.helios,
            recommended: true,
            ocrRawText: text.trim(),
            ocrLines: lines,
            loading: false
          };
        }
        return updated;
      });
    } catch (err) {
      console.warn('OCR failed:', err.message);
      setResults(prev => {
        const updated = [...prev];
        const idx = updated.findIndex(r => r.id === placeholder.id);
        if (idx >= 0) {
          updated[idx] = {
            ...updated[idx],
            loading: false
          };
        }
        return updated;
      });
      setError(`OCR failed for ${file.name}: ${err.message}. You can fill in fields manually.`);
    }
  }, []);

  const addFiles = useCallback((files) => {
    const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (!imageFiles.length) {
      setError('Please upload image files (JPG, PNG)');
      return;
    }
    setError('');
    const baseIndex = results.length;
    imageFiles.forEach((file, i) => processFile(file, baseIndex + i));
  }, [results.length, processFile]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  const handleFileChange = (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  };

  const handlePaste = useCallback((e) => {
    const items = e.clipboardData?.items;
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
  }, [addFiles]);

  React.useEffect(() => {
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [handlePaste]);

  const updateResult = (index, newResult) => {
    setResults(prev => {
      const updated = [...prev];
      updated[index] = newResult;
      return updated;
    });
  };

  const removeResult = (index) => {
    setResults(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmitToHelios = () => {
    if (results.length === 0) return;
    const first = results[0];
    navigate('/submit', {
      state: {
        prefill: {
          amount: first.amount,
          expense_date: first.date,
          category: first.category,
          description: [first.merchant, first.item].filter(Boolean).join(' - '),
        }
      }
    });
  };

  const handleExportList = () => {
    const header = ['Invoice No.', 'Date', 'Merchant', 'Item/Description', 'Amount', 'Category'].join('\t');
    const rows = results.map(r =>
      [r.invoiceNo || '', r.date, r.merchant, r.item, r.amount, r.category].join('\t')
    );
    setExportText([header, ...rows].join('\n'));
  };

  const handleCopyExport = () => {
    navigator.clipboard.writeText(exportText).then(() => {
      setError('');
    }).catch(() => setError('Copy failed'));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Receipt Scanner</h1>
          <p className="page-subtitle">Upload receipts for automatic OCR recognition and expense classification</p>
        </div>
      </div>

      {error && <div className="alert alert-warning">{error}</div>}

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 16 }}>1. Upload Receipts</h3>
        <div
          className={`file-input-wrapper receipt-dropzone ${dragOver ? 'dragover' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <input
            type="file"
            ref={fileRef}
            accept="image/*"
            multiple
            onChange={handleFileChange}
          />
          <div className="file-input-label">
            <div style={{ fontSize: 40, marginBottom: 8 }}>📷</div>
            <span>Click, drag & drop, or <strong>paste</strong> receipt images</span>
            <br />
            <span style={{ fontSize: 12, color: 'var(--gray-400)' }}>
              Supports JPG, PNG. Baidu OCR will auto-recognize text fields.
            </span>
          </div>
        </div>

        {results.length > 0 && (
          <div className="receipt-previews">
            {results.map((r, i) => (
              <div key={r.id} className="receipt-thumb">
                {r.file && <img src={URL.createObjectURL(r.file)} alt={r.fileName} />}
                {r.loading && <div className="receipt-thumb-loading" />}
              </div>
            ))}
          </div>
        )}
      </div>

      {results.length > 0 && (
        <>
          <div style={{ marginBottom: 8 }}>
            <h3 style={{ fontSize: 18, fontWeight: 600 }}>
              2. OCR Results & Classification
              <span style={{ fontWeight: 400, fontSize: 14, color: 'var(--gray-500)', marginLeft: 8 }}>
                ({results.length} receipt{results.length !== 1 ? 's' : ''})
              </span>
            </h3>
          </div>

          {results.map((r, i) => (
            <ReceiptCard
              key={r.id}
              result={r}
              index={i}
              onUpdate={updateResult}
              onRemove={removeResult}
            />
          ))}

          <div className="card">
            <div className="btn-group" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={handleSubmitToHelios}>
                Submit First Receipt to Helios
              </button>
              <button className="btn btn-outline" onClick={handleExportList}>
                Generate Pre-fill List
              </button>
            </div>
          </div>
        </>
      )}

      {exportText && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 8 }}>Pre-fill List</h3>
          <p style={{ fontSize: 13, color: 'var(--gray-500)', marginBottom: 12 }}>
            Copy this tab-separated text into Excel or use for Helios bulk import.
          </p>
          <pre className="export-pre">{exportText}</pre>
          <button className="btn btn-outline btn-sm" onClick={handleCopyExport} style={{ marginTop: 8 }}>
            Copy to Clipboard
          </button>
        </div>
      )}
    </div>
  );
}
