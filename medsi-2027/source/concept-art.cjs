'use strict';

// Catalog concept drawings, not photographs or manufacturing-ready geometry.
// All labels and shapes below are static, trusted source content.
function concept(sku, title, drawing, extraDefs = '') {
  const suffix = sku.toLowerCase().replace('-', '');
  const number = sku.slice(-2);
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 300 230" aria-labelledby="title-${suffix}">
  <title id="title-${suffix}">${title}. Концептуальный эскиз.</title>
  <defs>
    <linearGradient id="g-${suffix}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop stop-color="#90dfb6"/>
      <stop offset=".45" stop-color="#1a9b68"/>
      <stop offset="1" stop-color="#075442"/>
    </linearGradient>
    ${extraDefs}
  </defs>
  <ellipse cx="150" cy="205" rx="72" ry="9" fill="#174e3c" opacity=".12"/>
  ${drawing}
  <text x="150" y="221" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#527569">MEDSI / CONCEPT ${number}</text>
</svg>`;
}

const snowArms = [0, 60, 120, 180, 240, 300].map(angle => `
    <g transform="rotate(${angle} 150 110)">
      <path d="M150 110V59" stroke="url(#g-md01)" stroke-width="12" stroke-linecap="round"/>
      <path d="M143 25h14v12h12v14h-12v12h-14V51h-12V37h12Z" fill="url(#g-md01)"/>
    </g>`).join('');

function spiralTree() {
  const back = [];
  const front = [];
  const quarterTurns = 13;
  for (let segment = 0; segment < quarterTurns; segment += 1) {
    const points = [];
    for (let step = 0; step <= 16; step += 1) {
      const t = (segment + step / 16) / quarterTurns;
      const angle = t * quarterTurns * Math.PI / 2;
      const radius = 6 + 64 * t;
      const x = 150 + radius * Math.cos(angle);
      const y = 35 + 134 * t + radius * .24 * Math.sin(angle);
      points.push(`${step ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    const path = points.join(' ');
    const width = (7 + 5 * (segment + .5) / quarterTurns).toFixed(2);
    const isFront = Math.sin((segment + .5) * Math.PI / 2) > 0;
    const stroke = isFront ? 'url(#g-md12)' : '#7bc5a6';
    const ribbon = `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (isFront) {
      front.push(`${ribbon}<path d="${path}" transform="translate(0 -1.2)" fill="none" stroke="#d1fff0" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>`);
    } else {
      back.push(ribbon);
    }
  }
  return `
    <path d="M107 184v6c0 6 19 10 43 10s43-4 43-10v-6Z" fill="#126c50"/>
    <ellipse cx="150" cy="184" rx="43" ry="10" fill="url(#g-md12)"/>
    <path d="M150 33v149" stroke="#428e6d" stroke-width="5" stroke-linecap="round"/>
    ${back.join('\n    ')}
    ${front.join('\n    ')}
    <path d="M150 28l6 7" stroke="#329a70" stroke-width="7" stroke-linecap="round"/>
  `;
}

module.exports = Object.freeze({
  'MD-01': concept('MD-01', 'Снежинка «Здоровье»: шесть лучей с медицинскими крестами', `
    ${snowArms}
    <circle cx="150" cy="110" r="15" fill="url(#g-md01)"/>
    <circle cx="150" cy="110" r="5" fill="#e7fff0"/>
  `),

  'MD-03': concept('MD-03', 'Ёлка заботы: плоская ёлка с надписью «МЕДСИ»', `
    <path d="M150 25L214 98h-29l49 53h-70v31h-28v-31H66l49-53H86Z" fill="url(#g-md03)"/>
    <path d="M113 96h74" stroke="#e7fff0" stroke-width="4" stroke-linecap="round"/>
    <text x="151" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="1" fill="#075442" opacity=".5">МЕДСИ</text>
    <text x="150" y="134" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="1" fill="#f3fff8">МЕДСИ</text>
  `),

  'MD-06': concept('MD-06', 'Стетоскоп-подвеска: трубка в форме сердца', `
    <path d="M150 179q20 25 46 11 23-13 19-31" fill="none" stroke="url(#g-md06)" stroke-width="11" stroke-linecap="round"/>
    <path d="M136 76C122 48 99 50 85 60 55 90 83 123 150 179 217 123 245 90 215 60 201 50 178 48 164 76" fill="none" stroke="url(#g-md06)" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M131 66l7 14m31-14-7 14" fill="none" stroke="#527569" stroke-width="5" stroke-linecap="round"/>
    <path d="M136 75l3 7m25-7-3 7" fill="none" stroke="#e7fff0" stroke-width="8" stroke-linecap="round"/>
    <circle cx="215" cy="147" r="19" fill="url(#g-md06)"/>
    <circle cx="215" cy="147" r="12" fill="#ecfff4"/>
    <circle cx="215" cy="147" r="7" fill="#abdac4"/>
  `),

  'MD-11': concept('MD-11', 'Сердце в снегу: полупрозрачное сердце с белыми снежинками и вкраплениями', `
    <path d="M150 184C120 159 52 116 65 72Q80 27 121 49Q141 58 150 79Q170 34 209 48Q252 62 235 105Q218 141 150 184Z" fill="url(#g-md11)" fill-opacity=".5" stroke="#64ae8c" stroke-width="2.5"/>
    <path d="M80 78Q90 50 115 62M79 92q5 21 20 35M185 58q21-8 32 11" fill="none" stroke="#f6fff9" stroke-width="5" stroke-linecap="round" opacity=".8"/>
    <g fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round">
      <path d="M113 81v32m-14-24 28 16m-28 0 28-16M113 85l-5 5m5-5 5 5m-5 19-5-5m5 5 5-5"/>
      <path d="M183 98v30m-13-23 26 15m-26 0 26-15M183 101l-5 5m5-5 5 5m-5 19-5-5m5 5 5-5"/>
      <path d="M147 136v22m-9-16 18 10m-18 0 18-10"/>
    </g>
    <g fill="#fff" opacity=".9">
      <circle cx="101" cy="125" r="3.5"/><circle cx="132" cy="118" r="3"/>
      <circle cx="158" cy="101" r="2.5"/><circle cx="201" cy="87" r="3.5"/>
      <circle cx="174" cy="143" r="3"/><circle cx="131" cy="158" r="2.5"/>
    </g>
  `),

  'MD-12': concept('MD-12', 'Ёлка на стол: спиральная ёлочка на круглом основании', spiralTree())
});
