import React from 'react';
import { ShieldCheck } from 'lucide-react';

export default function GrowthWeightNote(){
 return <aside className="growth-weight-note" aria-label="محدودیت برنامه غذایی بر اساس روند رشد">
  <ShieldCheck size={20} aria-hidden="true"/>
  <div><p><strong>توجه دربارهٔ وزن‌گیری کودک:</strong> این برنامهٔ عمومی برای کودکانی در نظر گرفته شده که روند رشد و وزن‌گیری‌شان در محدودهٔ مورد انتظار است. اگر وزن‌گیری کودک کمتر یا بیشتر از انتظار است، یا دربارهٔ نمودار رشدش نگرانی وجود دارد، پیش از استفاده از برنامهٔ غذایی با پزشک کودک یا کارشناس تغذیه مشورت کنید تا راهنمایی متناسب با شرایط او دریافت کنید. تشخیص کم‌وزنی یا اضافه‌وزن با یک عددِ تنها انجام نمی‌شود.</p><a href="https://www.who.int/tools/child-growth-standards/standards/weight-for-age" target="_blank" rel="noreferrer">مشاهدهٔ نمودارهای رشد WHO</a></div>
 </aside>
}
