const express = require('express');
const router = express.Router();

const API_KEY = process.env.BAIDU_API_KEY || 'Bn6dYwr2XVsyYJFrtE47vA6Q';
const SECRET_KEY = process.env.BAIDU_SECRET_KEY || '5SdieFxo75MuQ8rMhuORS3h4zw462HOi';

let tokenCache = { access_token: '', expires_at: 0 };

async function getToken() {
  if (tokenCache.access_token && Date.now() < tokenCache.expires_at) {
    return tokenCache.access_token;
  }
  const url = 'https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=' +
    encodeURIComponent(API_KEY) + '&client_secret=' + encodeURIComponent(SECRET_KEY);
  const res = await fetch(url);
  const data = await res.json();
  if (data.access_token) {
    const expiresIn = (data.expires_in || 2592000) * 1000;
    tokenCache = {
      access_token: data.access_token,
      expires_at: Date.now() + expiresIn - 60000
    };
    return tokenCache.access_token;
  }
  throw new Error(data.error_description || 'Failed to get Baidu access token');
}

async function baiduOcr(accessToken, imageBase64) {
  const body = new URLSearchParams();
  body.set('image', imageBase64);
  body.set('detect_direction', 'true');
  const res = await fetch(
    'https://aip.baidubce.com/rest/2.0/ocr/v1/general_basic?access_token=' +
    encodeURIComponent(accessToken),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }
  );
  return res.json();
}

function parseOcrResponse(data) {
  if (data.error_code) {
    throw new Error(data.error_msg || 'Baidu OCR error');
  }
  const wordsResult = data.words_result || [];
  const lines = wordsResult.map(r => r.words || '').filter(Boolean);
  const fullText = lines.join('\n');
  return { success: true, full_text: fullText, lines, words_result: wordsResult };
}

router.post('/', async (req, res) => {
  const { image } = req.body;
  if (!image) {
    return res.status(400).json({ error: 'Missing image field (base64)' });
  }

  if (!API_KEY || !SECRET_KEY) {
    return res.status(500).json({ error: 'Baidu OCR API keys not configured' });
  }

  try {
    const token = await getToken();
    const ocrData = await baiduOcr(token, image);
    const result = parseOcrResponse(ocrData);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message || 'OCR request failed' });
  }
});

module.exports = router;
