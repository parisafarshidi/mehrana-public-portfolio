import React from 'react';
import { Moon, Baby, ShieldCheck, Droplets, AlertTriangle, BookOpen, Utensils } from 'lucide-react';
import SleepDevelopmentGuide from './SleepDevelopmentGuide.jsx';

function monthsOld(birth){if(!birth)return null;const b=new Date(birth+'T12:00:00');if(!Number.isFinite(b.getTime()))return null;const n=new Date();let m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth();if(n.getDate()<b.getDate())m--;return Math.max(0,m)}
const LinkSource=({href,children})=><a href={href} target="_blank" rel="noreferrer">{children} ↗</a>;

export function SleepGuide({kid}){const months=monthsOld(kid?.birth)??0;return <><header className="parent-guide-hero"><span><Moon/></span><div><small>راهنمای مادر و کودک</small><h1>خواب کودک از تولد تا ۵ سالگی</h1><p>راهنمایی برای شناخت نیاز خواب، چرت‌ها، روال آرام شبانه و خواب ایمن؛ با توجه به تفاوت هر کودک.</p></div></header><section className="panel"><SleepDevelopmentGuide months={months}/></section><section className="panel parent-guide-card"><h2><Baby/> چطور روال خواب بسازیم؟</h2><ul><li>ساعت خواب را با نشانه‌های خستگی کودک و برنامه خانواده هماهنگ کن؛ زمان‌بندی خشک برای همه کودکان مناسب نیست.</li><li>یک روال کوتاه و تکرارشونده انتخاب کن: شست‌وشو، لباس راحت، نور کم، قصه یا لالایی و خداحافظی.</li><li>شب‌ها محیط را آرام و کم‌نور نگه دار. اگر کودک برای شیر یا آرامش بیدار شد، نیازش را پاسخ بده.</li><li>تغییر چرت روزانه، بیماری، دندان‌درآوردن و تغییر محیط می‌تواند موقتاً خواب را عوض کند؛ برای «آموزش خواب» روش اجباری یا رهاکردن گریه توصیه نمی‌کنیم.</li></ul></section><section className="panel parent-guide-card"><h2><ShieldCheck/> چه زمانی از پزشک کمک بگیرم؟</h2><p>اگر مکث یا دشواری تنفس، کبودی، خرخر بلند و مداوم، بیدارکردن بسیار دشوار، خواب‌آلودگی غیرعادی روزانه یا اختلال محسوس در تغذیه و رشد می‌بینی، با پزشک کودک مشورت کن. دشواری تنفس یا کبودی نیازمند رسیدگی فوری است.</p><small>منابع: <LinkSource href="https://aasm.org/resources/pdf/sleepdurationrecommendations.pdf">توصیه مدت خواب AASM</LinkSource> · <LinkSource href="https://www.healthychildren.org/English/ages-stages/baby/sleep/Pages/a-parents-guide-to-safe-sleep.aspx">خواب ایمن AAP</LinkSource></small></section></>}

