// Dimensions are in millimetres; the measured STL volumes are in cubic centimetres.
const masters = [
  { sku:'E01', name:'Льдинка', volume:5.59451 },
  { sku:'E03', name:'Ледяной след', volume:11.27823 }
];
const fillVolume = (66*72 - (4-Math.PI)*4**2)*13/1000;
const ml = value => value.toLocaleString('ru-RU',{maximumFractionDigits:1,minimumFractionDigits:1});
function castingSection() {
  const figures=masters.map(m=>`<figure><a href="../images/${m.sku}-casting.webp" aria-label="Увеличить: ${m.name}, мастер и силиконовая форма"><img src="../images/${m.sku}-casting.webp" loading="lazy" width="1190" height="640" alt="Мастер «${m.name}» в опалубке слева, его перевёрнутая силиконовая форма справа"></a><figcaption><strong>${m.name}</strong><a href="${m.sku}.stl" download>STL мастера</a></figcaption></figure>`).join('');
  const rows=masters.map(m=>{
    const silicone=fillVolume-m.volume;
    return `<tr><th scope="row">${m.name}</th><td>${ml(silicone)}</td><td><b>${Math.ceil(silicone*1.1)}</b></td><td>${ml(m.volume)}</td></tr>`;
  }).join('');
  return `<section class="casting" id="casting" aria-labelledby="casting-title"><div class="casting-head"><div><h2 id="casting-title">Литьё в силиконовую форму</h2><p>Одна печатная опалубка подходит для обеих подвесок. Форму для каждой модели снимают отдельно. Слева на изображениях — мастер в опалубке перед заливкой, справа — снятая и перевёрнутая форма.</p></div><a class="button download-kit" href="casting-kit.zip" download>Скачать комплект для литья · ZIP</a></div>
  <div class="casting-figures">${figures}</div>
  <div class="casting-specs"><div class="cast-amounts"><h3>Расход на одну форму и одну подвеску</h3>
  <table><thead><tr><th scope="col">Подвеска</th><th scope="col">Силикон в форме, мл</th><th scope="col">Силикон с запасом 10%, мл</th><th scope="col">Эпоксидная смола, мл/шт.</th></tr></thead><tbody>${rows}</tbody></table>
  <p>Объёмы даны для смешанных компонентов. Запас силикона округлён вверх до целого миллилитра. Расход эпоксидной смолы указан по объёму полости, без потерь на стенках стакана. Соотношение компонентов и время выдержки берите из инструкции к своему материалу.</p></div>
  <div class="cast-box"><h3>Опалубка для FDM</h3><p>Снаружи 70,8 × 76,8 × 17 мм, внутри 66 × 72 мм. Дно 2 мм, стенка 2,4 мм. Расчёт на Neptune 3 Pro — 2 ч 21 мин и 22,4 г PLA. Печать дном на столе.</p><a class="quiet" href="mold-box.stl" download>Скачать STL опалубки</a></div></div>
  <details class="cast-steps"><summary>Как подготовить форму к первой отливке</summary><ol>
  <li>Напечатайте мастер и опалубку. Для «Ледяного следа» выберите фотополимерную печать, чтобы сохранить углублённый рисунок. После постобработки проверьте отверждение выбранного силикона на небольшом участке такого же материала.</li>
  <li>Проверьте опалубку на протечки, высушите и закрепите мастер по центру плоской спинкой ко дну. Убедитесь, что под мастер не затекает смесь.</li>
  <li>Залейте смешанный силикон до уровня на 2 мм ниже верхней кромки. Это 13 мм от внутреннего дна. Над «Льдинкой» останется 6 мм силикона, над «Ледяным следом» — 7 мм.</li>
  <li>После отверждения снимите гибкую форму, извлеките мастер и переверните форму полостью вверх. Залейте эпоксидную смолу. Отверстие под ленту выполните после полного отверждения. На «Ледяном следе» для этого предусмотрена метка.</li>
  </ol></details></section>`;
}
module.exports={castingSection};
