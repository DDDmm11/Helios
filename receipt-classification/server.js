/**
 * 收据识别 - 本地代理服务
 * 获取 access_token 并转发百度 OCR 请求。
 *
 * 使用方式：直接 node server.js，浏览器打开 http://localhost:3000
 * 生产环境建议改用环境变量 BAIDU_API_KEY / BAIDU_SECRET_KEY
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const API_KEY = process.env.BAIDU_API_KEY || 'Bn6dYwr2XVsyYJFrtE47vA6Q';
const SECRET_KEY = process.env.BAIDU_SECRET_KEY || '5SdieFxo75MuQ8rMhuORS3h4zw462HOi';

let tokenCache = { access_token: '', expires_at: 0 };

function getToken() {
  if (tokenCache.access_token && Date.now() < tokenCache.expires_at) {
    return Promise.resolve(tokenCache.access_token);
  }
  const url = 'https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=' +
    encodeURIComponent(API_KEY) + '&client_secret=' + encodeURIComponent(SECRET_KEY);
  return fetch(url)
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (data.access_token) {
        var expiresIn = (data.expires_in || 2592000) * 1000;
        tokenCache = {
          access_token: data.access_token,
          expires_at: Date.now() + expiresIn - 60000
        };
        return tokenCache.access_token;
      }
      throw new Error(data.error_description || '获取 token 失败');
    });
}

function baiduOcr(accessToken, imageBase64) {
  var body = new URLSearchParams();
  body.set('image', imageBase64);
  body.set('detect_direction', 'true');
  return fetch('https://aip.baidubce.com/rest/2.0/ocr/v1/general_basic?access_token=' +
    encodeURIComponent(accessToken), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  }).then(function (res) { return res.json(); });
}

function parseOcrResponse(data) {
  if (data.error_code) {
    throw new Error(data.error_msg || '百度 OCR 错误');
  }
  var words = (data.words_result || []).map(function (r) { return r.words || ''; }).filter(Boolean);
  return words.join('\n');
}

var MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon'
};

function serveStatic(filePath, res) {
  var ext = path.extname(filePath);
  var content = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(content);
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    req.on('data', function (chunk) { chunks.push(chunk); });
    req.on('end', function () { resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

var server = http.createServer(async function (req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  var url = (req.url && req.url.split('?')[0]) || '/';

  if (url === '/api/ocr' && req.method === 'POST') {
    if (!API_KEY || !SECRET_KEY) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '未配置 BAIDU_API_KEY 或 BAIDU_SECRET_KEY' }));
      return;
    }
    try {
      var raw = await readBody(req);
      var json = JSON.parse(raw.toString('utf8'));
      var imageBase64 = json.image;
      if (!imageBase64) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '缺少 image 字段（base64）' }));
        return;
      }
      var token = await getToken();
      var ocrData = await baiduOcr(token, imageBase64);
      var text = parseOcrResponse(ocrData);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ text: text }));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: e.message || 'OCR 请求失败' }));
    }
    return;
  }

  var filePath = path.join(__dirname, url === '/' ? 'index.html' : url);
  if (!filePath.startsWith(__dirname) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  serveStatic(filePath, res);
});

server.listen(PORT, function () {
  console.log('收据识别服务: http://localhost:' + PORT);
  if (!API_KEY || !SECRET_KEY) {
    console.log('提示: 未设置 BAIDU_API_KEY / BAIDU_SECRET_KEY，/api/ocr 将返回错误，前端会回退到 Tesseract。');
  } else {
    console.log('已配置百度 OCR，识别将优先使用百度接口。');
  }
});
