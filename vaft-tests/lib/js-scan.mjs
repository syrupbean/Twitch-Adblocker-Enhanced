// Blanks out strings, template literals, comments and regex literals so identifier scans only see real code.
export function stripNoise(code) {
    let out = '', i = 0, prev = '';
    const regexAllowedAfter = '(,=:[!&|?{};+-*%<>~^\n';
    while (i < code.length) {
        const c = code[i], n = code[i + 1];
        if (c === '/' && n === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
        if (c === '/' && n === '*') { i = code.indexOf('*/', i + 2); i = i < 0 ? code.length : i + 2; continue; }
        if (c === '"' || c === "'") {
            const q = c; i++;
            while (i < code.length && code[i] !== q && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1;
            i++; out += q + q; prev = q; continue;
        }
        if (c === '`') {
            i++; let depth = 0;
            while (i < code.length) {
                if (code[i] === '\\') { i += 2; continue; }
                if (code[i] === '$' && code[i + 1] === '{') { depth++; i += 2; continue; }
                if (code[i] === '}' && depth > 0) { depth--; i++; continue; }
                if (code[i] === '`' && depth === 0) break;
                i++;
            }
            i++; out += '``'; prev = '`'; continue;
        }
        if (c === '/' && (prev === '' || regexAllowedAfter.includes(prev))) {
            i++; let inClass = false;
            while (i < code.length && code[i] !== '\n') {
                if (code[i] === '\\') { i += 2; continue; }
                if (code[i] === '[') inClass = true; else if (code[i] === ']') inClass = false;
                else if (code[i] === '/' && !inClass) break;
                i++;
            }
            i++; while (/[a-z]/i.test(code[i] || '')) i++;
            out += '/r/'; prev = '/'; continue;
        }
        out += c;
        if (!/\s/.test(c)) prev = c;
        i++;
    }
    return out;
}
