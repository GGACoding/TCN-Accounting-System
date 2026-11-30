const fs = require('fs'); const P = f => fs.readFileSync('public/' + f, 'utf8');
const css = P('style.css'), order = ['core.js', 'payroll.js', 'timekeeping.js'].concat(Array.from(fs.readFileSync('public/index.html', 'utf8').matchAll(/<script src="\/(app-[a-z0-9]+\.js)"><\/script>/g), m => m[1]));
const body = P('index.html').match(/<body>([\s\S]*?)<script/)[1];
const scripts = '<script>' + P('theme.js') + '</script>\n' + order.map(f => f === 'app-main.js' ? '<script>' + fs.readFileSync('demo/demo-shim.js', 'utf8') + '</script>\n<script>' + P(f) + '</script>' : '<script>' + P(f) + '</script>').join('\n');
const bar = '<div style="background:#1f1f1f;color:#fff;font:13px/1.4 system-ui,sans-serif;padding:8px 16px;text-align:center">Preview with sample data. You are signed in as an administrator. Nothing is saved, and refreshing resets everything.</div>';
fs.writeFileSync('demo/preview.html', '<title>TCN Accounting Preview</title>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Condensed:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap">\n<style>' + css + '</style>\n' + bar + body + scripts + '\n');
