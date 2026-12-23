export const careKey = 'Фільтри догляду';
const groups = {
  "Тип шкіри голови": [
    "Суха",
    "Нормальна",
    "Жирна",
    "Схильна до жирності",
    "Схильна до сухості"
  ],
  "Тип волосся": [
    "Тонке",
    "Пухнасте / пористе",
    "Кучеряве",
    "Фарбоване",
    "Висвітлене / знебарвлене",
    "Після процедур модифікації",
    "Жорстке / грубе",
    "Натуральне непошкоджене"
  ],
  "Стан волосся": [
    "Тьмяне",
    "Сильно плутається",
    "Посічені кінчики",
    "Пошкоджене",
    "Сухе",
    "Ламке"
  ],
  "Дія маски": [
    "Зволоження",
    "Живлення",
    "Обволікання",
    "Відновлення",
    "Наповнення",
    "Кондиціонування"
  ],
  "Незмивний догляд": [
    "Спрей",
    "Крем",
    "Флюїд",
    "Молочко",
    "Олійка"
  ],
  "Трихологічні засоби": [
    "Шампунь",
    "Маски для шкіри голови",
    "Лосьйони",
    "Пілінги / скраби"
  ]
};
const rules = [/шампун/i, /кондиціон|маски для волосся/i, /кондиціон/i, /маски для волосся/i, /незмив|спреї для волосся|креми для волосся|флюїди|термозахист|олії|бальзами\/кондиціонери/i, /трихолог|терапевтич|пілінги|скраби для голови/i];

export function CareFilters({category,value,onChange}:{
  category:string; value:string; onChange:(value:string)=>void;
}) {
  const selected = value.split('|').filter(Boolean);
  return <>{Object.entries(groups).map(([label,options],i)=>{
    const count = options.filter(item=>selected.includes(item)).length;
    if (!count && category && category !== 'all' && !rules[i].test(category)) return null;
    return <details key={label} style={{padding:'8px 0',minWidth:0}}>
      <summary style={{cursor:'pointer'}}>{label}{count ? ' ('+count+')' : ''}</summary>
      {options.map(item=><label key={item} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 0',cursor:'pointer'}}>
        <input type="checkbox" style={{width:17,height:17,minHeight:0,flexShrink:0}}
          checked={selected.includes(item)}
          onChange={event=>onChange((event.target.checked ? [...selected,item] : selected.filter(v=>v!==item)).join('|'))}/>
        {item}
      </label>)}
    </details>
  })}</>
}

export function careQuery(value:string) {
  const selected = value.split('|');
  return JSON.stringify(Object.values(groups).map(options=>options.filter(v=>selected.includes(v))).filter(row=>row.length));
}
