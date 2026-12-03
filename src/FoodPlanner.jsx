import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Baby, CalendarDays, Check, Printer, ShieldCheck, Sun, Apple, Utensils, Moon, Pill, RotateCcw } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { weeklyFoodPlans, weeklyDays, foodAllergens, agePlanInfo, supplementPlan } from './weeklyFoodPlans.js';
import GrowthWeightNote from './GrowthWeightNote.jsx';

function monthsOld(birth){if(!birth)return null;const b=new Date(birth+'T00:00:00');if(!Number.isFinite(b.getTime()))return null;const n=new Date();return Math.max(0,(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth()-(n.getDate()<b.getDate()?1:0))}
const fa=n=>new Intl.NumberFormat('fa-IR').format(n);
const periods=[
 {key:'breakfast',title:'صبحانه',hint:'شروع روز',Icon:Sun},
 {key:'snack1',title:'میان‌وعدهٔ بین صبحانه و ناهار',hint:'در صورت گرسنگی کودک',Icon:Apple},
 {key:'lunch',title:'ناهار',hint:'وعدهٔ اصلی',Icon:Utensils},
 {key:'snack2',title:'میان‌وعدهٔ بین ناهار و شام',hint:'یک انتخاب ساده و اقتصادی',Icon:Apple},
 {key:'dinner',title:'شام',hint:'وعدهٔ اصلی',Icon:Moon}
];

function RecipeCard({item,index,excluded,band,options,onReplace,logged}){
 const flagged=(item.allergens||[]).some(a=>excluded.includes(a));
 const texture=band==='6to8'?'بافت را از له‌شده یا پورهٔ غلیظ شروع کن؛ با آمادگی کودک به‌تدریج به بافت نرم و تکه‌های قابل‌گرفتن برس.':band==='9to11'?'غذا را نرم، ریز یا له‌شده آماده کن؛ تکه‌های نرم و ایمن را متناسب با مهارت گرفتن و جویدن پیشنهاد بده.':'غذای خانواده را نرم و کم‌نمک آماده کن و اندازهٔ لقمه را با مهارت جویدن کودک هماهنگ کن.';
 return <article className={'food-meal-card'+(flagged?' meal-excluded':'')}>
  <div className="food-meal-top"><span className="food-meal-number">{fa(index+1)}</span><b>انتخاب {fa(index+1)}</b></div>
  <h4>{item.name}</h4><p>{item.details}</p>
  <details className="food-preparation"><summary>روش آماده‌سازی</summary><p>{item.preparation}</p><p className="food-texture-note">{texture}</p></details>
  <label className="food-replace-select">جایگزینی با<select value={item.name} onChange={event=>onReplace(index,event.target.value)} aria-label={`جایگزینی ${item.name}`}>{options.map(option=><option key={option.name} value={option.name}>{option.name}</option>)}</select></label>
  <div className="food-allergen-row"><span>آلرژن‌های فهرست‌شده:</span>{item.allergens?.length?item.allergens.map(a=><span className="allergen-chip" key={a}>{a}</span>):<span className="allergen-none">موردی از فهرست آلرژن‌ها ثبت نشده</span>}</div>
  {flagged&&<div className="allergen-warning"><AlertTriangle size={16}/>این انتخاب با محدودیت ثبت‌شده سازگار نیست؛ انتخابش نکن.</div>}
  <NavLink className="food-detail-link" to={`/recipe?name=${encodeURIComponent(item.name)}`}>جزئیات کامل غذا</NavLink>
  <NavLink className="food-journal-link" to={`/food-log?food=${encodeURIComponent(item.name)}`}>{logged?'ثبت تجربهٔ دوباره':'ثبت تجربهٔ این غذا'}</NavLink>
 </article>
}

export default function FoodPlanner({kid,savedPlans=[],setSavedPlans=()=>{},experiences=[],preview=false}){
 const months=monthsOld(kid?.birth),band=months===null?null:months<6?'under6':months<9?'6to8':months<12?'9to11':months<=24?'12to23':'toddler';
 const [day,setDay]=useState((new Date().getDay()+1)%7),[excluded,setExcluded]=useState(kid?.allergies||[]);
 useEffect(()=>setExcluded(kid?.allergies||[]),[kid?.id,kid?.allergies]);
 const base=band&&weeklyFoodPlans[band]?.[day],info=band&&agePlanInfo[band],supplements=band&&supplementPlan[band];
 const planKey=kid&&band?`${kid.id}:${band}:${day}`:'';
 const override=savedPlans.find(item=>item.id===planKey);
 const allRecipes=band?Array.from(new Map(weeklyFoodPlans[band].flatMap(menu=>periods.flatMap(period=>menu[period.key]||[])).map(item=>[item.name,item])).values()):[];
 const resolve=name=>allRecipes.find(item=>item.name===name);
 const plan=base&&override?Object.fromEntries(periods.map(period=>[period.key,(override.meals?.[period.key]||base[period.key].map(item=>item.name)).map(resolve).filter(Boolean)])):base;
 const loggedNames=useMemo(()=>new Set(experiences.filter(item=>item.childId===kid?.id&&['tasted','accepted','refused','concern'].includes(item.status)).map(item=>item.foodName)),[experiences,kid?.id]);
 const toggle=a=>setExcluded(old=>old.includes(a)?old.filter(x=>x!==a):[...old,a]);
 function replace(meal,index,name){
  if(!kid||!base||!planKey)return;
  const current=savedPlans.find(item=>item.id===planKey);
  const names=[...(current?.meals?.[meal]||base[meal].map(item=>item.name))];
  names[index]=name;
  const next={id:planKey,childId:kid.id,band,day,meals:{...(current?.meals||{}),[meal]:names},updatedAt:new Date().toISOString()};
  setSavedPlans(old=>[...old.filter(item=>item.id!==planKey),next]);
 }
 function resetDay(){if(planKey)setSavedPlans(old=>old.filter(item=>item.id!==planKey))}
 if(!kid)return <section className="panel"><h2>برنامهٔ غذایی روزانه</h2><p>برای دیدن پیشنهادهای متناسب با سن، ابتدا پروفایل کودک را بساز.</p><NavLink className="btn primary" to="/children">افزودن کودک</NavLink></section>;
 if(band===null)return <section className="panel"><h2>سن کودک مشخص نیست</h2><p>تاریخ تولد پروفایل را بررسی کن.</p></section>;
 return <div className="food-planner">
  <section className="panel planner-child food-planner-hero"><div><span className="eyebrow">برنامهٔ روزانه برای {kid.name}</span><h2>{info.title}</h2><p>{info.note}</p></div><span className="planner-age"><Baby size={17}/>{fa(months)} ماه</span></section>
  <GrowthWeightNote/>
  {supplements&&<section className="panel supplement-reminder"><div className="supplement-reminder-title"><span><Pill size={20}/></span><div><small>یادآور مکمل بر پایهٔ بازهٔ سنی</small><h3>{supplements.title}</h3></div></div><p>{supplements.body}</p><div className="supplement-safety"><ShieldCheck size={17}/><span>این یادآور مطابق برنامهٔ انتخابی مهرانا است؛ مقدار، فرآورده و زمان مصرف را با پزشک کودک یا مرکز بهداشت تأیید کن. برای نوزاد نارس، کم‌وزنِ زمان تولد یا دارای بیماری، برنامهٔ مکمل باید جداگانه تعیین شود. اگر مولتی‌ویتامین ترکیبات A، D یا آهن دارد، مصرف هم‌زمان و دریافت تکراری را حتماً بررسی کن. قطرهٔ آهن را دور از دسترس کودک نگه دار.</span></div></section>}
  {band==='under6'?<section className="panel notice"><ShieldCheck/>در این بازه غذای کمکی در برنامه قرار نمی‌گیرد. وعده‌های شیر مادر یا شیرخشک مخصوص شیرخوار را طبق نیاز کودک ادامه بده.</section>:<>
   <section className="panel food-week-panel"><div className="food-week-heading"><div><span className="eyebrow">پیشنهادهای متنوع و اقتصادی</span><h3>برای هر وعده دو انتخاب</h3><p className="food-schedule-caption">ترتیب وعده‌ها راهنماست، نه ساعت‌بندی اجباری؛ از هر بخش یک گزینه انتخاب کن و به اشتها و نشانه‌های سیری کودک توجه داشته باش.</p></div><span className="food-frequency"><CalendarDays size={16}/>{info.frequency}</span></div>
    <div className="food-day-picker" role="group" aria-label="انتخاب روز برنامه">{weeklyDays.map((name,i)=><button type="button" key={name} className={day===i?'active':''} aria-pressed={day===i} onClick={()=>setDay(i)}>{name}</button>)}</div>
    <div className="food-plan-actions"><span>{preview?'برای ماندن تغییرها، وارد حساب خانواده شو.':override?<><Check size={15}/> تغییرهای این روز در حساب خانواده ذخیره شده‌اند.</>:'می‌توانی هر انتخاب را عوض کنی؛ برنامهٔ پیشنهادی اجباری نیست.'}</span><div>{override&&<button type="button" className="btn ghost" onClick={resetDay}><RotateCcw size={15}/> بازگردانی این روز</button>}<button type="button" className="btn ghost food-print-button" onClick={()=>window.print()}><Printer size={15}/> چاپ برنامه</button></div></div>
    <div className="food-schedule-list">{periods.map(({key,title,hint,Icon})=>{
     const options=plan?.[key]||[];const optional=(band==='6to8'&&key.startsWith('snack'));
     const alternatives=Array.from(new Map(weeklyFoodPlans[band].flatMap(menu=>menu[key]||[]).filter(item=>!(item.allergens||[]).some(a=>excluded.includes(a))).map(item=>[item.name,item])).values());
     return <section className={'food-period '+(key.startsWith('snack')?'food-period-snack':'')} key={key} aria-labelledby={`food-period-${key}`}>
      <header className="food-period-heading"><span className="food-period-icon"><Icon size={19}/></span><div><h4 id={`food-period-${key}`}>{title}{optional&&<small className="optional-meal">اختیاری</small>}</h4><p>{hint}</p></div><span className="food-period-count">{fa(options.length)} پیشنهاد</span></header>
      {optional&&<p className="food-optional-note">در ۶ تا ۸ ماهگی، میان‌وعده لازم نیست؛ فقط اگر کودک تمایل و آمادگی دارد پیشنهاد کن.</p>}
      <div className="food-meal-grid">{options.map((item,i)=><RecipeCard key={`${day}-${key}-${i}-${item.name}`} item={item} index={i} excluded={excluded} band={band} options={alternatives.length?alternatives:[item]} onReplace={(index,name)=>replace(key,index,name)} logged={loggedNames.has(item.name)}/>)}</div>
     </section>;
    })}</div>
   </section>
   <section className="panel food-allergy-panel"><div><span className="eyebrow">محدودیت غذایی کودک</span><h3>آلرژی یا منعِ تشخیص‌داده‌شده</h3><p>حساسیت‌های ثبت‌شده در پروفایل کودک از ابتدا انتخاب شده‌اند. تغییر این فیلتر فقط برای برنامهٔ فعلی است؛ برای اصلاح سابقه به «فرزندان من» برو.</p></div><div className="food-allergen-options">{foodAllergens.map(a=><label key={a}><input type="checkbox" checked={excluded.includes(a)} onChange={()=>toggle(a)}/>{a}</label>)}</div>{excluded.length>0&&<button type="button" className="btn ghost" onClick={()=>setExcluded([])}>پاک‌کردن فیلتر این صفحه</button>}<div className="notice"><ShieldCheck size={18}/>در آلرژی تشخیص‌داده‌شده، مادهٔ حساسیت‌زا و تماس متقاطع را حذف و برنامهٔ مراقبتی پزشک را دنبال کن. در اگزمای شدید یا واکنش قبلی، معرفی آلرژن را با پزشک هماهنگ کن.</div></section>
  </>}
  <section className="panel food-safety-panel"><h3><ShieldCheck size={20}/> نکات ایمنی و ممنوعیت‌های مهم</h3><ul className="planner-safety"><li>شروع غذای کمکی معمولاً نزدیک ۶ ماهگی و با آمادگی رشدی کودک است.</li><li>عسل تا ۱۲ ماهگی ممنوع است؛ به غذای شیرخوار نمک و شکر افزوده نکن.</li><li>شیر گاو را پیش از ۱۲ ماهگی به‌عنوان نوشیدنی اصلی نده؛ لبنیات پاستوریزه در غذا موضوع جداگانه‌ای است.</li><li>مغز کامل، انگور یا گوجهٔ گردِ کامل، تکه‌های سفت و لقمه‌های چسبنده خطر خفگی دارند؛ شکل و بافت را ایمن کن.</li><li>کودک صاف و نشسته و با نظارت نزدیک بزرگسال غذا بخورد؛ به نشانه‌های سیری پاسخ بده.</li><li>این منو نسخهٔ درمانی یا برنامهٔ شخصی نیست؛ در نارس‌بودن، مشکل بلع یا بیماری زمینه‌ای با متخصص هماهنگ کن.</li></ul></section>
  <section className="panel guide-sources food-source-panel"><h3>منابع و دامنهٔ راهنما</h3><p>تعداد وعده‌ها و امکان میان‌وعده بر اساس راهنمای سازمان جهانی بهداشت است. بافت غذا را با توان رشدی کودک هماهنگ کن؛ این پیشنهادها نسخهٔ درمانی یا برنامهٔ شخصی نیستند.</p><div className="food-source-links"><a href="https://www.who.int/publications-detail-redirect/9789240081864" target="_blank" rel="noreferrer">WHO · راهنمای تغذیهٔ تکمیلی ۶ تا ۲۳ ماه</a><a href="https://www.who.int/health-topics/complementary-feeding" target="_blank" rel="noreferrer">WHO · تغذیهٔ تکمیلی و تعداد وعده‌ها</a><a href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html" target="_blank" rel="noreferrer">CDC · آماده‌سازی ایمن و خطر خفگی</a><a href="https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/" target="_blank" rel="noreferrer">NHS · شروع غذای کمکی و بافت‌ها</a><a href="https://www.who.int/tools/elena/interventions/iron-children-6to23" target="_blank" rel="noreferrer">WHO · راهنمای مکمل آهن</a><a href="https://www.who.int/tools/elena/interventions/vitamina-infants" target="_blank" rel="noreferrer">WHO · ویتامین A در زیر ۶ ماه</a></div></section>
 </div>
}