export function EliminationGuide(){return <><header className="parent-guide-hero"><span><Droplets/></span><div><small>راهنمای مادر و کودک</small><h1>ادرار و مدفوع کودک؛ از پوشک تا دستشویی</h1><p>الگوی هر کودک متفاوت است؛ روند معمول کودک خودت را بشناس و به نشانه‌های هشدار توجه کن.</p></div></header><section className="panel parent-guide-card"><h2>ادرار و تعداد پوشک خیس</h2><ul><li>در روزهای اول تعداد پوشک خیس به‌تدریج بیشتر می‌شود؛ در هفتهٔ نخست، راهنمایی‌های روزبه‌روز با سن نوزاد فرق دارد. بعد از جاافتادن تغذیه، معمولاً حدود ۶ پوشک خیس یا بیشتر در شبانه‌روز انتظار می‌رود، اما این عدد به‌تنهایی معیار تشخیص نیست.</li><li>ادرار معمولاً زرد کم‌رنگ است. لکهٔ نارنجی/آجریِ اورات ممکن است در روزهای اول دیده شود؛ اگر ادامه یافت یا پس از روزهای نخست خون واقعی دیدی، با پزشک تماس بگیر.</li><li>کم‌شدن واضح ادرار، دهان خشک، گریهٔ بی‌اشک، بی‌حالی یا فرورفتگی ملاج می‌تواند نشانه کم‌آبی باشد. اگر نوزاد پوشک خیس ندارد حدود ۸ ساعت، خوب شیر نمی‌خورد یا بدحال است، همان روز فوراً از پزشک/مرکز درمانی راهنمایی بگیر.</li><li>درد یا گریه هنگام ادرار، خون در ادرار، تب یا بوی غیرمعمول همراه با بدحالی نیازمند ارزیابی پزشکی است.</li></ul></section><section className="panel parent-guide-card"><h2>مدفوع؛ رنگ، بافت و دفعات</h2><ul><li>مدفوع نخست نوزاد (مکونیوم) سبز تیره تا سیاه و چسبنده است و سپس معمولاً به سبز/قهوه‌ای و در شیرخوارِ شیرمادرخوار به زرد و دانه‌دار تغییر می‌کند. شیرخشک و شروع غذای کمکی هم رنگ و بافت را تغییر می‌دهند.</li><li>دفعات مدفوع بسیار متغیر است؛ بعضی نوزادان شیرمادرخوار پس از چند هفته چند روز مدفوع نمی‌کنند. اگر مدفوع نرم است، کودک خوب شیر می‌خورد و رشد می‌کند، فاصلهٔ چندروزه به‌تنهایی یبوست نیست.</li><li>یبوست بیشتر با مدفوع خشک، سفت یا گلوله‌ای، درد هنگام دفع و گاهی ترک/رگهٔ خون همراه است؛ فقط زورزدن یا قرمزشدن صورت در حالی که مدفوع نرم است لزوماً یبوست نیست.</li><li>مدفوع آبکی و پرتکرار نسبت به حالت معمول می‌تواند اسهال باشد. خون، مخاط زیاد، تب، استفراغ، کم‌شدن ادرار یا بی‌حالی نیاز به تماس سریع با پزشک دارد.</li></ul></section><section className="panel parent-guide-alert"><h2><AlertTriangle/> رنگ‌هایی که باید جدی گرفته شوند</h2><p>مدفوع سفید/گچی یا بسیار کم‌رنگ، مدفوع خونی، یا مدفوع سیاهِ قیری پس از پایان دفع مکونیوم طبیعی محسوب نمی‌شود و باید سریع با پزشک مطرح شود. در نوزاد، تب، استفراغ سبز، شکم متورم، بی‌حالی یا امتناع از شیر فوریت دارد.</p><p>برای نوزادان ملین، شیاف، تحریک مقعد یا داروی ضداسهال را بدون نظر پزشک استفاده نکن. اگر درباره تعداد پوشک یا ظاهر مدفوع نگران هستی، عکس و یادداشت دفعات/تغذیه را برای گفت‌وگو با پزشک آماده کن.</p><small>منابع: <LinkSource href="https://www.healthychildren.org/English/ages-stages/baby/pages/Babys-First-Days-Bowel-Movements-and-Urination.aspx">آکادمی اطفال آمریکا</LinkSource> · <LinkSource href="https://www.healthychildren.org/English/health-issues/injuries-emergencies/Pages/Dehydration.aspx">نشانه‌های کم‌آبی</LinkSource> · <LinkSource href="https://www.nhs.uk/baby/caring-for-a-newborn/how-to-change-your-babys-nappy/">NHS: پوشک و مدفوع</LinkSource></small></section></>}

