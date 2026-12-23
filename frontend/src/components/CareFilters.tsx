import styles from './CareFilters.module.css';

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
  return <div className={styles.groups}>{Object.entries(groups).map(([label,options],i)=>{
    const count = options.filter(item=>selected.includes(item)).length;
    if (!count && category && category !== 'all' && !rules[i].test(category)) return null;
    const remove = (item:string) => onChange(selected.filter(v=>v!==item).join('|'));
    return <div className={styles.card} key={label}>
      <details>
        <summary>{label}{count ? ' ('+count+')' : ''}</summary>
        <div className={styles.options}>
          {options.map(item=><label key={item}>
            <input type="checkbox" checked={selected.includes(item)}
              onChange={event=>event.target.checked ? onChange([...selected,item].join('|')) : remove(item)}/>
            {item}
          </label>)}
        </div>
      </details>
      {count > 0 && <div className={styles.tags}>
        {options.filter(item=>selected.includes(item)).map(item=>
          <button type="button" key={item} aria-label={'Прибрати: '+item} onClick={()=>remove(item)}>
            {item} <span aria-hidden="true">×</span>
          </button>)}
      </div>}
    </div>
  })}</div>
}

export function careQuery(value:string) {
  const selected = value.split('|');
  return JSON.stringify(Object.values(groups).map(options=>options.filter(v=>selected.includes(v))).filter(row=>row.length));
}
