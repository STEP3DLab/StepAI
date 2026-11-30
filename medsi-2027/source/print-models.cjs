const printModels = {
  F01: {
    purpose: 'Ёлочная подвеска · FDM', dimensions: '55 × 66 × 3,6 мм',
    estimate: '36 мин · 5,0 г PLA', detail: 'Печатается плашмя. Отверстие под ленту Ø 4 мм уже в модели. Нижняя планка гладкая, под нанесение логотипа после печати.'
  },
  F05: {
    purpose: 'Ёлочная подвеска · FDM', dimensions: '55 × 62 × 3,2 мм',
    estimate: '42 мин · 5,1 г PLA', detail: 'Козлик, арка и ушко объединены в одну деталь. Положите плоской стороной на стол. Диаметр отверстия под подвес — 3,8 мм.'
  },
  E01: {
    purpose: 'Мастер для силиконовой формы', dimensions: '40 × 58 × 7 мм',
    estimate: 'Объём модели 5,6 см³', detail: 'У модели плоская спинка и гладкие грани. После печати отполируйте мастер и закрепите его спинкой на основании формы. Отверстие под ленту сверлится в готовой отливке. Логотип наносится отдельно.'
  }
};
function buildModelPage(products, escape) {
  const cards = Object.entries(printModels).map(([sku, m]) => {
    const product = products.find(row => row[8] === sku);
    if (!product) throw new Error('Missing catalog product: ' + sku);
    const name = escape(product[0]);
    return `<article id="${sku}">
      <a class="render" href="../images/${sku}-cad.webp" aria-label="Увеличить вид из STL: ${name}"><img src="../images/${sku}-cad.webp" width="920" height="920" alt="Геометрия модели «${name}» из файла STL"></a>
      <div class="model-info"><p class="kind">${escape(m.purpose)}</p><h2>${name}</h2>
      <p class="measure">${m.dimensions}</p><p class="estimate">${m.estimate}</p><p class="description">${escape(m.detail)}</p>
      <div class="actions"><a class="button" href="${sku}.stl" download="${sku}.stl">Скачать STL</a><a class="quiet" href="../#product-${sku}">К согласованию</a></div></div></article>`;
  }).join('\n');
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Модели для печати · МЕДСИ 2027</title><meta name="theme-color" content="#164744">
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f7f5;color:#143d39;font:16px/1.5 Inter,system-ui,sans-serif}
.wrap{width:min(1280px,100%);margin:auto;padding:0 clamp(18px,4vw,54px)}header{background:#164744;color:#fff}
nav{display:flex;justify-content:space-between;gap:1rem;align-items:center;padding:18px 0;border-bottom:1px solid #46706c}nav a{color:#fff}nav strong{letter-spacing:.035em}
h1,h2,p{margin:0}h1{font-size:clamp(2.4rem,6.3vw,4.8rem);letter-spacing:-.055em;line-height:1.02;margin:.35em 0 .22em}
.intro{padding:24px 0 34px}.intro p{max-width:68ch;color:#e1f0eb}.intro .package{display:inline-flex;color:#164744;background:#fff;padding:9px 17px;border-radius:30px;margin-top:16px;font-weight:650;text-decoration:none}
main{padding-top:28px!important;padding-bottom:36px!important}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
article{display:flex;flex-direction:column;border:1px solid #d5e4df;border-radius:20px;overflow:hidden;background:white;scroll-margin:15px}
.render{display:block;background:#dfebe5;cursor:zoom-in}.render img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain}
.model-info{padding:clamp(16px,2vw,24px);display:flex;flex-direction:column;align-items:flex-start;flex:1}.kind,.measure{font-size:.875rem;color:#4c6760}
h2{font-size:clamp(1.35rem,2vw,1.8rem);margin:.2em 0 .12em;letter-spacing:-.035em}.estimate{font-weight:700;margin:1em 0 .35em}.description{flex:1}
.actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:20px}.button{padding:9px 14px;background:#00746d;color:white;border-radius:24px;text-decoration:none;font-weight:650}
.quiet{color:#176560}.notes{margin:26px 0 0;max-width:86ch}.notes p{margin-top:.45em}.notes h2{font-size:1.3rem}a:focus-visible{outline:3px solid #ee9e27;outline-offset:3px}
@media(max-width:800px){.grid{grid-template-columns:1fr}.model-info{padding:20px}.render img{max-height:370px}.intro{padding-top:15px}nav{flex-wrap:wrap}}
</style></head><body><header><div class="wrap"><nav aria-label="Навигация"><strong>МЕДСИ · 2027</strong><a href="../#ornaments">К подборке игрушек</a></nav>
<div class="intro"><h1>Модели для печати</h1><p>Две подвески для FDM-принтера и мастер-модель для литья. На изображениях показана геометрия из тех же STL, которые можно скачать ниже.</p>
<a class="package" href="medsi-models.zip" download>Скачать все три STL · ZIP</a></div></div></header>
<main class="wrap"><div class="grid">${cards}</div><section class="notes"><h2>Как получены время и расход</h2>
<p>Расчёт CuraEngine 5.0 для одной подвески на столе ELEGOO Neptune 3 Pro. PLA Ø 1,75 мм, сопло 0,4 мм, слой 0,2 мм, две стенки, четыре верхних и нижних слоя, заполнение линиями 15%. Скорость печати до 45 мм/с, внешняя стенка 30 мм/с. Без поддержек и каймы.</p>
<p>Масса рассчитана при плотности PLA 1,24 г/см³. Время указано без прогрева. Физические образцы предстоит напечатать и проверить. При импорте STL выберите миллиметры.</p>
</section></main></body></html>`;
}
module.exports = {printModels, buildModelPage};