export function NutritionSafetyGuide(){
  return <section className="nutrition-safety-guide">
    <header className="nutrition-guide-hero">
      <span><Utensils/></span>
      <div><small>راهنمای عمومی تغذیهٔ کودک</small><h2>غذای کمکی؛ از شروع تا انتخاب‌های روزمره</h2><p>راهنمای کوتاه برای شروع غذا، بافت ایمن، تنوع، آلرژی و چند نکتهٔ کاربردی. نیاز هر کودک ممکن است متفاوت باشد.</p></div>
    </header>
    <div className="nutrition-guide-grid">
      <article className="nutrition-guide-section">
        <h3>چه زمانی غذای کمکی را شروع کنیم؟</h3>
        <p>غذای کمکی معمولاً نزدیک ۶ماهگی و وقتی کودک آمادگی رشدی دارد شروع می‌شود؛ پیش از ۴ماهگی شروع نکن. نشانه‌ها شامل کنترل خوب سر و گردن، نشستن با تکیه، بازکردن دهان برای غذا و توانایی بلعیدن غذاست. فقط نگاه‌کردن به غذا یا بیدارشدن شبانه به‌تنهایی نشانهٔ آمادگی نیست.</p>
        <p>در سال اول، شیر مادر یا شیرخشک مخصوص شیرخوار همچنان بخش اصلی تغذیه است. ترتیب اجباری برای اولین غذاها وجود ندارد؛ بافت و شکل را با توانایی کودک هماهنگ کن.</p>
      </article>
      <article className="nutrition-guide-section">
        <h3>مقدار، بافت و نشانه‌های کودک</h3>
        <ul><li>در آغاز، یک یا دو قاشق کوچک برای آشنایی کافی است؛ اگر بیشتر خواست، به‌آرامی ادامه بده. لازم نیست ظرف را تمام کند.</li><li>از غذای نرم و له‌شده شروع کن و با بهترشدن مهارت‌ها، بافت غلیظ‌تر و دانه‌دار و سپس تکه‌های نرم و ایمن پیشنهاد بده.</li><li>کودک را صاف بنشان، هنگام غذاخوردن کنارش بمان و همیشه زیر نظر داشته باش. به نشانه‌های گرسنگی و سیری پاسخ بده و مجبورش نکن.</li></ul>
      </article>
      <article className="nutrition-guide-section">
        <h3>تنوع غذایی و ایده‌های ساده</h3>
        <p>در کنار شیر، به‌تدریج از گروه‌های گوناگون استفاده کن: سبزی و میوهٔ نرم، غلات، حبوبات کاملاً پخته و له‌شده، و منابع آهن مانند گوشت نرم یا تخم‌مرغ کاملاً پخته. غذای خانواده را برای کودک بدون نمک و شکر افزوده و با بافت مناسب آماده کن.</p>
        <p><b>اوتمیل ساده:</b> جو دوسر ساده را با آب بپز تا کاملاً نرم شود. پس از خنک‌شدن می‌توانی کمی شیر مادر یا شیرخشکِ طبق دستور آماده‌شده، یا میوهٔ له‌شده به آن اضافه کنی. بافت را متناسب با مهارت کودک نگه دار؛ شکر و عسل اضافه نکن.</p>
      </article>
      <article className="nutrition-guide-section">
        <h3>معرفی آلرژن‌ها و واکنش احتمالی</h3>
        <p>غذاهای حساسیت‌زای رایج مثل تخم‌مرغ کاملاً پخته، لبنیات پاستوریزه، گندم، ماهی و مغزها را فقط به شکل ایمن و متناسب با سن معرفی کن؛ لازم نیست بدون دلیل پزشکی معرفی آن‌ها را به تأخیر بیندازی. کرهٔ مغزها را رقیق و مخلوط کن و مغز کامل نده.</p>
        <p>برای تشخیص واکنش، مادهٔ تازه را جداگانه و در مقدار کم معرفی و زمان و علائم را یادداشت کن. اگر کودک اگزمای شدید، آلرژی شناخته‌شده به تخم‌مرغ یا واکنش قبلی دارد، پیش از معرفی بادام‌زمینی با پزشک هماهنگ کن؛ آزمون حساسیت را در خانه انجام نده.</p>
        <p>کهیر، تورم، استفراغ یا خس‌خس بعد از غذا را جدی بگیر و با پزشک تماس بگیر. دشواری تنفس، تورم زبان یا گلو، ضعف شدید یا بی‌هوشی اورژانسی است و نیاز به کمک فوری دارد.</p>
      </article>
      <article className="nutrition-guide-section">
        <h3>مواد غذایی و محدودیت‌های سنی</h3>
        <ul><li><b>عسل:</b> تا پایان ۱۲ماهگی نده؛ حتی مقدار کم یا عسل داخل غذا مناسب نیست.</li><li><b>شیر گاو:</b> پیش از ۱۲ماهگی به‌عنوان نوشیدنی اصلی یا جایگزین شیر مادر/شیرخشک نده. ماست و پنیر سادهٔ پاستوریزه می‌توانند در غذای کمکی و بافت ایمن معرفی شوند.</li><li><b>قند افزوده:</b> برای کودکان زیر ۲سال توصیه نمی‌شود. آب‌میوه هم برای زیر ۱۲ماه مناسب نیست.</li><li>از شیر و فرآورده‌های غیرپاستوریزه و غذاهای خام یا نیم‌پز پرخطر دوری کن.</li></ul>
      </article>
      <article className="nutrition-guide-section">
        <h3>پیشگیری از خفگی</h3>
        <p>غذا باید نرم و متناسب با توان جویدن کودک باشد. خوراکی‌های سفت را بپز یا نرم کن؛ خوراکی‌های گرد مثل انگور و گوجهٔ گیلاسی را از طول به قطعات کوچک تقسیم کن. مغز کامل، پاپ‌کورن، تکه‌های سفت و گرد، و قاشق پُر کرهٔ مغزها برای کودک خردسال خطر خفگی دارند. کودک هنگام خوردن نشسته و زیر نظر بزرگسال باشد.</p>
      </article>
      <article className="nutrition-guide-section nutrition-guide-section-wide">
        <h3>برنج و کاهش آرسنیک</h3>
        <p>برنج را ۴ تا ۵ مرتبه با آب تمیز بشوی تا آب شست‌وشو نسبتاً شفاف شود. خیساندن اختیاری است: می‌توانی آن را حدود ۳۰ دقیقه تا چند ساعت در آب تمیز بخیسانی و بعد آب خیساندن را دور بریزی؛ اثر اصلی کاهش آرسنیک از خیساندن نیست. برای پخت، به‌ازای هر پیمانه برنج حدود ۶ پیمانه آب استفاده کن. پس از پخت، آب باقی‌مانده را کاملاً دور بریز و نگه ندار. اگر برنج را کته می‌پزی، چون آب جذب برنج می‌شود فرصت کاهش آرسنیک کمتر است. پخت با آب فراوان و دورریختن آب می‌تواند بسته به نوع برنج حدود ۴۰ تا ۶۰ درصد از آرسنیک غیرآلی را کاهش دهد، اما مقدار کاهش ثابت نیست و آرسنیک کاملاً حذف نمی‌شود.</p>
      </article>
      <article className="nutrition-guide-section nutrition-guide-section-wide">
        <h3>ویتامین‌ها و مکمل‌ها</h3>
        <p>نیاز به مکمل به سن، نوع تغذیه، شرایط تولد و راهنمای مرکز بهداشت بستگی دارد. نوع و مقدار قطره را از پزشک کودک یا مرکز بهداشت بپرس؛ مقدار یا فرآورده را بر اساس این متن تغییر نده و چند مکمل حاوی یک ماده را هم‌زمان نده، مگر با دستور متخصص. قطرهٔ آهن را دور از دسترس کودک نگه دار.</p>
      </article>
    </div>
    <aside className="nutrition-guide-sources"><b>برای مطالعهٔ بیشتر:</b> <LinkSource href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/when-what-and-how-to-introduce-solid-foods.html">شروع غذای کمکی · CDC</LinkSource> · <LinkSource href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/tastes-and-textures.html">بافت غذا · CDC</LinkSource> · <LinkSource href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html">پیشگیری از خفگی · CDC</LinkSource> · <LinkSource href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/foods-and-drinks-to-avoid-or-limit.html">غذاهای محدود · CDC</LinkSource> · <LinkSource href="https://www.niaid.nih.gov/sites/default/files/addendum-peanut-allergy-prevention-guidelines.pdf">راهنمای آلرژی بادام‌زمینی · NIAID</LinkSource> · <LinkSource href="https://www.fda.gov/food/environmental-contaminants-food/what-you-can-do-limit-exposure-arsenic">آرسنیک در برنج · FDA</LinkSource></aside>
  </section>
}